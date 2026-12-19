import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {smooth} from './world.js'
import {lamplight,nightLight} from './lamplight.js'

const steel=0x8495a7, dark=0x243042, rubber=0x121e2b, silver=0xc3d4dc
const red=0xfa4319, snow=0xf7fbff, amber=0xffb035
const glass=1, lamp=2, panel=3
const {PI,sin,cos}=Math

// One static mesh, plus instanced cabins and clamps. A material code lets the
// windows and running lights share the same draw as the rest of the body.
function kit(){
  const pieces=[]
  let mastZ=0,mastCm=0,end=0
  function anchor(z,y,sign){mastZ=z;mastCm=Math.round(100*y);end=sign}
  function add(g,c,x=0,y=0,z=0,finish=0){
    if(g.index)g=g.toNonIndexed()
    g.deleteAttribute('uv')
    const count=g.attributes.position.count
    const color=new T.Color(c),rgb=new Float32Array(count*3)
    // Integer station offsets and centimetre heights fit in the original
    // eight bytes per vertex, including the terminal's orientation.
    const surface=new T.BufferAttribute(new Int16Array(count*4),4)
    for(let i=0;i<count;i++){
      color.toArray(rgb,i*3)
      surface.setXYZW(i,finish,mastZ,mastCm,end)
    }
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    g.setAttribute('surface',surface)
    g.translate(x,y,z)
    pieces.push(g)
  }
  function block(c,x,y,z,w,h,d,r=0,finish=0){
    add(r?new RoundedBoxGeometry(w,h,d,1,r):new T.BoxGeometry(w,h,d),c,x,y,z,finish)
  }
  function rod(c,a,b,r,n=6){
    const start=new T.Vector3(...a),end=new T.Vector3(...b)
    const mid=start.clone().lerp(end,.5),axis=end.sub(start)
    const g=new T.CylinderGeometry(r,r,axis.length(),n,1,true)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()))
    add(g,c,mid.x,mid.y,mid.z)
  }
  function wheel(c,x,y,z,r,len){
    add(new T.CylinderGeometry(r,r,len,12).rotateZ(PI/2),c,x,y,z)
  }
  function merge(){
    const g=mergeGeometries(pieces)
    for(const p of pieces)p.dispose()
    return g
  }
  return {block,rod,wheel,add,merge,anchor}
}

