import * as THREE from 'three'
import {createSkiSound} from './sound.js'
import {beamGLSL,createBeam} from './headlamp.js'
import {random,smooth} from './world.js'

const clamp = x => Math.min(1, Math.max(0, x))
const lerp = (a, b, t) => a + (b - a) * t
const {random: rand, sin, cos, abs} = Math

// Four irregular clumps. The two derivatives let the light follow the
// camera and the rolling spray, without computing noise per fragment.
function cloudAtlas() {
  const N=128, stride=N*2
  const pixels=new Uint8Array(stride*stride*4)
  const density=new Float32Array(N*N)
  const values=Float32Array.from({length:4096},rand)
  const lattice=(x,y)=>values[(x&63)+((y&63)<<6)]
  function noise(x,y){
    const u=Math.floor(x),v=Math.floor(y)
    x-=u;y-=v
    const w=x*x*(3-2*x)
    return lerp(lerp(lattice(u,v),lattice(u+1,v),w),
                lerp(lattice(u,v+1),lattice(u+1,v+1),w),y*y*(3-2*y))
  }
  for(let j=0;j<4;j++){
    for(let i=0;i<N*N;i++){
      const x=(i%N+.5)/N, y=(Math.floor(i/N)+.5)/N
      let f=0
      for(let size=5,amp=.68;size<=80;size*=2,amp*=.61){
        f+=amp*(noise(size*x+j*7,size*y+j*19)-.5)
      }
      const d=1-Math.hypot(2*x-1,2*y-1)
      density[i]=clamp((d+f-.083)*1.45)*clamp(d*7)
    }
    for(let i=2*N;i<N*N-2*N;i++){
      const base=4*(i%N+(j%2)*N+stride*(Math.floor(i/N)+(j>>1)*N))
      pixels[base]=255*density[i]
      pixels[base+1]=255*clamp(.5+1.32*(density[i-2]-density[i+2]))
      pixels[base+2]=255*clamp(.5+1.32*(density[i-2*N]-density[i+2*N]))
    }
    // Reserve alpha for clusters of dry grains. Their footprints filter
    // down with distance using the same mip chain as the rolling powder.
    for(let n=0;n<72;n++){
      const theta=rand()*Math.PI*2,r=.428*N*rand()**.61
      const x=N*.5+r*cos(theta),y=N*.5+r*sin(theta)
      const size=1.29+1.72*rand()**2
      for(let v=Math.floor(y)-3;v<=y+3;v++)for(let u=Math.floor(x)-3;u<=x+3;u++){
        const i=4*(u+(j%2)*N+stride*(v+(j>>1)*N))+3
        const mass=1-((u-x)**2+(v-y)**2*1.47)/(size*size)
        pixels[i]=Math.max(pixels[i],255*clamp(mass))
      }
    }
  }
  const texture=new THREE.DataTexture(pixels,stride,stride)
  texture.generateMipmaps=true
  texture.minFilter=THREE.LinearMipmapLinearFilter
  texture.magFilter=THREE.LinearFilter
  texture.needsUpdate=true
  return texture
}

// The same pressure model drives the spray and the sound of the edge.
// A carved turn throws snow outwards. In a skid it follows the slipping tail.
function contact(p){
  const slip=sin(p.slip), depth=clamp(p.snowDepth/.64)
  const shear=clamp(.80*abs(p.carve)+Math.max(.85*p.brake,1.55*abs(slip)))
  const side=Math.tanh(1.88*p.carve+3.9*slip)
  const load=clamp(p.load*.91)
  const speed=clamp(p.speed/22)
  return {shear,side,depth,load,speed}
}

// Record each particle just once. At 43 m/s even a continuous full-pressure
// turn produces at most 79 ski particles per metre. 16 pools cover eight
// seconds, the preceding live pool, pole taps and landings.
function sprayHistory(fields,count){
  const capacity=16*count
  const times=new Float64Array(capacity)
  const log=fields.map(f=>new Float32Array(capacity*f.itemSize))
  const [origins,flow]=log
  let written=0

  // The rings share slot numbers modulo count. Copying back into those slots
  // preserves the original draw order, including transparent overlaps.
  function transfer(first,end,time){
    while(first<end){
      const slot=first%count,index=first%capacity
      const n=Math.min(end-first,count-slot)
      if(time!==undefined)times.fill(time,index,index+n)
      for(let k=0;k<fields.length;k++){
        const f=fields[k],size=f.itemSize
        if(time!==undefined){
          log[k].set(f.array.subarray(slot*size,(slot+n)*size),index*size)
          f.addUpdateRange(slot*size,n*size)
        }else f.array.set(log[k].subarray(index*size,(index+n)*size),slot*size)
      }
      first+=n
    }
  }
  function record(time,n){
    transfer(written,written+n,time)
    written+=n
    for(const f of fields)f.needsUpdate=true
  }
  function read(t,geo){
    const oldest=Math.max(0,written-capacity)
    let lo=oldest,hi=written
    while(lo<hi){
      const mid=Math.floor((lo+hi)/2)
      if(times[mid%capacity]<=t)lo=mid+1
      else hi=mid
    }
    // Restore the last complete frame. Nothing here changes the emitter.
    const first=Math.max(oldest,lo-count)
    geo.instanceCount=lo===first?0:Math.min(lo,count)
    if(lo-first<count)for(const f of fields)f.array.fill(0)
    transfer(first,lo)
    // At an exact frame boundary use its original slots. A birth in the
    // following frame can round down to this same time in Float32 origin.w.
    if(lo>first&&times[(lo-1)%capacity]===t)return true
    let visible=false
    for(let i=lo-1;i>=first;i--){
      const j=i%capacity
      if(t<times[j]+flow[j*4+3]){visible=true;break}
    }
    // Tail and bow births each span the frame. For a fractional seek,
    // overlay only the births that have happened, so a future particle
    // cannot evict a still-visible one when the live pool wraps.
    const next=times[lo%capacity]
    while(lo<written&&times[lo%capacity]===next){
      if(origins[lo%capacity*4+3]>t){lo++;continue}
      const start=lo++
      while(lo<written&&times[lo%capacity]===next&&origins[lo%capacity*4+3]<=t)lo++
      transfer(start,lo)
      geo.instanceCount=Math.min(lo,count)
      visible=true
    }
    return visible
  }
  return {record,read,reset(){written=0}}
}

