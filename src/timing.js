import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {visibilityGLSL} from './sightline.js'
import {lamplight,nightLight} from './lamplight.js'

// The HUD, finish arch and results all truncate the same simulation tick.
const centiseconds=t=>Math.floor(t*100+.000001)
export function clock(t){
  const c=centiseconds(t),nn=x=>String(Math.floor(x)).padStart(2,'0')
  return nn(c/6000)+':'+nn(c/100%60)+'.'+nn(c%100)
}

// Subtract the two displayed times. At the finish, two different ticks
// can share a hundredth, but only a shared tick is an official tie.
export function timeGap(player,other,finish=false){
  const gap=Math.abs(centiseconds(player)-centiseconds(other))
  if(!gap&&(!finish||player===other))return {tone:'',label:'并列'}
  const lead=player<other,seconds=gap?(gap/100).toFixed(2):'<0.01'
  return {tone:lead?'ahead':'behind',label:(lead?'领先 ':'落后 ')+seconds+' s'}
}

export function finishGap(world,p,other){
  if(other.done)return timeGap(p.time,other.time,true)
  return {tone:'ahead',label:'领先 '+Math.ceil(world.length-other.s)+' m'}
}

// Show the player's crossing immediately. Start a fresh comparison
// window when the second rider passes, even after a very long lead.
export function liveSplit(p,other){
  const i=p.splits.length-1
  if(i<0)return
  const a=p.splits[i],b=other.splits[i]
  if(p.time-Math.max(a,b??0)<3){
    return {number:String(i+1),label:b==null?clock(a):timeGap(a,b).label}
  }
}

// The opponent keeps skiing beyond the line. Use the official time, but
// only once the playback cursor has actually reached that crossing.
export function finishDigits(digits,p,opponent){
  const now=p.time||0
  const crossed=opponent?.done&&now>=opponent.time
  let c=Math.min(599999,centiseconds(crossed?opponent.time:now))
  for(let i=5;i>=0;i--){
    const radix=i===2?6:10
    digits[i]=c%radix
    c=Math.floor(c/radix)
  }
  if(crossed)return p.done&&now===opponent.time?3:2
  return p.done?1:0
}