// Sweep a stack of rounded rectangles. The continuous normals give the
// glazing a soft horizontal curve and a tighter radius at the corners.
function shell(kit,color,levels,finish=0){
  const points=[],indices=[]
  for(const [y,w,d] of levels){
    const r=Math.min(.34,w,d)
    for(let j=0;j<4;j++){
      const sx=j===0||j===3?1:-1,sz=j<2?1:-1
      for(let k=0;k<5;k++){
        const a=(j+k/4)*PI*.5
        points.push((w-r)*sx+r*cos(a),y,(d-r)*sz+r*sin(a))
      }
    }
  }
  for(let i=0;i<levels.length-1;i++){
    for(let j=0;j<20;j++){
      const a=i*20+j,b=i*20+(j+1)%20
      indices.push(a,a+20,b,b,a+20,b+20)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  kit.add(g,color,0,0,0,finish)
}

function cabin(){
  const car=kit(),{block,rod,wheel}=car
  // The hanger loops around the outside of the sheave train. A pivot lets
  // the grip follow the slope of the cable while the cabin hangs vertically.
  rod(steel,[.44,-.02,0],[.53,-.46,0],.077)
  rod(steel,[.53,-.46,0],[.53,-1.29,0],.082)
  wheel(dark,.53,-.45,0,.112,.19)
  for(const d of [-1,1]){
    rod(steel,[.53,-1.22,0],[0,-1.96,.38*d],.077)
    block(silver,0,-1.96,.38*d,.38,.18,.25)
  }
  block(dark,0,-2.02,0,.83,.16,1.42)
  shell(car,snow,[[-2.11,1.28,1.13],[-2.06,1.21,1.04],[-2.04,0,0]])
  shell(car,red,[[-2.41,1.38,1.24],[-2.24,1.37,1.22],[-2.13,1.31,1.16],[-2.09,1.24,1.09]])
  shell(car,rubber,[[-2.47,1.375,1.235],[-2.38,1.385,1.245]])
  shell(car,0x102339,[[-3.87,1.38,1.24],[-3.54,1.405,1.265],
    [-2.85,1.405,1.265],[-2.44,1.36,1.22]],glass)
  shell(car,rubber,[[-3.92,1.395,1.255],[-3.82,1.395,1.255]])
  shell(car,snow,[[-3.98,1.39,1.25],[-3.90,1.397,1.257]])
  shell(car,red,[[-4.54,1.24,1.10],[-4.44,1.33,1.19],[-3.96,1.388,1.248]])
  shell(car,dark,[[-4.65,0,0],[-4.65,1.12,.98],[-4.53,1.26,1.12]])
  for(const d of [-1,1]){
    // Split doors, rubber seals and footholds.
    block(rubber,d*1.40,-3.47,0,.04,2.12,.05)
    block(dark,0,-3.14,d*1.265,.052,1.43,.034)
    block(dark,d*1.46,-4.48,0,.32,.08,1.78)
    block(silver,d*1.61,-4.47,0,.03,.05,1.78)
    for(const e of [-1,1]){
      block(dark,1.39*d,-3.14,.84*e,.045,1.43,.053)
      block(silver,1.42*d,-3.13,.124*e,.043,.37,.037)
      block(rubber,0.82*e,-4.24,d*1.224,.33,.12,.045)
      block(amber,0.82*e,-4.23,d*1.254,.24,.046,.022,0,lamp)
      // Paired white summits on both nose panels.
      rod(snow,[.40*e,-4.35,d*1.225],[.13*e,-4.055,d*1.26],.038)
      rod(snow,[.13*e,-4.055,d*1.26],[-.08*e,-4.31,d*1.235],.038)
    }
  }
  // External ski baskets are on the loading side only.
  for(const e of [-1,1]){
    block(dark,1.48,-4.23,.61*e,.36,.31,.36)
    block(silver,1.54,-4.09,.61*e,.26,.055,.38)
    for(const offset of [-.077,.077]){
      const z=e*.61+offset
      block(dark,1.54,-3.51,z,.057,1.25,.095)
      block(offset<0?red:amber,1.54,-3.18,z,.06,.37,.10)
      rod(dark,[1.54,-2.91,z],[1.60,-2.78,z],.046)
    }
    block(rubber,1.51,-3.73,.61*e,.27,.09,.32)
  }
  return car.merge()
}

function grip(){
  const clamp=kit()
  clamp.block(dark,0,.083,0,.21,.20,1.08)
  clamp.block(silver,.22,.025,0,.54,.14,.29)
  clamp.wheel(dark,.44,0,0,.15,.15)
  clamp.wheel(silver,.52,0,0,.08,.05)
  for(const d of [-1,1])clamp.wheel(steel,.035,.11,.36*d,.117,.25)
  return clamp.merge()
}

// Reflections follow the window normal and the current light. A low-cost
// ridgeline stands in for the distant mountains, without a second scene pass.
function paint(scene,focus){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.10})
  mat.alphaToCoverage=true
  mat.onBeforeCompile=shader=>{
    shader.uniforms.racer=focus
    shader.uniforms.night=nightLight(scene)
    const varyings='varying vec4 part;varying vec4 windowView;varying float mastCover;\n'
    shader.vertexShader='attribute vec4 surface;uniform vec3 racer;'+varyings+shader.vertexShader
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        part=vec4(position,surface.x);
        mastCover=1.;
        #ifdef USE_INSTANCING
          vec3 eye=transpose(mat3(instanceMatrix))*(cameraPosition-instanceMatrix[3].xyz);
          windowView=vec4(eye-position,float(gl_InstanceID));
        #else
          windowView=vec4(position-vec3(${axis.toFixed(1)},surface.z*.01,surface.y),surface.w);
          if(surface.y==0.)windowView.z=100.;
          // Clear the whole tower when it crosses the follow boom. Every
          // fitting, down to the ladder rungs, shares the same mast centre.
          vec2 boom=racer.xz-cameraPosition.xz;
          float reach=length(boom);
          if(surface.y!=0. && reach>2.){
            vec2 offset=vec2(${axis.toFixed(1)},surface.y)-cameraPosition.xz;
            vec2 dir=boom/reach;
            float along=dot(dir,offset);
            float lateral=length(offset-along*dir);
            mastCover=mix(smoothstep(.65,1.95,lateral),1.,smoothstep(reach-1.8,reach,along));
          }
        #endif`)
    shader.fragmentShader=varyings+'uniform vec3 racer;uniform float night;\n'+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>',`#include <clipping_planes_fragment>
        // Clear the boom even on the wide follow camera. This is a colour
        // pass mask only, so passing a mast does not interrupt its shadow.
        vec3 target=-(viewMatrix*vec4(racer,1.)).xyz;
        float z=vViewPosition.z;
        float cover=mastCover*(target.z>1.?smoothstep(1.6,3.8,z):smoothstep(.45,1.85,z));
        if(target.z>1. && z<target.z){
          float zoom=target.z/max(z,.1);
          vec2 delta=(vViewPosition.xy*zoom-target.xy)*vec2(1.,.62);
          float reveal=smoothstep(.85,2.42,length(delta));
          cover*=mix(reveal,1.,smoothstep(-1.,0.,z-target.z));
        }
        if(cover<.08)discard;
        diffuseColor.a=cover;`)
      .replace('#include <opaque_fragment>',`
        if(part.w>1.5&&part.w<2.5){
          outgoingLight+=(1.25+.72*night)*vColor.rgb;
        }else if(part.w>.5&&part.w<1.5){
          vec3 eye=normalize(vViewPosition);
          vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
          float v=part.y+3.15;
          float h=ray.y+.20*v;
          float u=ray.x+.72*ray.z;
          float crest=.195+.07*sin(10.*u)+.033*sin(19.*u)+.018*sin(42.*u);
          float ridge=smoothstep(crest-.02,crest+.025,h);
          float rim=pow(1.-max(0.,dot(eye,normal)),3.);
          vec3 sky=fogColor*fogColor*mix(vec3(.56),vec3(.055,.23,.64),smoothstep(.12,.75,h));
          vec3 mountain=fogColor*fogColor*(.20+.67*smoothstep(-.06,crest,h));
          vec3 pane=mix(mountain,sky,ridge)*vec3(.27,.43,.59)*(.65+rim);

          // Project the two rows of seats along the viewing ray. The
          // silhouettes stay behind the glass as the cabin turns around.
          vec3 sight=normalize(windowView.xyz);
          float shadow=0.;
          for(int i=0;i<6;i++){
            float slot=float(i);
            float seed=fract(windowView.w*.71+slot*.43+.36);
            float row=i<3?-.65:.65;
            vec3 helmet=vec3((mod(slot,3.)-1.)*.69+.12*seed,-3.32+.20*seed,row);
            vec3 delta=helmet-part.xyz;
            float behind=max(0.,-dot(delta,sight));
            float head=length(delta+sight*behind)-.163;
            delta+=vec3(.018,-.47,0.);
            vec3 torso=delta+sight*max(0.,-dot(delta,sight));
            float jacket=length(torso*vec3(1.,.71,1.))-.29;
            float soft=.038+.044*behind;
            float seated=1.-smoothstep(-soft,soft,min(head,jacket));
            shadow=max(shadow,seated*step(.34,seed)*(1.-.18*behind));
          }
          float dusk=1.-smoothstep(.28,1.47,hemisphereLights[0].skyColor.g);
          vec3 inside=vec3(1.,.53,.19)*(.035+.77*dusk)*(.45+.49*v);
          inside+=vec3(1.,.72,.35)*(.05+.70*dusk)*smoothstep(.51,.66,v);
          outgoingLight=.46*outgoingLight+pane+inside*(1.-.80*shadow);
        }
        #ifndef USE_INSTANCING
          if(night>.5){
            // The drive enclosure is lit inside, above the return wheel.
            // Floodlights under the eaves pick out the steel supports.
            vec3 local=windowView.xyz-vec3(0.,0.,1.5*windowView.w);
            bool station=abs(windowView.w)>.5;
            vec3 warm=vec3(1.,.48,.17);
            if(part.w>2.5){
              float bay=abs(local.x)>3.8?local.z:local.x;
              float lit=.46+.35*cos(floor(bay)*2.2);
              float shade=smoothstep(.68,1.35,local.y);
              float tube=smoothstep(1.11,1.26,local.y)*(1.-smoothstep(.21,.46,abs(fract(bay)-.5)));
              outgoingLight+=warm*lit*(.21+.52*shade+.59*tube);
            }else if(abs(local.z)<6.){
              vec3 d=(station?vec3(2.83,.24,2.83):vec3(1.08,-.58,2.1))
                     -vec3(abs(local.x),local.y,abs(local.z));
              float falloff=(station?.55:.61)/(.64+dot(d,d));
              float bounce=station?1.-.89*smoothstep(.36,1.34,local.y):1.;
              outgoingLight+=warm*(vColor.rgb+.055)*falloff*bounce;
              if(local.y<0.)outgoingLight+=warm*vColor.rgb*(.08+.085*smoothstep(-17.,0.,local.y));
              if(station&&abs(local.z)>2.89&&abs(local.y-.59)<.048)
                outgoingLight+=warm*1.8*(1.-smoothstep(.42,.55,abs(abs(local.x)-2.71)));
            }
          }
        #endif
        #include <opaque_fragment>`)
  }
  return mat
}