export function spray(group,world,rival=false,emitter={value:1}) {
  // Keep births independent of the other skier and any terrain meshes
  // allocated while scrubbing. Only live emissions advance this stream.
  const seed=world.seed^(rival?0x8967ad:0xe215b3)
  let rand=random(seed)
  const count=2048
  const geo=new THREE.InstancedBufferGeometry()
  geo.instanceCount=0
  geo.setIndex([0,1,2,2,1,3])
  geo.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3))
  const field = (name,size=4) => {
    const attr=new THREE.InstancedBufferAttribute(new Float32Array(count*size),size)
    geo.setAttribute(name,attr.setUsage(THREE.DynamicDrawUsage))
    return attr
  }
  const origins=field('origin'),flow=field('flow'),params=field('params'),slopes=field('slopes',2)
  const fields=[origins,flow,params,slopes]
  const history=sprayHistory(fields,count)
  const now={value:0},sun={value:new THREE.Vector3(-.7,.6,-.4)}
  const skier={value:new THREE.Vector3()}
  const chaser={value:new THREE.Vector4(0,0,0,0)},heading={value:new THREE.Vector4()}
  const pace={value:0}
  const shade={value:new THREE.Color()},light={value:new THREE.Color()}
  const scatter={value:new THREE.Vector4()}
  const drift={value:new THREE.Vector3(1.12,0,.23)}
  const lamps=group.parent?.userData.lamplight
  const lights={value:false}
  const key=group.parent?.children.find(o=>o.isDirectionalLight)
  const mat=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    defines:lamps?{LAMPLIGHT:1}:{},
    uniforms:{now,sun,shade,light,scatter,skier,chaser,heading,pace,emitter,drift,lights,
      lamplight:{value:lamps},cloud:{value:cloudAtlas()},
      ...(group.parent?.userData.beam??createBeam())},
    vertexShader:`
      attribute vec4 origin,flow,params;
      attribute vec2 slopes;
      uniform float now,pace,emitter;
      uniform vec3 sun,skier,drift;
      uniform vec4 chaser,heading;
      ${beamGLSL}
      #ifdef LAMPLIGHT
        uniform bool lights;
        uniform sampler2D lamplight;
        varying float amber;
      #endif
      varying vec4 info;
      varying vec2 st,lit,atlas,exposure;
      varying float height;
      void main(){
        float a=now-origin.w;
        if(a<0. || a>=flow.w){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float k=a/flow.w;
        bool ice=params.w<0.;
        // The fractional part of a churn tile (or a negative bow chip)
        // stores the depth response at birth. It stays fixed during replay.
        bool churn=params.w>=20.;
        bool bow=ice ? params.w< -1.5 : churn||(params.w>=4.&&params.w<8.);
        float push=churn ? fract(params.w)/.75 : max(0.,-params.w-2.);
        bool mist=params.w>=8.&&params.w<12.;
        bool grit=params.w>=12.&&params.w<16.;
        bool lip=params.w>=16.&&!churn;
        bool plume=mist||(params.w>=0.&&params.w<4.);
        float crest=plume ? fract(params.w)*1.25 : 0.;
        vec3 up=vec3(-slopes.x,1.,slopes.y);
        // A heavy fraction skims the snow in a thin skirt. It loses
        // horizontal speed to friction but still follows the local slope.
        float low=0.,phase=0.,rollAngle=0.;
        vec3 launch=flow.xyz;
        if(plume){
          low=mist?0.:smoothstep(.45,.81,fract(params.z*6.18));
          float lift=dot(launch,up);
          phase=dot(origin.xz,vec2(.84,-1.35))
            +1.24*sin(dot(origin.xz,vec2(.23,.55)))+.18*params.z;
          float swell=sin(phase);
          rollAngle=10.8*a+.43*swell;
          launch.xz*=1.-.69*low*crest;
          launch.y=mix(lift*(1.09+.28*swell),min(lift,1.53),low)-dot(launch.xz,up.xz);
        }
        // Flight under gravity and linear drag. Fine dust rides the
        // updraft, settles more slowly and drifts with the crosswind.
        float drag=lip ? 4.9 : ice ? 1.25 : grit ? 1.67 : mist ? 5.55 : bow ? 3.8 : 2.67;
        float v=exp(-a*drag),flight=(1.-v)/drag;
        vec3 pos=origin.xyz+launch*flight;
        pos.y-=(mist?3.15:9.81)*(a-flight)/drag;
        if(mist)pos.xz+=drift.xz*(a-flight);
        // Nearby sprays roll together as the powder entrains more air.
        // The phase stays in world space when the replay lens moves.
        if(plume){
          phase+=7.8*a;
          vec2 axis=flow.xz*inversesqrt(.36+dot(flow.xz,flow.xz));
          float r=(a-flight)*params.x*(1.-low)*(mist?1.37:1.58);
          // A coherent curl above the outer edge. Nearby grains move
          // up through the lip, then recirculate towards its lee.
          float wave=crest*(1.-low)*smoothstep(.0,.15,a)*(1.-smoothstep(.29,.57,a));
          vec2 roll=axis*(r*sin(phase)+wave*(.56*sin(rollAngle)-.23));
          pos.xz+=roll;
          pos.y+=r*cos(phase)-dot(roll,up.xz)+wave*.39*(1.-cos(rollAngle));
        }
        // Air and loose crystals part around the following rider. Use
        // the actual clump after drag, crosswind and curl, so an old
        // landing can wash over the boots well after the leader turns.
        float split=0.,eddy=0.,visor=0.;
        vec3 relative=vec3(0.);
        if(chaser.w>0.&&!bow&&!lip){
          vec2 right=heading.yx,forward=vec2(heading.x,-heading.y);
          vec3 gap=pos-chaser.xyz;
          float h=dot(gap,up);
          float aft=-dot(gap.xz,forward);
          float lateral=dot(gap.xz,right)-heading.z*clamp(h,0.,1.);
          float width=(plume?.69+.65*params.x:.55);
          float reach=chaser.w*smoothstep(.04,.13,a)*(1.-smoothstep(.18,width,abs(lateral)));
          reach*=smoothstep(-.1,.09,h)*(1.-smoothstep(heading.w,heading.w+.3,h));
          // The two shoulders of the wake turn out, then roll back in.
          float wave=smoothstep(-.79,1.82,aft)*(1.-smoothstep(1.82,7.6,aft));
          float side=lateral+.054*params.z;
          split=reach*wave;
          eddy=split*side*inversesqrt(.018+side*side);
          vec2 push=right*eddy*(.85+.16*sin(aft+params.z))+forward*split*.35;
          pos.xz+=push;
          pos.y+=split*(.32+.19*cos(1.46*aft+params.z))-dot(push,up.xz);
          if(ice||grit){
            vec3 eye=cameraPosition-chaser.xyz;
            eye.y-=heading.w;
            visor=pace>0.?chaser.w*(1.-smoothstep(.82,1.47,length(eye))):0.;
            relative.xz=forward*(visor*pace);
            relative.y=-dot(relative.xz,up.xz);
          }
        }
        vec4 mv=modelViewMatrix*vec4(pos,1.);
        if(mv.z>-.32){ gl_Position=vec4(2.,2.,2.,1.); return; }
        #ifdef LAMPLIGHT
          // The tail of a spray can still be in the light after the
          // athlete has left a station. Sample each clump at its centre.
          amber=0.;
          if(lights){
            vec2 uvLamp=vec2(pos.x/192.+.5,(96.-pos.z)/float(textureSize(lamplight,0).y));
            amber=textureLod(lamplight,uvLamp,0.).r;
          }
        #endif
        float contact=1.-smoothstep(.012,.146,a);
        float fade=bow?smoothstep(.32,.96,-mv.z):smoothstep(1.05,3.15,-mv.z);
        if(visor>0.){
          float outer=smoothstep(.08,.43,length(mv.xy)/-mv.z);
          fade=mix(fade,smoothstep(.47,1.7,-mv.z),visor*outer);
          relative*=1.-smoothstep(1.5,4.,-mv.z);
        }
        fade*=1.-smoothstep(mist ? .24 : .12,1.,k);
        // The emitter may fade in front of the lens. Snow already
        // separated from the skis stays suspended in the same place.
        fade*=mix(emitter,1.,smoothstep(.061,.25,a));
        if(mist)fade*=smoothstep(.008,.158,a);
        if(churn)fade*=mix(1.,smoothstep(0.,.024,a),push);
        if(lip)fade*=.34+.66*smoothstep(0.,.014,a);
        // After a sideways stop the chase camera can look directly
        // through the dense wake. Attenuate only intervening clumps
        // whose centres cross the upper body, leaving both wings lit.
        vec3 target=(viewMatrix*vec4(skier,1.)).xyz;
        if(target.z< -1.7&&mv.z>target.z-.7){
          float scale=mv.z/target.z;
          vec2 delta=mv.xy-scale*target.xy;
          float projection=max(.53,scale);
          delta/=projection;
          float d=length(delta*vec2(1.,.72));
          d-=.67*sqrt(k)*params.x/projection;
          // Keep a low veil at the bindings when viewed from the side.
          d+=(lip ? .88 : .42*contact)*smoothstep(.65,1.06,-delta.y);
          // Smooth the transition through the rider's plane in orbit.
          float front=smoothstep(-.7,.04,mv.z-target.z)*smoothstep(1.7,2.2,-target.z);
          // Let the low spray and a few ice chips cross the shins.
          float flecks=ice&&!bow?.74:lip?.56:0.;
          front*=1.-max(push*smoothstep(.16,.51,-delta.y),flecks*smoothstep(.45,.72,-delta.y));
          fade*=1.-.983*front*(1.-smoothstep(.49,1.39,d));
        }
        if(chaser.w>0.&&plume){
          // Thin the part of the cloud between the lens and the
          // following jacket. Leave the low sheet over the skis.
          vec3 chest=chaser.xyz+vec3(heading.z*heading.y,heading.w*.72,heading.z*heading.x);
          vec3 body=(viewMatrix*vec4(chest,1.)).xyz;
          if(body.z< -1.6&&mv.z>body.z-.6){
            float scale=mv.z/body.z;
            vec2 delta=mv.xy-scale*body.xy;
            float gap=length(delta*vec2(1.,.8))-.52*params.x*sqrt(k);
            float front=smoothstep(-.6,.16,mv.z-body.z)*smoothstep(1.6,2.2,-body.z);
            fade*=1.-.78*chaser.w*front*(1.-smoothstep(.12,.64,gap/max(.4,scale)));
          }
        }
        float angle=params.z*(.45+a*1.35)+eddy*1.54;
        vec2 size=params.x*vec2(.33+1.45*sqrt(k));
        if(ice||grit){
          vec3 motion=mat3(viewMatrix)*(flow.xyz*v-vec3(0.,9.81*flight,0.)-relative);
          vec2 slope=motion.xy-motion.z*mv.xy/mv.z;
          angle=atan(slope.y,slope.x);
          if(grit){
            size=params.x*(.18+4.55*flight)*vec2(1.29,.73);
            // A cluster dissolves before the individual texels can
            // swell into conspicuous flakes against the chase camera.
            fade*=1.-smoothstep(.078,.173,size.x/-mv.z);
            angle+=params.z*.24;
          }else{
            float trail=bow?min(.021,length(slope)*.0015):min(.057,length(slope)*.0036);
            float chip=min(params.x,-mv.z*.012);
            size=mix(vec2(.75*params.x+trail,.70*params.x),
              vec2(.75*chip+min(trail,-mv.z*.035),.70*chip),visor);
          }
        }else{
          if(lip)size*=1.16-.29*k;
          else if(mist)size*=.96+.29*k;
          else size*=bow?1.04:.93+.29*low+.48*contact;
          size.y*=.76+params.z*.045;
        }
        if(fade<.002){ gl_Position=vec4(2.,2.,2.,1.); return; }
        vec2 axis=vec2(cos(angle),sin(angle));
        mat2 turn=mat2(axis,vec2(-axis.y,axis.x));
        // Fade into the local tangent plane where the puff meets the snow.
        vec2 offset=turn*(position.xy*size);
        vec2 slope=(mat3(viewMatrix)*up).xy;
        if(lip){
          // Project the edge direction into the lens. A low spray sheet
          // reads longest from the side and foreshortens in chase view.
          vec3 cut=vec3(flow.x,-dot(flow.xz,up.xz),flow.z);
          vec3 viewCut=mat3(viewMatrix)*cut;
          vec2 along=viewCut.xy-viewCut.z*mv.xy/mv.z;
          float stretch=1.69/max(1.+dot(cut,cut),dot(along,along));
          offset+=along*dot(offset,along)*stretch;
          offset-=slope*dot(offset,slope)*(.32/dot(up,up));
        }else if(plume){
          offset*=1.+.24*split;
          vec2 tangent=vec2(slope.y,-slope.x);
          float norm=dot(up,up);
          offset+=tangent*dot(offset,tangent)*((.36*contact+.3*low)/norm);
          offset-=slope*dot(offset,slope)*(.67*low/norm);
        }
        height=dot(pos-origin.xyz,up)+dot(slope,offset)+((bow||lip) ? .017 : .038);
        mv.xy+=offset;
        gl_Position=projectionMatrix*mv;
        st=position.xy;
        float index=mod(floor(params.w),4.);
        vec2 tile=vec2(mod(index,2.),floor(index*.5));
        atlas=(tile+.5+.49*st)*.5;
        vec3 key=mat3(viewMatrix)*sun;
        // Measure forward scattering along the actual sightline to each
        // clump, including those near the edge of a wide lens.
        vec3 ray=normalize(mv.xyz);
        exposure=vec2(smoothstep(-.24,.92,dot(key,ray)),beamAt(pos));
        lit=(key.xy+vec2(0.,.52))*turn;
        float backlit=smoothstep(-.65,.94,-key.z);
        info=vec4(params.y*fade,params.w,clamp((turn*st).y*.51+.48,0.,1.),backlit);
      }
    `,
    fragmentShader:`
      uniform sampler2D cloud;
      uniform vec3 shade,light;
      uniform vec4 scatter;
      #ifdef LAMPLIGHT
        varying float amber;
      #endif
      varying vec2 st,lit,atlas,exposure;
      varying float height;
      varying vec4 info;
      void main(){
        float alpha=info.x,lum,occlusion=0.,thin=.8;
        float backlight=exposure.x*scatter.w;
        if(info.y<0.){
          vec2 uv=abs(st);
          float edge=uv.x+.54*uv.y;
          alpha*=1.-smoothstep(.44,1.,max(edge,uv.y));
          alpha*=smoothstep(-.02,.042,height);
          lum=.76+.14*info.z+.10*info.w;
        }else{
          vec4 clouds=texture2D(cloud,atlas);
          alpha*=smoothstep(-.026,.069,height);
          if(info.y>11.9&&info.y<15.5){
            alpha*=clouds.a*(1.-smoothstep(.29,.91,dot(st,st)));
            lum=.84+.16*info.z;
          }else{
            // The low, thick core sees less direct light than its
            // sun-facing rim. Thin powder scatters more when backlit.
            float through=1.-clouds.r;
            float rim=dot(lit,.65*st+(clouds.gb-.5)*1.35);
            float raised=smoothstep(-.03,.91,height);
            // The porous edge transmits direct light. Keep the base of
            // the spray cool and let isolated crystals catch the sun.
            thin=smoothstep(.17,.84,through)*smoothstep(-.43,.45,rim+.37*info.z)*(.42+.58*raised);
            thin=max(thin,.73*clouds.a);
            // Keep individual grains visible beyond the thin edge spray.
            if(info.y>=20.){
              // A second grain scale breaks up the clump over the cuff.
              float dust=texture2D(cloud,fract(atlas*1.96)).a;
              float chips=max(clouds.a,dust*(1.-smoothstep(.4,.92,dot(st,st))));
              float clods=clouds.r*(.48+.48*length(clouds.gb-.5));
              alpha*=mix(clouds.r*(.82+.29*clouds.a),mix(clods,1.,chips),fract(info.y));
            }else if(info.y>15.5)alpha*=mix(.54*clouds.r,1.,clouds.a);
            else alpha*=clouds.r*(.82+.29*clouds.a);
            lum=smoothstep(-.50,.79,rim+.28*info.z+.15*info.w-.16
              +through*(.21+.45*info.w)+.42*raised-.32*clouds.r);
            lum*=.64+.36*raised;
            lum+=.13*(1.-raised)*(1.-lum);
            lum*=1.-.28*backlight*clouds.r;
            lum+=.92*clouds.a*(1.-lum);
            occlusion=.15*clouds.r*(1.-raised);
          }
        }
        vec3 color=mix(shade,light,lum)*(1.-occlusion);
        float forward=backlight*thin;
        color=mix(color,scatter.rgb,forward);
        color+=vec3(.76,.646,.47)*exposure.y*(.39+.61*thin);
        gl_FragColor=vec4(color,min(1.,alpha*(1.+.62*forward)));
        #ifdef LAMPLIGHT
          gl_FragColor.rgb+=vec3(.95,.432,.129)*amber;
        #endif
        #include <colorspace_fragment>
      }
    `
  })
  const mesh=new THREE.Mesh(geo,mat)
  mesh.frustumCulled=false
  mesh.renderOrder=2
  mesh.visible=false
  group.add(mesh)
  let head=0, fraction=0, front=0, edgeFraction=0, prev=null, expires=0, left=false
  let lastCollision
  const compact=globalThis.matchMedia?.('(pointer:coarse)').matches
  const chips=[0,0]
  // A set basket releases one low puff and a few grains. A dragging
  // tip only flicks the occasional chip, even in a fast tuck.
  function poleSpray(tips,p,t,travel,depth,dx,ds){
    let births=0
    const sx=sin(p.yaw),sz=cos(p.yaw)
    for(const tip of tips){
      const side=tip.side>0?1:0,force=tip.strength
      chips[side]=tip.hit?0:chips[side]+travel*force
      const n=tip.hit?Math.ceil(force*(compact?5:8)):Math.floor(chips[side])
      if(!n)continue
      if(!tip.hit)chips[side]-=n
      births+=n
      const phase=rand()*6.28
      for(let i=0;i<n;i++){
        const puff=i===0&&n>2&&!(p.ice>.5),grit=i===1&&n>3&&!(p.ice>.5)
        const angle=phase+i*2.4
        const speed=(.24+.83*force)*(.42+.68*rand())
        const across=tip.side*speed*(.25+cos(angle))
        const along=sin(angle)*speed+.036*Math.min(20,p.speed)
        const vx=sz*across+sx*along,vs=sz*along-sx*across
        const lift=.47+.34*rand()+force*(.35+.93*rand())
        const life=.1+.068*rand()+.076*force
        const size=puff?.084+.067*force+.044*depth:grit?.22:.005+.006*rand()
        const tile=puff?4+Math.floor(rand()*4):grit?12+Math.floor(rand()*4):-2
        slopes.setXY(head,dx,ds)
        origins.setXYZW(head,tip.x,tip.y+.012,-tip.s,t)
        flow.setXYZW(head,vx,dx*vx+ds*vs+lift,-vs,life)
        params.setXYZW(head,size,puff?.52+.18*depth:.8,rand()*6.28-3.14,tile)
        head=(head+1)%count
        expires=Math.max(expires,t+life)
      }
    }
    return births
  }
  function illuminate(p,t,wind){
    now.value=t
    skier.value.set(p.x,p.y-p.sink+1.12,-p.s)
    if(key) sun.value.subVectors(key.position,key.target.position).normalize()
    const mode=p.weather||0
    lights.value=mode===3
    if(wind)drift.value.copy(wind)
    light.value.setHex([0xfcfdff,0xffe3cb,0xf7fcff,0xb6def8][mode])
    shade.value.setHex([0x93add6,0x8e89bb,0x859fc3,0x3b5789][mode])
    const shelter=group.parent?.userData.shelter||0
    if(mode===1)scatter.value.set(1,.69,.368,1-shelter)
    else scatter.value.set(1,.972,.867,mode===0?1-shelter:0)
    if(shelter>0){
      light.value.lerp(shade.value,.77*shelter)
      shade.value.multiplyScalar(1-.42*shelter)
    }
  }
  let live=null
  const vectors={sun,skier,shade,light,scatter,drift,chaser,heading}
  function display(t){
    if(t===now.value)return
    mesh.visible=history.read(t,geo)
    // Resume can be followed by new births before the next render.
    for(const f of fields){
      f.clearUpdateRanges()
      f.addUpdateRange(0,f.array.length)
      f.needsUpdate=true
    }
  }
  function seek(p,t,wind){
    if(!live){
      live={time:now.value,night:lights.value,visible:mesh.visible,pace:pace.value}
      for(const name in vectors)live[name]=vectors[name].value.clone()
    }
    display(t)
    illuminate(p,t,wind||live.drift)
  }
  function resume(){
    if(!live)return
    // The live pool itself is the newest window of the log.
    display(live.time)
    for(const name in vectors)vectors[name].value.copy(live[name])
    now.value=live.time;lights.value=live.night;pace.value=live.pace
    mesh.visible=live.visible
    live=null
  }
  function update(p,dt,t,impact=0,wind){
    if(live)resume()
    illuminate(p,t,wind)
    mesh.visible=t<expires
    // An obstacle can interrupt the previous landing while its pressure
    // is still decaying. Emit the impulse even if the total load fell.
    const blow=p.collision!==lastCollision?p.collision:null
    lastCollision=p.collision
    if(blow)impact=blow.strength
    const tips=!p.board&&p.load>0?p.poleContacts:null
    const moving=p.speed>=.62||impact>0
    if(p.idle || p.air>.015 || (!impact&&p.load<=0) || (!moving&&!tips?.some(tip=>tip.hit))){
      prev=null
      return
    }
    const {side,shear,depth,load,speed}=contact(p)
    // The initial hit emits once. Its decaying load spreads both wings
    // for the following moments, even when landing on a turned edge.
    const landing=clamp(p.impact||impact)
    // A landing compresses the full running length. Hard snow throws
    // a quick, thin fan while powder travels farther along the surface.
    const strike=p.hit>0?0:clamp((landing-.13)*1.63+.40*impact)*clamp(p.speed*.09)
    const bias=abs(side)*.89*(1-clamp(1.6*landing))
    const inside=1-.65*abs(side)*(1-clamp(1.4*landing))
    const last=prev&&Math.hypot(p.x-prev.x,p.s-prev.s)<3.8 ? prev : p
    const bite=clamp(abs(p.carve-last.carve)/Math.max(.006,dt)*.15)*abs(p.carve)
    const power=clamp((.09+.94*shear+.46*depth)*Math.sqrt(speed*load)+landing)
    const impulse=.36*landing+.27*bite+.16*clamp(p.load-.92)+.11*depth*shear
    const powder=.49+.62*Math.sqrt(depth)
    // An edge that is still loading throws a sharper crest than a turn
    // already in progress. Landings stay symmetric and the inside ski
    // sheds loose snow without joining the outward sheet.
    const rush=speed*shear*(.63+.37*load)*(1-landing)
    const rebound=clamp((abs(p.carve)-abs(last.carve))*.19/Math.max(.006,dt))
    const crumble=clamp((13-p.speed)/8)*clamp(p.speed*.4)*depth
    // Keep emissions equally spaced in the snow even on slow frames.
    // A shallow cut on the lake sheds bright chips along the edge.
    // Keep the cloudy powder and the long mist trail for loose snow.
    const sheet=p.ice||0
    const rate=(compact ? .72 : 1)*(14+27*power)*(.38+.62*load)*(1-.62*sheet)
    if(moving)fraction+=rate*p.speed*dt
    const wake=Math.floor(fraction)
    if(moving)fraction+=impact*129
    const n=Math.floor(fraction)
    fraction-=n
    const dx=world.height(p.x+.5,p.s)-world.height(p.x-.5,p.s)
    const ds=world.height(p.x,p.s+.5)-world.height(p.x,p.s-.5)
    const skid=abs(sin(p.slip))
    // Reuse a share of the loose shards for the thin layer displaced
    // along the running edge, without adding births to the replay pool.
    const brushed=depth*(.236+.14*shear)+.073*shear+.09*landing
    const stance=.185+.145*p.brake-.034*p.tuck+.012*abs(p.carve)
    for(let i=0;i<n;i++){
      // Do not put chips from a strike into an earlier replay frame.
      // The spray leaves along the incoming edge, before deflection.
      const struck=blow&&i>=wake
      let u=(i+rand())/n
      if(struck&&dt>0)u=Math.max(u,1-clamp((p.time-blow.at)/dt))
      const age=(1-u)*dt
      const yaw=struck?blow.yaw:lerp(last.yaw,p.yaw,u)
      const angle=struck?blow.yaw+blow.slip:lerp(last.boardYaw,p.boardYaw,u)
      const sx=sin(yaw),sz=cos(yaw),ax=sin(angle),az=cos(angle)
      // params.w packs class and tile. Negative values are ice shards,
      // then sets of four tiles for core, bow, mist, grains and edge.
      const type=rand(),ice=type<.452+.548*sheet
      // Accumulate a fraction per chip to avoid intermittent clumps.
      // Replacing one consumes the same random draws and one instance.
      if(ice)edgeFraction+=brushed*(1-sheet)
      const lip=edgeFraction>=1
      if(lip)edgeFraction--
      const grit=!ice&&type<.5,mist=type>=.5&&type<.676
      left=!left
      const dir=struck ? (rand()<.73?blow.side:-blow.side)
        : rand()<bias*(lip ? .39 : 1) ? -Math.sign(side) : left ? -1 : 1
      const force=power*(dir*side>0 ? inside : 1)
      const back=lip ? -.36+.91*rand()+.18*rand() : .51+rand()*.22-rand()*(skid*.86+.89*landing)
      const off=dir*(p.board ? .128 : lip ? stance+back*.25*p.brake+.051 : .21+.32*p.brake)
      const ox=az*off-ax*back,os=-ax*off-az*back
      const x=lerp(last.x,p.x,u)+ox, s=lerp(last.s,p.s,u)+os
      const y=lerp(last.y,p.y,u)+ox*dx+os*ds+(lip ? .017 : .038)
      // Consecutive cuts through the same snow lip release a short fan.
      const pulse=.94+.16*sin(x*.41+s*1.18)+.088*sin(s*2.27-x*.94)
      const jet=force*(pulse+impulse)
      const span=.16+.84*rand()
      let lateral,forward,lift,duration,size,alpha,tile
      if(lip){
        // Snow against the sidecut travels with the board for a moment
        // and peels away from either edge under binding pressure.
        lateral=dir*(.49+jet*(.55+span*2.18)+crumble*(.4+1.08*span))
        forward=p.speed*(.61+.24*rand())
        lift=.31+.33*rand()+jet*(.45+1.36*rand())+.7*crumble
        duration=.09+.097*rand()
        size=(.117+.139*force*powder+.11*crumble)*(.72+.55*rand())
        alpha=.58+.215*depth
        tile=16+Math.floor(rand()*4)
      }else{
        const fast=grit||ice
        // Keep the kick at the bindings when the board sinks, even
        // though the airborne fan is narrow at walking speed.
        const outside=rush*Math.max(0,-dir*side)
        const crest=clamp(outside*(span+.21+.86*rebound))*(.8+.2*depth)
        lateral=dir*((.28+.48*speed)*span+jet*(1.65+span*(fast?9.45:6.64))
          +crest*(mist?6.5:4.8)+crumble*span*(fast?3.1:1.6))
        forward=p.speed*(.09+.28*rand()+.065*skid+.11*crest)
        lift=.38+.56*rand()+jet*(2.07+4.13*rand())*(.773+.48*span)*(fast?1.17:1)*powder
          +crest*(4-2.5*depth)+crumble*(fast?1.04:.37)
        duration=mist ? .84+.30*rand() : .29+.27*rand()+.094*force
        size=ice ? .005+(.014+.01*force)*rand()**2 : grit ? .24+.33*rand() :
          (.117+force*(mist ? .515 : .38)*powder)*(.63+.75*rand())
        if(ice)size*=1.27+.66*(1-speed)
        else if(!grit)size*=1+crest*(.60-.51*depth)
        if(strike>0){
          // The chipped outer lip travels fastest. The slower plume
          // stays close to the bindings, then rolls into the wake.
          const dash=strike*(.38+.62*span)
          lateral+=dir*dash*(fast?3.02:2.31)
          forward+=dash*p.speed*(fast?.28:.19)
          lift=lift*(1-.33*strike*depth)+dash*(1-depth)*(fast?2.56:2.21)
          size*=1+strike*(.42-.5*depth)*(fast?.53:1)
        }
        alpha=ice ? .83+.17*rand() : grit ? .86 : mist ? .19+.12*depth : .47+.27*force+.16*depth
        // Encode the curl strength below the tile index. The replay
        // buffer then carries it without another particle attribute.
        tile=ice ? -1 : (grit ? 12 : mist ? 8 : 0)+Math.floor(rand()*4)+(fast?0:.8*crest)
      }
      if(sheet){
        lift*=1-.55*sheet
        lateral*=1-.45*sheet
        duration*=1-.28*sheet
        size*=1+(ice?.16:-.62)*sheet
      }
      const normal=yaw+(angle-yaw)*.48
      const vx=sx*forward+cos(normal)*lateral,vs=sz*forward-sin(normal)*lateral
      slopes.setXY(head,dx,ds)
      origins.setXYZW(head,x,y,-s,t-age)
      flow.setXYZW(head,vx,dx*vx+ds*vs+lift,-vs,duration)
      params.setXYZW(head,size,alpha,rand()*6.28-3.14,tile)
      head=(head+1)%count
      expires=Math.max(expires,t+duration)
    }
    // Soft snow breaks over the upturned noses before it reaches the
    // tails. Short, fast spray remains close enough for a helmet lens.
    // Sample along the swept path even when a frame spans a whole ski.
    const plough=clamp(depth*1.45)*clamp(p.speed*.23)*clamp(.22+p.sink*5)*(.42+.58*load)
    if(moving)front+=(compact?.68:1)*plough*(19+19*shear)*dt*p.speed
    const m=Math.floor(front)
    front-=m
    // At low speed the boots and the front binding reach the powder
    // that the submerged noses fail to lift out of their path.
    const push=clamp((Math.min(p.sink,p.snowDepth)-.078)*4.78)*clamp((16-p.speed)*.2)
    const press=.7*Math.max(0,p.sink-.105)
    const drive=Math.sqrt(clamp(p.speed/7)*load)
    for(let i=0;i<m;i++){
      const u=(i+rand())/m,age=(1-u)*dt
      const angle=lerp(last.boardYaw,p.boardYaw,u),yaw=lerp(last.yaw,p.yaw,u)
      const ax=sin(angle),az=cos(angle),sx=sin(yaw),sz=cos(yaw)
      const dir=(head%2)?1:-1,type=rand(),ice=type<.58
      // Divert a share of the existing bow chips to the cuffs. Keep
      // their random draw count, so untouched fast runs stay identical.
      const boot=type<.32*push
      const start=rand()
      const tip=boot ? (p.board ? .311 : .121)+start*.14 : (p.board ? .73 : .92+dir*.12*p.carve)-.22*start
      const off=dir*(p.board?.127:stance-tip*.25*p.brake+.046)
      const ox=az*off+ax*tip,os=-ax*off+az*tip
      const x=lerp(last.x,p.x,u)+ox,s=lerp(last.s,p.s,u)+os
      // Match the compacted pocket under the feet in snowprint.js.
      // The leading shoulder sits a few centimetres above this surface.
      const fall=clamp((Math.sqrt(.9604*off*off+.5184*tip*tip)-.32)/.94)
      const lower=press*(1.-fall*fall*(3-2*fall))
      const y=lerp(last.y,p.y,u)+ox*dx+os*ds+.017+push*(.038-lower)
      const pressure=(.72+shear*.51-dir*side*.36)*(.52+.48*speed)
      const cross=dir*(.49+rand()*3.2*pressure)*lerp(1,.78*drive,push)
      const forward=p.speed*(.46+.38*rand()+push*(boot ? .15 : .236))
      const vx=sx*forward+sz*cross,vs=sz*forward-sx*cross
      const toss=rand()
      const launch=boot ? 1.61 : ice ? 3.38 : 1.9
      const lift=lerp(.43+toss*pressure*(ice ? 4.2 : 2.22),
        drive*(.68+toss*(launch+.41*pressure)),push)
      const life=.08+rand()*.157+.089*push
      const grain=rand(),spin=rand()*6.28-3.14
      const tile=ice ? Math.floor(type*12) : Math.floor(rand()*4)
      const size=boot ? .097+.091*grain : ice ? .004+.008*grain : (.12+.148*grain)*(1-.25*push)
      const opacity=boot ? .52+.28*drive : ice ? .78 : .56+.23*push
      const kind=ice&&!boot ? -2-push : push>0 ? 20+tile+.75*push : 4+tile
      slopes.setXY(head,dx,ds)
      origins.setXYZW(head,x,y,-s,t-age)
      flow.setXYZW(head,vx,dx*vx+ds*vs+lift,-vs,life)
      params.setXYZW(head,size,opacity,spin,kind)
      head=(head+1)%count
      expires=Math.max(expires,t+life)
    }
    const births=n+m+(tips?poleSpray(tips,p,t,Math.min(p.speed,18)*dt,depth,dx,ds):0)
    if(births>0){
      mesh.visible=true
      // Only upload new births. The GPU advances all older particles.
      geo.instanceCount=Math.min(count,geo.instanceCount+births)
      history.record(t,births)
    }
    prev=moving?{x:p.x,y:p.y,s:p.s,yaw:p.yaw,boardYaw:p.boardYaw,carve:p.carve}:null
  }
  function follow(p,leader){
    if(!p||p.idle||leader.idle){
      chaser.value.w=pace.value=0
      return
    }
    // Both wakes part, but only the player can carry the helmet camera.
    pace.value=rival?p.speed:0
    const distance=leader.s-p.s
    const near=smooth((distance+5)/4)*smooth((47-distance)/10)*smooth((31-abs(p.x-leader.x))/8)
    const strength=near*smooth((p.speed-4)/20)
    chaser.value.set(p.x,p.y-p.sink,-p.s,strength)
    heading.value.set(sin(p.yaw),cos(p.yaw),.48*p.carve,1.52-.25*p.tuck)
  }
  // Only the hard chips patter against the suit. Sample the ballistic
  // stream before deflection. A short window along the direction of
  // travel gives a continuous pressure even between two render ticks.
  function wash(){
    const rider=chaser.value
    if(!rider.w||!mesh.visible)return 0
    const {x:sx,y:sz,z:lean,w:height}=heading.value
    const o=origins.array,v=flow.array,k=params.array,h=slopes.array
    let weight=0
    for(let j=0;j<geo.instanceCount;j++){
      const i=j*4
      if(k[i+3]!==-1)continue
      const t=now.value-o[i+3],life=v[i+3]
      if(t<.04||t>=life)continue
      const flight=(1-Math.exp(-1.25*t))/1.25
      const z=o[i+2]+v[i+2]*flight-rider.z
      if(abs(z)>2)continue
      const x=o[i]+v[i]*flight-rider.x
      const along=x*sx-z*sz
      if(abs(along)>1.26||abs(x)>2)continue
      const dx=h[j*2],ds=h[j*2+1]
      const rise=(v[i+1]-dx*v[i]+ds*v[i+2])*flight-9.81*(t-flight)/1.25
      if(rise<-.04)continue
      const y=o[i+1]-rider.y+rise-dx*(o[i]-rider.x)+ds*(o[i+2]-rider.z)
      if(y<0||y>height)continue
      const side=x*sz+z*sx-lean*Math.min(1,y)
      const area=1-(side/.53)**2-(along/1.26)**2
      if(area<=0)continue
      weight+=area*smooth((t-.04)/.09)*smooth((1-t/life)/.88)*k[i]
    }
    return rider.w*weight/(weight+(compact?.054:.075))
  }
  return {update,seek,resume,follow,wash,uniforms:mat.uniforms,reset(){
    resume()
    chaser.value.w=0
    history.reset()
    lastCollision=undefined
    rand=random(seed)
    left=false
    chips[0]=chips[1]=0
    for(const f of fields){f.clearUpdateRanges();f.array.fill(0)}
    prev=null; fraction=front=edgeFraction=head=expires=geo.instanceCount=0; mesh.visible=false
  }}
}

