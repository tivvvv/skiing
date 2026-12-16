import * as T from 'three'
import {random} from './world.js'
import {branchContacts,windPockets} from './branches.js'
import {beamGLSL} from './headlamp.js'

// Keep the bough impulse and the snow it sheds on one clock. During
// a seek only the active bursts need to be rebuilt, never the whole run.
const lifetime=1.8,capacity=1536
function material(lighting){
  const {sun,drift,skier,shade,light,scatter,cloud,lampOrigin,lampAxis,rivalOrigin,rivalAxis}=lighting
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),now:{value:0},sun,drift,skier,
      shade,light,scatter,flakeMap:cloud,lampOrigin,lampAxis,rivalOrigin,rivalAxis},
    vertexShader:`
      #include <fog_pars_vertex>
      ${beamGLSL}
      uniform float now;
      uniform vec3 sun,drift,skier;
      attribute vec4 source,launch,shape;
      attribute vec3 bed;
      varying vec2 local,atlas,lit;
      varying vec4 grain;
      varying float clearance;
      void main(){
        gl_Position=vec4(2.,2.,2.,1.);
        float t=now-source.w,age=t/shape.w;
        if(age>=1.||t<0.)return;
        // Packed snow drops quickly. The cloud of loose crystals lingers
        // higher on the branch and is carried across the slope by gusts.
        bool dust=launch.w<.5,chip=launch.w>1.5,shed=launch.w<0.;
        float drag=dust?4.6:chip?1.9:.69;
        float v=exp(-drag*t),travel=(1.-v)/drag;
        vec3 point=source.xyz+launch.xyz*travel;
        point.y-=9.81*(t-travel)/drag;
        point.xz+=(shed?launch.xz:drift.xz*(dust?.74:chip?.48:.16))*(t-travel);
        vec4 mvPosition=modelViewMatrix*vec4(point,1.);
        float depth=-mvPosition.z;
        if(depth<.35||depth>170.)return;
        float opacity=shape.y*smoothstep(.52,2.4,depth)*(1.-smoothstep(114.,170.,depth));
        if(shed)opacity*=1.-smoothstep(22.,32.,distance(skier.xz,source.xz));
        opacity*=smoothstep(0.,dust?.09:.022,t)*(1.-smoothstep(dust?.18:.65,1.,age));
        vec2 size=shape.x*vec2(1.,.75);
        float spin=shape.z+t*(dust?1.4:5.)*sin(2.5*shape.z);
        if(dust)size*=.32+1.34*sqrt(age);
        else if(chip){
          vec3 velocity=mat3(viewMatrix)*(launch.xyz*v-vec3(0.,9.81*travel,0.));
          spin=atan(velocity.y,velocity.x+.0001);
          size.x+=min(.046,length(velocity.xy)*.003);
        }
        // Keep the chase lens readable when the player passes through
        // a falling pocket, but leave it dense above the shoulders.
        vec3 head=(viewMatrix*vec4(skier,1.)).xyz;
        if(head.z< -1.4&&mvPosition.z>head.z-.2){
          float k=max(.12,-depth/head.z);
          vec2 offset=(mvPosition.xy-k*head.xy)/k;
          opacity*=mix(dust?.09:.46,1.,smoothstep(.31,.93,length(offset)-size.x));
        }
        vec2 axis=vec2(cos(spin),sin(spin));
        mat2 turn=mat2(axis,vec2(-axis.y,axis.x));
        local=position.xy;
        vec2 corner=turn*(local*size);
        vec3 up=vec3(-bed.y,1.,-bed.z);
        clearance=point.y-bed.x-dot(point.xz-source.xz,bed.yz)+dot((mat3(viewMatrix)*up).xy,corner);
        mvPosition.xy+=corner;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
        float quadrant=mod(floor(shape.z*8.),4.);
        atlas=(vec2(mod(quadrant,2.),floor(.5*quadrant))+.5+.49*local)*.5;
        vec3 key=mat3(viewMatrix)*sun;
        lit=(key.xy+vec2(0.,.56))*turn;
        grain=vec4(opacity,launch.w,beamAt(point),smoothstep(-.15,.94,dot(normalize(mvPosition.xyz),key)));
      }
    `,
    fragmentShader:`
      #include <fog_pars_fragment>
      uniform sampler2D flakeMap;
      uniform vec3 shade,light;
      uniform vec4 scatter;
      varying vec2 local,atlas,lit;
      varying vec4 grain;
      varying float clearance;
      void main(){
        float opacity=grain.x*smoothstep(-.013,.052,clearance);
        float luminance,transmission;
        if(grain.y>1.5){
          vec2 uv=abs(local);
          opacity*=1.-smoothstep(.28,1.,max(uv.y,uv.x+.55*uv.y));
          luminance=.91+.09*local.y;
          transmission=.9;
        }else{
          vec4 puff=texture2D(flakeMap,atlas);
          bool fine=grain.y<.5;
          opacity*=fine?puff.r+.6*puff.a:smoothstep(.05,.42,puff.r)+.34*puff.a;
          float lobe=dot(lit,.52*local+1.67*(puff.gb-.5));
          luminance=smoothstep(-.86,.82,lobe+.41-.52*puff.r+.34*puff.a);
          transmission=(1.-.72*puff.r)*(fine?.88:.54);
        }
        vec3 color=mix(shade,light,luminance);
        color=mix(color,scatter.rgb,transmission*scatter.a*grain.w);
        color+=vec3(.78,.64,.46)*grain.z*(.47+.53*transmission);
        gl_FragColor=vec4(color,min(1.,opacity));
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  })
}

export function branchFall(group,world,forest,lighting,rustle){
  const contacts=[0,1].map(()=>branchContacts(forest.trees,forest.models,world))
  const blowing=windPockets(forest)
  const events=[],flags=[],active=[]
  let listener,prepared=false
  const geo=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(2,2))
  const mesh=new T.Mesh(geo,material(lighting))
  mesh.frustumCulled=mesh.visible=false
  mesh.renderOrder=3
  mesh.name='Bough snow'
  group.add(mesh)
  function attribute(name,n=4){
    const a=new T.InstancedBufferAttribute(new Float32Array(capacity*n),n)
    geo.setAttribute(name,a.setUsage(T.DynamicDrawUsage))
    return a
  }
  const source=attribute('source'),launch=attribute('launch'),shape=attribute('shape'),bed=attribute('bed',3)
  // A flexing pole breaks the crust around its foot. Most of the snow
  // goes downhill with the shaft. A few faster chips kick out sideways.
  function scatter({x,s,time,side,strength,seed,kind},first){
    const rnd=random(seed),z=-s
    const floor=world.height(x,s)
    const sx=world.height(x+.5,s)-world.height(x-.5,s)
    const sz=world.height(x,s-.5)-world.height(x,s+.5)
    const power=Math.sqrt(strength)*(kind==='marker'?.77:1)
    const end=Math.min(capacity,first+Math.round(108*power))
    for(let i=first;i<end;i++){
      const j=i-first,chip=j%6!==0,type=chip?j%4===1?1:2:0
      const angle=6.283*rnd(),radius=.04+.13*rnd()
      const dx=radius*Math.cos(angle),dz=radius*Math.sin(angle)
      const y=floor+dx*sx+dz*sz
      const speed=power*(.52+2.86*rnd())
      const vx=speed*(.94*Math.cos(angle)+.27*side)
      const vz=speed*(.68*Math.sin(angle)-.91)
      const vy=power*(.72+2.67*rnd())+sx*vx+sz*vz
      source.setXYZW(i,x+dx,y+.045+.048*rnd(),z+dz,time+.071*rnd()**2)
      launch.setXYZW(i,vx,vy,vz,type)
      bed.setXYZ(i,y,sx,sz)
      const size=type===0?.21+.26*rnd():type===1?.029+.044*rnd():.008+.02*rnd()
      shape.setXYZW(i,size*(.61+.39*power),chip?.91:.19+.24*power,6.283*rnd(),.44+.4*rnd())
    }
    return end
  }
  // Reserve the leading slots for direct contacts. Wind only lifts the
  // lightest crystals, with a longer trail and no impact or sound.
  function wisp({seed,time,tip,dx,dz,strength},first){
    const rnd=random(seed),floor=world.height(tip.x,-tip.z)
    const end=Math.min(capacity,first+20)
    for(let i=first;i<end;i++){
      const gain=.53+.5*rnd()
      source.setXYZW(i,tip.x+.25*rnd(),tip.y+.14*rnd(),tip.z+.24*(rnd()-.5),time+.38*rnd())
      launch.setXYZW(i,dx*gain,.96*rnd(),dz*gain+.56*(rnd()-.5),-1)
      bed.setXYZ(i,floor,0,0)
      shape.setXYZW(i,.16+.36*rnd(),(.12+.25*strength)*(.5+.5*rnd()),6.283*rnd(),.67+.72*rnd())
    }
    return end
  }
  function burst(event,first){
    const {dx,dz,hit,strength,seed,time,sources}=event
    const rnd=random(seed),power=.3+strength
    const count=Math.min(capacity-first,Math.round((hit?230:160)*power))
    // Sample the underlying slope once for each loaded spray. A separate
    // tangent per spray keeps even the uphill edge out of the snow.
    const caps=sources.map(({x,y,z})=>{
      const floor=world.height(x,-z)
      const sx=world.height(x+.5,-z)-world.height(x-.5,-z)
      const sz=world.height(x,-z-.5)-world.height(x,-z+.5)
      return {x,y,z,floor,sx,sz}
    })
    for(let i=0;i<count;i++){
      const j=first+i,k=Math.floor(rnd()*caps.length),{x,y,z,floor,sx,sz}=caps[k]
      const kind=i%8===0?0:i%5===0?1:2
      const angle=rnd()*6.283,u=Math.cos(angle),v=Math.sin(angle)
      const radius=.17*Math.sqrt(rnd())
      const delay=.105*k/caps.length+rnd()**2*.085
      const spread=(.36+rnd()*1.82)*power,push=(.28+rnd()*.86)*power
      const lift=(rnd()-.27)*1.86*power
      source.setXYZW(j,x+u*radius,y+.12*(rnd()-.5),z+v*radius,time+delay)
      launch.setXYZW(j,dx*push+u*spread,lift,dz*push+v*spread,kind)
      bed.setXYZ(j,floor+radius*(u*sx+v*sz),sx,sz)
      const size=kind===0?.32+.42*rnd():kind===1?.048+.085*rnd():.009+.025*rnd()**2
      const opacity=kind===0?.24+.21*rnd():.72+.27*rnd()
      shape.setXYZW(j,size,opacity,6.283*rnd(),.89+.65*rnd())
    }
    return first+count
  }
  function emit(event){
    while(events.length&&events[0].time<event.time-8-lifetime)events.shift()
    events.push(event)
    if(listener)rustle?.(event,listener)
  }
  function flag(event){
    while(flags.length&&flags[0].time<event.time-8-lifetime)flags.shift()
    flags.push(event)
  }
  function sample(p,root,t,index=0){
    if(index===0)listener=p
    if(p&&!p.idle&&root.visible)contacts[index].sample(p,root,t,emit)
    else contacts[index].reset()
  }
  function show(t,p){
    forest.shake(events,t)
    let n=0,changed=false
    // Most recent first. Simultaneous contact from both skiers shares
    // one draw without cycling any of the edge spray's replay slots.
    for(let i=events.length-1;i>=0;i--){
      const event=events[i],age=t-event.time
      if(age>lifetime)break
      if(age<0)continue
      if(active[n]!==event)changed=true
      active[n++]=event
    }
    for(let i=flags.length-1;i>=0;i--){
      const event=flags[i],age=t-event.time
      if(age>1)break
      if(age<0||event.strength<.08)continue
      if(active[n]!==event)changed=true
      active[n++]=event
    }
    for(const event of blowing(p,t,lifetime)){
      if(active[n]!==event)changed=true
      active[n++]=event
    }
    mesh.material.uniforms.now.value=t
    // Let the menu initialise the shader and buffers once. An empty
    // instance range costs no draw and leaves the first strike smooth.
    mesh.visible=n>0||(!prepared&&p?.idle===true)
    prepared||=mesh.visible
    if(!changed&&active.length===n)return
    active.length=n
    let count=0
    for(const event of active){
      if(event.tip)count=wisp(event,count)
      else if(event.tree)count=burst(event,count)
      else count=scatter(event,count)
    }
    geo.instanceCount=count
    if(count)for(const field of [source,launch,shape,bed]){
      field.clearUpdateRanges()
      field.addUpdateRange(0,count*field.itemSize)
      field.needsUpdate=true
    }
  }
  function reset(){
    for(const c of contacts)c.reset()
    listener=null
    events.length=flags.length=active.length=geo.instanceCount=0
    mesh.visible=false
  }
  reset()
  return {sample,show,flag,reset}
}