const axis=-32, radius=3.1, clearance=16.8
function mast(kit,s,y,terminal){
  const {add,rod,block}=kit,x=axis,z=-s,base=y-clearance
  add(new T.CylinderGeometry(.34,.60,17.65,14),steel,x,y-8.86,z)
  for(const [h,r] of [[2.3,.60],[7.7,.52],[12.9,.44],[15.1,.42]]){
    add(new T.CylinderGeometry(r,r,.145,14),dark,x,base+h,z)
    add(new T.CylinderGeometry(r+.008,r+.008,.046,14),silver,x,base+h+.04,z)
  }
  // Access ladder, standoffs and cap at the servicing platform.
  const rear=z-.69
  for(const d of [-1,1]){
    const a=x+d*.235
    block(silver,a,base+8.73,rear,.054,13.4,.055)
    for(let j=3;j<16;j+=3)block(dark,a,base+j,z-.46,.059,.065,.5)
  }
  for(let j=0;j<40;j++)block(steel,x,base+2.15+j*.33,rear,.475,.035,.047)

  block(red,x,base+.50,z,1.64,3.12,1.64,.18)
  for(const d of [-1,1]){
    block(snow,x,base+1.84,z+d*.82,1.39,.104,.015)
    block(snow,x+d*.82,base+1.84,z,.015,.104,1.39)
    for(const e of [-1,1]){
      // White stitched peak detail on the padded cover.
      rod(snow,[x+.50*e,base+.86,z+d*.835],[x+.16*e,base+1.34,z+d*.835],.053)
      rod(snow,[x+.16*e,base+1.34,z+d*.835],[x-.12*e,base+.94,z+d*.835],.053)
      block(0xcb2b13,x+.525*e,base+.81,z+d*.822,.025,1.89,.023)
      block(0xcb2b13,x+d*.822,base+.81,z+.525*e,.023,1.89,.025)
    }
  }
  if(terminal)return
  block(dark,x,y-1.21,z,4.82,.41,.81)
  block(steel,x,y-1.13,z,4.90,.29,.83)
  block(snow,x,y-.95,z,4.90,.083,.85)
  for(const side of [-1,1]){
    const a=x+side*1.92
    rod(steel,[x,y-4.4,z],[a,y-1.17,z],.142)
    block(silver,a,y-.93,z,.39,.73,.42)
    // Walkways and handrails stay inboard of the moving hangers.
    block(dark,x+side*1.08,y-.50,z,1.11,.16,4.17)
    block(snow,x+side*1.08,y-.403,z,1.10,.061,4.18)
    for(const k of [-1,0,1]){
      block(silver,x+side*.65,y+.08,z+1.97*k,.051,1.08,.051)
      rod(steel,[a,y-1.05,z],[x+side*1.52,y-.55,z+1.82*k],.062)
    }
    block(steel,x+side*.65,y+.60,z,.068,.07,4.0)
    block(steel,x+side*.65,y+.14,z,.053,.051,4.0)
    block(amber,x+side*1.67,y-.42,z,.087,.16,4.19)
    for(const d of [-1,1]){
      block(steel,x+side*1.08,y+.60,z+d*1.97,.88,.07,.07)
      block(steel,x+side*1.49,y+.10,z+d*1.97,.07,1.09,.07)
      block(amber,x+side*1.075,y-.56,z+d*2.10,.31,.095,.03,0,lamp)
    }
  }
  // A crest marker, visible above the fog and snow.
  block(steel,x,y+.52,z,.15,1.48,.15)
  block(dark,x,y+1.23,z,.33,.11,.33)
  block(red,x,y+1.39,z,.23,.22,.23,0,lamp)
}