// Glints suspended in the air around the camera. Their positions wrap in
// world space and their exposure streak follows the direction of travel.
export function crystals(group){
  const geo=new THREE.BufferGeometry()
  const count=588
  const positions=Float32Array.from({length:count*3},()=>rand()*22)
  geo.setAttribute('position',new THREE.BufferAttribute(positions,3))
  const now={value:0},travel={value:new THREE.Vector3()},res={value:800}
  const rush={value:0},flow={value:0}
  const tint={value:new THREE.Color()}
  const mesh=new THREE.Points(geo,new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{now,travel,res,tint,flow,rush,
      ...(group.parent?.userData.beam??createBeam())},
    vertexShader:`
      uniform float now,res,flow,rush;
      uniform vec3 travel;
      ${beamGLSL}
      varying vec2 direction;
      varying float alpha,stretch,beam;
      void main(){
        float seed=fract(position.x*98.);
        vec3 wind=vec3(1.,0.,.18)*(.6+seed);
        vec3 drift=wind*flow+vec3(.26*sin(position.y+now),-(.22+.25*seed)*now,0.);
        vec3 delta=mod(position+drift-cameraPosition+11.,22.)-11.;
        // On a long boom the lens can be farther from the beam than
        // the entire particle field. Reuse a fraction of its crystals
        // around both headlamps. The lattice stays fixed in world space.
        float band=fract(seed*13.1);
        bool ahead=lampAxis.w>0.&&band<.54;
        float fade=1.-smoothstep(6.,11.,length(delta));
        if(ahead){
          vec3 center=lampOrigin+lampAxis.xyz*6.;
          if(band>.36&&rivalAxis.w>0.)center=rivalOrigin+rivalAxis.xyz*6.;
          // Scale the full 22 m cell before wrapping to keep density even.
          vec3 local=mod(.4*position+drift-center+4.4,8.8)-4.4;
          fade=1.-smoothstep(3.2,4.4,length(local));
          delta=local+center-cameraPosition;
        }
        beam=beamAt(delta+cameraPosition);
        vec3 mv=mat3(viewMatrix)*delta;
        float depth=max(.25,-mv.z);
        float glint=pow(max(0.,sin(position.y*47.+now*(2.6+3.5*seed))),12.);
        float shine=.08+.27*seed+.62*glint;
        if(ahead)shine=(.33+.42*glint+.42*seed)*beam;
        else shine+=beam*.21;

        vec3 motion=mat3(viewMatrix)*(travel-wind);
        vec2 drift2D=(motion.xy+motion.z*mv.xy/depth)*vec2(1.,-1.);
        direction=normalize(drift2D+vec2(.01,0.));
        // Exposure trails follow projected motion near the edges of
        // the lens. Leave the route ahead and the rider clear.
        float velocity=length(drift2D);
        float edge=projectionMatrix[0][0]*abs(mv.x)/depth;
        float streak=ahead?0.:rush*smoothstep(.31,.86,edge)*smoothstep(4.,19.,velocity);
        alpha=min(shine+streak*(.19+.20*seed),1.)*fade*smoothstep(.75,2.7,depth);
        stretch=1.+min(velocity*.054,1.8)+streak*(2.26+1.96*seed);
        float size=.007+.008*seed+.009*glint+beam*(.003+.028*smoothstep(4.,16.,depth));
        gl_PointSize=clamp((size+.004*streak)*res*stretch/depth,1.,ahead?6.:14.+21.*streak);
        gl_Position=projectionMatrix*vec4(mv,1.);
      }
    `,
    fragmentShader:`
      uniform vec3 tint;
      varying vec2 direction;
      varying float alpha,stretch,beam;
      void main(){
        vec2 xy=gl_PointCoord-.5;
        vec2 uv=vec2(dot(direction,xy),stretch*dot(vec2(-direction.y,direction.x),xy));
        float tail=smoothstep(2.8,5.1,stretch)*smoothstep(-.23,.42,uv.x);
        uv.y*=1.+.67*tail;
        vec3 color=mix(tint,vec3(1.,.91,.78),min(1.,.9*beam));
        gl_FragColor=vec4(color,alpha*(1.-.56*tail)*(1.-smoothstep(.018,.24,dot(uv,uv))));
        #include <colorspace_fragment>
      }
    `
  }))
  mesh.frustumCulled=false
  mesh.renderOrder=3
  mesh.onBeforeRender=renderer=>{
    res.value=renderer.domElement.height
  }
  group.add(mesh)
  return (p,t,distance)=>{
    now.value=t
    flow.value=distance
    rush.value=clamp((p.speed-17)/21)
    travel.value.set(p.speed*sin(p.yaw),-.28*p.speed,-p.speed*cos(p.yaw))
    tint.value.setHex([0xffffff,0xffe0b1,0xe8f5ff,0xc5edff][p.weather||0])
  }
}

export function skiSound(){
  return createSkiSound(contact)
}