// One pair of faces, six uniforms. No font atlas or per-frame texture
// uploads. Filter the strips separately from the individual LED cells.
function display(scene,focus){
  const uniforms={...T.UniformsUtils.clone(T.UniformsLib.fog),racer:focus,
    night:nightLight(scene),digits:{value:new Float32Array(6)},result:{value:0}}
  const material=new T.ShaderMaterial({
    uniforms,fog:true,transparent:true,
    vertexShader:`
      #include <fog_pars_vertex>
      varying vec3 vViewPosition;
      varying vec2 board;
      void main(){
        board=(uv-.5)*vec2(8.55,1.73);
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        vViewPosition=-mvPosition.xyz;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      varying vec3 vViewPosition;
      uniform vec4 racer;
      varying vec2 board;
      uniform float digits[6],result,night;
      const int masks[10]=int[10](63,6,91,79,102,109,125,7,127,111);
      float strip(vec2 p,int mask,int bit,float aa){
        p=abs(p);
        float edge=max(p.y-.078,p.x+p.y-.344);
        return (mask&bit)==0?0.:1.-smoothstep(-aa,aa,edge);
      }
      void main(){
        float x=abs(board.x);
        int i=x<1.21?0:x<2.42?1:2;
        int index=board.x<0.?2-i:3+i;
        int mask=masks[int(digits[index])];
        float aa=clamp(.62*max(fwidth(board.x),fwidth(board.y)),.001,.45);
        vec2 p=vec2(x-(i==0?.52:i==1?1.90:2.94),board.y);
        p.x*=sign(board.x);
        float h=strip(vec2(p.x,abs(p.y)-.6),mask,p.y>0.?1:8,aa);
        float v=strip(vec2(abs(p.y)-.3,abs(p.x)-.36),mask,
          p.x>0.?(p.y>0.?2:4):(p.y>0.?32:16),aa);
        float digit=max(max(h,v),strip(p,mask,64,aa));
        float dotD=length(vec2(x-1.21,board.x<0.?abs(p.y)-.29:p.y+.57));
        float dots=1.-smoothstep(.102-aa,.102+aa,dotD);
        float side=1.-smoothstep(.148-aa,.148+aa,abs(x-3.92)+abs(p.y));
        vec3 amber=vec3(1.3,.49,.05);
        vec3 lit=result<.5?amber:result<1.5?vec3(1.5,.76,.12):result<2.5?vec3(.06,1.,.84):vec3(1.);
        vec2 cell=fract(board*23.)-.5;
        float led=1.-.48*smoothstep(.33,.53,length(cell))*(1.-smoothstep(.003,.015,aa));
        vec3 rgb=vec3(.006,.012,.023)*(1.-.64*night);
        rgb+=lit*led*(max(digit,dots)+side*(result>0.?1.:0.));
        gl_FragColor=vec4(rgb,1.);
        ${visibilityGLSL}
        if(visibility<.01)discard;
        gl_FragColor.a=visibility;
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  })
  const front=new T.PlaneGeometry(8.55,1.73)
  const back=front.clone().rotateY(Math.PI).translate(0,9.55,.09)
  front.translate(0,9.55,.63)
  return new T.Mesh(mergeGeometries([front,back]),material)
}

// Keep the array facing along the beam axis. The halo is projected onto
// a second, camera-facing quad and fades as the skier passes underneath.
function floodlights(group,box,night,focus){
  const panels=[],halos=[]
  const trim=0xa9bdcf,metal=0x273d55
  for(const side of [-1,1]){
    const x=side*10
    for(const d of [-.24,.24])box(x+d,8.95,0,.123,.46,.12,metal)
    const tilt=new T.Matrix4().makeRotationFromEuler(new T.Euler(.76,-side*.32,0,'YXZ'))
    tilt.setPosition(x,9.46,.06)
    const face=(w,h,z)=>new T.PlaneGeometry(w,h).translate(0,0,z).applyMatrix4(tilt)
    box(0,0,0,1.99,1.04,.49,metal,tilt)
    box(0,0,.23,2.04,1.09,.121,trim,tilt)
    box(0,0,.29,1.94,.99,.051,0x071629,tilt)
    for(const off of [-.75,-.25,.25,.75])box(off,0,-.26,.056,.87,.098,0x13263d,tilt)
    panels.push(face(1.86,.91,.32))
    halos.push(face(0,0,.38))
  }
  const lamp=new T.Mesh(mergeGeometries(panels),new T.ShaderMaterial({
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),night,racer:focus},
    fog:true,transparent:true,
    vertexShader:`
      #include <fog_pars_vertex>
      varying vec3 vViewPosition;
      varying vec2 cell;
      void main(){
        cell=uv*vec2(4.,2.);
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        vViewPosition=-mvPosition.xyz;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      varying vec3 vViewPosition;
      uniform vec4 racer;
      uniform float night;
      varying vec2 cell;
      void main(){
        float aa=max(fwidth(cell.x),fwidth(cell.y));
        vec2 d=abs(fract(cell)-.5);
        float lens=1.-smoothstep(.37,.47,length(d));
        float diffuser=1.-smoothstep(.42,.475,max(d.x,d.y));
        float v=mix(lens*.74+diffuser*.26,.632,smoothstep(.05,.4,aa));
        vec3 day=vec3(.033,.048,.079)+vec3(.39,.48,.59)*v;
        vec3 lit=vec3(.19,.126,.04)+vec3(2.,1.75,1.24)*v;
        gl_FragColor=vec4(mix(day,lit,night),1.);
        ${visibilityGLSL}
        if(visibility<.01)discard;
        gl_FragColor.a=visibility;
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  }))
  const halo=new T.Mesh(mergeGeometries(halos),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 ray;
      varying float power;
      void main(){
        ray=2.*uv-1.;
        vec4 center=modelViewMatrix*vec4(position,1.);
        center.xyz-=normalize(center.xyz)*min(.9,.1*abs(center.z));
        gl_Position=projectionMatrix*(center+vec4(ray*5.,0.,0.));
        power=smoothstep(.04,.76,dot(normalMatrix*normal,-normalize(center.xyz)))*
          smoothstep(2.,4.1,-center.z)*(1.-smoothstep(70.,210.,-center.z));
      }`,
    fragmentShader:`
      varying vec2 ray;
      varying float power;
      void main(){
        float r=dot(ray,ray);
        float k=.42*exp(-6.5*r)+.55*exp(-64.*r);
        gl_FragColor=vec4(1.,.786,.435,power*k);
      }`
  }))
  halo.geometry.computeBoundingSphere()
  halo.geometry.boundingSphere.radius+=5
  halo.renderOrder=2
  group.add(lamp,halo)
  return halo
}

export function finishTiming(scene,world,group,solid,focus){
  const panel=display(scene,focus)
  const parts=[]
  function box(x,y,z,w,h,d,color,tilt){
    const g=new T.BoxGeometry(w,h,d).translate(x,y,z)
    if(tilt)g.applyMatrix4(tilt)
    const tint=new T.Color(color),rgb=new Float32Array(3*g.attributes.position.count)
    for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i)
    g.setAttribute('color',new T.BufferAttribute(rgb,3))
    parts.push(g)
  }
  box(0,9.55,.36,8.89,2,.52,0x24354a)
  box(0,10.535,.36,9.06,.11,.75,0x788d9f)
  box(0,10.61,.36,9.01,.09,.73,0xe3f1ff)
  box(0,8.584,.36,8.98,.073,.59,0x92a6b7)
  const pool=lamplight(scene,world,solid)
  for(const side of [-1,1]){
    box(4.407*side,9.55,.36,.14,1.87,.61,0x637b91)
    box(4.409*side,9.55,.36,.15,.46,.632,0xff4d1e)
    pool(world.center(world.length)+side*6,world.length-4.8,17,18,.325)
  }
  const {digits,result,night}=panel.material.uniforms
  const halo=floodlights(group,box,night,focus)
  const housing=new T.Mesh(mergeGeometries(parts),solid)
  housing.castShadow=housing.receiveShadow=true
  group.add(housing,panel)
  return (p,opponent)=>{
    result.value=finishDigits(digits.value,p,opponent)
    halo.visible=!!night.value
  }
}