function sheaves(kit,s,side,line){
  const {block,rod,wheel}=kit,a=axis+side*radius
  const pad=a-side*.28
  for(const d of [-1,1]){
    const near=s+d*.57,far=s+d*1.64
    const y=line(s+d*1.10)-.53
    rod(steel,[pad,line(near)-.28,-near],[pad,line(far)-.28,-far],.105)
    wheel(dark,pad,y+.11,-s-d*1.10,.188,.24)
    rod(steel,[pad,y,-s-d*1.10],[pad,line(s)-.75,-s],.094)
    for(const q of [near,far]){
      const slope=(line(q+.1)-line(q-.1))*5
      const offset=.315/Math.hypot(1,slope)
      const yc=line(q)-offset,zc=-q-slope*offset
      wheel(rubber,a,yc,zc,.273,.20)
      wheel(silver,a+side*.10,yc,zc,.224,.046)
      wheel(dark,a+side*.14,yc,zc,.116,.06)
      wheel(steel,a-side*.16,yc,zc,.094,.50)
    }
  }
  block(dark,a-side*.70,line(s)-.76,-s,1.07,.24,.54)
  wheel(steel,pad,line(s)-.75,-s,.18,.32)
}

function station(kit,s,y,sign){
  const {block,add,rod}=kit,x=axis,z=-s
  // An enclosed drive above the return wheel, supported through the centre
  // so the suspended cabins can travel around the full outside arc.
  add(new T.CylinderGeometry(.63,.44,1.64,12),dark,x,y-.28,z)
  add(new T.CylinderGeometry(.92,.92,.36,16),steel,x,y-.47,z)
  add(new T.TorusGeometry(radius,.055,6,40,PI).rotateX(sign*PI/2),rubber,x,y,z)
  add(new T.CylinderGeometry(radius-.11,radius-.11,.28,32),dark,x,y,z)
  add(new T.CylinderGeometry(radius-.38,radius-.38,.31,32),steel,x,y,z)
  for(let i=0;i<6;i++){
    const a=i*PI/3
    rod(dark,[x,y-.29,z],[x+cos(a)*2.89,y-.15,z+sin(a)*2.89],.094)
  }
  const cz=z+sign*1.50
  block(steel,x,y+.42,cz,7.27,.19,5.70,.09)
  block(red,x,y+.99,cz,7.88,1.17,6.07,.36)
  block(snow,x,y+1.57,cz,7.98,.31,6.13,.146)
  for(const side of [-1,1]){
    block(dark,x+side*3.939,y+1.01,cz,.033,.55,5.30,0,panel)
    block(amber,x+side*3.944,y+.59,cz,.035,.078,5.29,0,lamp)
    block(dark,x,y+1.01,cz+side*3.03,7.06,.55,.036,0,panel)
    for(let i=-3;i<=3;i++){
      block(silver,x+i,y+1.01,cz+side*3.056,.086,.55,.04)
      if(Math.abs(i)<3)block(silver,x+side*3.968,y+1.01,cz+i,.042,.55,.086)
    }
    for(const d of [-1,1]){
      block(snow,x+side*2.79,y+.54,cz+2.73*d,1.06,.098,.11,0,lamp)
    }
  }
}

// Sag the rope between towers, easing onto the rollers and levelling it
// at the return wheels. Sample this same path for the grip and the cable.
function profile(world,stations){
  const height=stations.map(s=>world.height(axis,s)+clearance)
  const last=stations.length-1
  function span(i,s){
    const q=(s-stations[i])/(stations[i+1]-stations[i])
    return height[i]+(height[i+1]-height[i])*q-7.45*q*(1-q)
  }
  return s=>{
    const start=s-stations[0],end=stations[last]-s
    if(start<6)return height[0]+smooth(start/6)*(span(0,s)-height[0])
    if(end<6)return height[last]+smooth(end/6)*(span(last-1,s)-height[last])
    for(let i=1;i<last;i++){
      const ds=s-stations[i]
      if(ds< -2.3)return span(i-1,s)
      if(ds<2.3){
        const blend=smooth(.5+ds/4.6)
        return (1-blend)*span(i-1,s)+blend*span(i,s)
      }
    }
    return span(last-1,s)
  }
}

function cable(kit,stations,line){
  const points=[],start=stations[0],end=stations.at(-1)
  let time=0
  function append(s,speed){
    const y=line(s),pitch=Math.atan((line(s+.1)-line(s-.1))*5)
    if(points.length){
      const prev=points.at(-1)
      time+=2*Math.hypot(y-prev.y,s-prev.s)/(prev.speed+speed)
      for(const side of [-1,1]){
        const x=axis+side*radius
        kit.rod(dark,[x,prev.y,-prev.s],[x,y,-s],.048,6)
      }
    }
    points.push({s,y,pitch,time,speed})
  }
  const slow=1.75
  for(let i=0;i<stations.length-1;i++){
    const a=stations[i],b=stations[i+1]
    for(let s=a;s<b;){
      const edge=Math.min(s-start,end-s)
      append(s,slow+3.20*smooth(edge/13))
      s+=edge<7?.5:Math.min(s-a,b-s)<4?1:3
    }
  }
  append(end,slow)

  // The two straights run at constant haul speed in 3D. Slow down at the
  // terminal to limit outward swing. The other line reads the table in reverse.
  const curve=PI*radius/slow,half=time+curve
  function sample(t){
    const down=t<half,side=down?1:-1,at=down?t:t-half
    const angle=down?0:PI
    if(at>=time){
      const a=(at-time)*PI/curve
      const p=down?points.at(-1):points[0]
      return {s:p.s+side*radius*sin(a),y:p.y,yaw:a+angle,pitch:0,bank:.089*sin(a)}
    }
    const phase=down?at:time-at
    let lo=0,hi=points.length-1
    while(hi-lo>1){
      const mid=(lo+hi)>>1
      if(points[mid].time<phase)lo=mid
      else hi=mid
    }
    const a=points[lo],b=points[hi],q=(phase-a.time)/(b.time-a.time)
    return {s:a.s+(b.s-a.s)*q,y:a.y+(b.y-a.y)*q,
      pitch:side*(a.pitch+(b.pitch-a.pitch)*q),yaw:angle,bank:0}
  }
  return {period:2*half,sample}
}

export function createLift(scene,world){
  const stations=world.index===1?[-45,23,99,175]:[-45,23,99,171,240]
  const line=profile(world,stations),frame=kit()
  const {period,sample}=cable(frame,stations,line)
  const focus={value:new T.Vector3()},material=paint(scene,focus)
  const pool=lamplight(scene,world,material)
  const obstacles=stations.map((s,i)=>{
    const terminal=i===0||i===stations.length-1
    const sign=terminal?(i===0?1:-1):0
    frame.anchor(-s,line(s),sign)
    mast(frame,s,line(s),terminal)
    if(terminal)station(frame,s,line(s),sign)
    else for(const side of [-1,1])sheaves(frame,s,side,line)
    for(const side of [-1,1]){
      if(terminal)pool(axis+side*3.4,s-sign*1.5,9.5,12,.235)
      else pool(axis+side*2.15,s-1.7,8,9,.094)
    }
    return {x:axis,s,r:1,kind:'lift'}
  })
  const infrastructure=new T.Mesh(frame.merge(),material)
  const count=Math.round(period/10.8)
  const cars=new T.InstancedMesh(cabin(),material,count)
  const grips=new T.InstancedMesh(grip(),material,count)
  const group=new T.Group()
  for(const m of [cars,grips]){
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    m.frustumCulled=false
  }
  for(const m of [infrastructure,cars,grips]){
    m.castShadow=m.receiveShadow=true
    group.add(m)
  }
  scene.add(group)
  const base=new T.Matrix4(),local=new T.Matrix4(),tilt=new T.Matrix4()
  function update(t,p,behind=80){
    group.visible=!p||p.s<stations.at(-1)+behind
    if(!group.visible)return
    if(p)focus.value.set(p.x,p.y+.84-p.sink,-p.s)
    for(let i=0;i<count;i++){
      const {s,y,yaw,pitch,bank}=sample((t+13.5+i*period/count)%period)
      base.makeRotationY(yaw).setPosition(axis+radius*cos(yaw),y,-s)
      grips.setMatrixAt(i,local.copy(base).multiply(tilt.makeRotationX(pitch)))
      const wind=.012*sin(.84*t+.032*s)*cos(yaw)
      const sway=wind+.015*sin(1.88*t+i*2.4)+bank
      local.copy(base).multiply(tilt.makeRotationZ(sway))
      local.multiply(tilt.makeRotationX(.009*sin(2.14*t+1.8*i)))
      cars.setMatrixAt(i,local)
    }
    cars.instanceMatrix.needsUpdate=grips.instanceMatrix.needsUpdate=true
  }
  update(0)
  return {update,obstacles}
}

// Cable columns keep the running rope above tree crowns. Both directions
// share the same sag equation as the moving grip, including at a support.
export function mountainLifts(scene,world){
  const focus={value:new T.Vector3()},material=paint(scene,focus)
  const pool=lamplight(scene,world,material)
  const paths=[],obstacles=[],terminals=new Set()
  const berth=world.berth
  const span=(a,b,t)=>a.y+(b.y-a.y)*t-8*t*(1-t)
  const at=(a,b,t)=>a+(b-a)*t
  let capacity=0
  for(const {upper,lower} of world.lifts){
    const branch=upper.lane!==1
    const a=upper.x+berth[upper.id],b=lower.x+(branch?(upper.lane===0?-58:71):berth[lower.id])
    const length=lower.s-upper.s,parts=Math.ceil(length/123)
    const yaw=Math.atan2(a-b,length)
    const frame=kit(),{block,rod}=frame
    const supports=[]
    for(let i=0;i<=parts;i++){
      const end=i===0||i===parts
      const anchor=upper.s+length*i/parts
      let s=anchor,x=at(a,b,i/parts)
      if(!end){
        // Move a column along the rope if it would obstruct a ski line.
        let clear=false
        for(const shift of [0,-14,14,-26,26,-39,39]){
          const candidate=anchor+shift,u=at(a,b,(candidate-upper.s)/length)
          if(Math.abs(world.trail(u,candidate))<16||Math.abs(2030-candidate)<18)continue
          if(world.places.some(q=>Math.abs(q.s-candidate)<46&&Math.abs(q.x-u)<(q.kind==='arch'?84:62)))continue
          x=u;s=candidate;clear=true;break
        }
        if(!clear)continue
      }
      const ground=world.height(x,s)
      const clearance=upper.id==='middle'?31*smooth((142-Math.abs(s-2030))/80):0
      const y=ground+(end?19:23)+clearance
      supports.push({x,s,ground,y,end})
    }
    // Check at intervals along the span as well as at each tower. A
    // convex shoulder between columns must still clear the cabin floor.
    for(let i=1;i<supports.length;i++){
      const l=supports[i-1],r=supports[i]
      let raise=0
      for(let j=1;j<21;j++){
        const t=j/21,s=at(l.s,r.s,t),x=at(l.x,r.x,t)
        const margin=Math.min(20,10+Math.min(s-upper.s,lower.s-s)*.14)
        raise=Math.max(raise,world.height(x,s)+margin-span(l,r,t))
      }
      l.y+=raise;r.y+=raise
    }
    function column({x,s,y,end,ground}){
      const z=-s
      if(end&&terminals.has(x+':'+s))return
      if(end)terminals.add(x+':'+s)
      obstacles.push({x,s,r:end?2.7:.88,kind:'lift'})
      rod(steel,[x,ground-2,z],[x,y,z],end?1.5:.62,10)
      block(dark,x,ground+.3,z,end?4:1.7,3.5,end?4:1.7)
      block(red,x,ground+1.72,z,end?4.1:1.8,.5,end?4.1:1.8)
      block(dark,x,y-.85,z,8,.5,1.42)
      for(const side of [-1,1]){
        rod(steel,[x,y-4,z],[x+side*3.4,y-.86,z],.16)
        block(steel,x+side*3,y-.36,z,.64,.38,2.95)
        for(const k of [-1,0,1])frame.wheel(rubber,x+side*3,y-.2,z+k,.22,.35)
      }
      if(end){
        block(silver,x,y+1,z,11,3.2,14)
        block(dark,x,y+1.45,z,11.1,1.2,14.1)
        block(red,x,y+.35,z,11.2,.69,14.2)
        block(snow,x,y+2.7,z,11.8,.6,14.6)
        for(const side of [-1,1]){
          block(amber,x,y-.63,z+side*6,9,.16,.21,0,lamp)
          for(let k=-4;k<=4;k++)block(steel,x+k*1.2,y+1.45,z+side*7.08,.15,1.4,.15)
        }
        pool(x,s,14,15,.26)
      }
    }
    for(let i=0;i<supports.length;i++){
      const node=supports[i],{x,s}=node,z=-s
      column(node)
      if(!i)continue
      const l=supports[i-1]
      for(const side of [-3,3]){
        let prev=[l.x+side,l.y,-l.s]
        for(let j=1;j<=10;j++){
          const t=j/10,point=[at(l.x,x,t)+side,span(l,node,t),-at(l.s,s,t)]
          rod(dark,prev,point,.055,5)
          prev=point
        }
      }
    }
    const line=new T.Mesh(frame.merge(),material)
    line.receiveShadow=line.castShadow=true
    scene.add(line)
    const count=Math.ceil(2*length/99)
    capacity+=count
    function point(s,side,out){
      let k=1
      while(k<supports.length-1&&supports[k].s<s)k++
      const l=supports[k-1],r=supports[k],u=(s-l.s)/(r.s-l.s)
      out.x=at(l.x,r.x,u)+side*3
      out.y=span(l,r,u)
      out.s=s
      out.pitch=Math.atan2((r.y-l.y-8+16*u)*side,r.s-l.s)
    }
    paths.push({line,supports,upper,lower,count,length,yaw,point})
  }
  const cars=new T.InstancedMesh(cabin(),material,capacity)
  const grips=new T.InstancedMesh(grip(),material,capacity)
  for(const m of [cars,grips]){
    m.instanceMatrix.setUsage(T.DynamicDrawUsage)
    m.frustumCulled=false;m.castShadow=m.receiveShadow=true
    scene.add(m)
  }
  const base=new T.Matrix4(),tilt=new T.Matrix4()
  const car={}
  function update(t,p,behind=150,eye){
    if(eye)focus.value.copy(eye)
    else focus.value.set(p.x,p.y+.84-(p.sink||0),-p.s)
    let n=0
    for(const {line,point,upper,lower,count,length,yaw} of paths){
      line.visible=lower.s>p.s-behind&&upper.s<p.s+1800
      if(!line.visible)continue
      for(let i=0;i<count;i++){
        const d=(t*6.6+11+i*length*2/count)%(length*2)
        const side=d<length?1:-1
        const s=upper.s+Math.min(d,length*2-d)
        if(s<p.s-behind||s>p.s+1020)continue
        point(s,side,car)
        if(Math.abs(car.x-p.x)>900)continue
        const angle=yaw+(side===1?PI:0)
        base.makeRotationY(angle).setPosition(car.x,car.y,-s)
        grips.setMatrixAt(n,tilt.makeRotationX(-car.pitch).premultiply(base))
        cars.setMatrixAt(n++,base.multiply(tilt.makeRotationZ(.02*sin(t*1.32+i))))
      }
    }
    cars.count=grips.count=n
    cars.instanceMatrix.needsUpdate=grips.instanceMatrix.needsUpdate=true
  }
  // Follow a real cabin on its final span. The grip and tracking lens
  // sample exactly the same cable position, even during slow frames.
  function ride(stop){
    const path=paths.find(route=>route.upper===stop)||paths.find(route=>route.lower===stop)
    const uphill=path.upper===stop,side=uphill?-1:1
    const camera=new T.PerspectiveCamera(40,16/9,.18,35000)
    const pose={yaw:path.yaw,speed:6.6,sink:0}
    const duration=4.2
    function sample(age){
      const u=age/duration
      const remaining=69-6.6*age
      const s=stop.s-side*remaining
      const d=path.length*(uphill?2:1)-remaining
      path.point(s,side,pose)
      const offset=side*(5.6+5.2*smooth(u))
      camera.position.set(pose.x+offset,pose.y+.3+1.4*u,-s+9.5-3.5*u)
      camera.lookAt(pose.x-side*1.7,pose.y-3.2,-s-1.4)
      update((d-11)/6.6,pose,140,camera.position)
      return pose
    }
    return {duration,camera,sample,stop}
  }
  return {obstacles,update,paths,ride}
}
