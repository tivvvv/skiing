import * as T from 'three'
import {random,smooth} from './world.js'
import {visibilityGLSL} from './sightline.js'
import {nightLight} from './lamplight.js'

const {sin,cos,PI}=Math
const snow=0xf9fbff,metal=0x778ca0,rail=0x334660,navy=0x132640,orange=0xff501c
const coats=[0xff4226,0x1367fc,0xffba17,0x09c7be,0xe7284d,0xf8f9e6,0x374376,0xade528,0x438cbb]
const coat=-1
const span=3.96,rows=3,aisle=1.14

// The bleachers step down the slope in short level bays. Each bay is
// anchored above its highest corner, including the corner at the aisle.
export function standLayout(w){
  const bays=[]
  for(const side of [-1,1]){
    const yaw=-side*.72
    for(let k=-1;k<=1;k++){
      const dx=side*k*span
      const x=w.center(w.length)+side*17.5+dx*cos(yaw),s=w.length+11+dx*sin(yaw)
      const point=(u,v)=>({x:x+u*cos(yaw)+v*sin(yaw),s:s+u*sin(yaw)-v*cos(yaw)})
      const ground=(u,v)=>{
        const {x,s}=point(u,v)
        return w.height(x,s)
      }
      const lip=(rows-.5)*aisle
      const y=.44+Math.max(ground(-span/2,lip),ground(span/2,lip),ground(0,lip))
      bays.push({x,y,s,side,k,yaw,point})
    }
  }
  return bays
}

// Bake the stationary frame once. Reuse the same builder for the four
// animated parts, each drawn in a single instanced batch.
function model(){
  const xyz=[],norm=[],rgb=[],indices=[],color=new T.Color()
  const box=new T.BoxGeometry()
  const point=new T.Vector3(),rot=new T.Euler()
  function add(g,tint,x,y,z,w=1,h=1,d=1,roll=0){
    const a=g.attributes,n=xyz.length/3
    if(tint===coat)color.setRGB(-1,0,0)
    else color.setHex(tint)
    rot.set(0,0,roll)
    for(let i=0;i<a.position.count;i++){
      point.fromBufferAttribute(a.position,i)
      point.set(point.x*w,point.y*h,point.z*d).applyEuler(rot)
      xyz.push(point.x+x,point.y+y,point.z+z)
      point.fromBufferAttribute(a.normal,i)
      point.set(point.x/w,point.y/h,point.z/d).normalize().applyEuler(rot)
      norm.push(point.x,point.y,point.z)
      rgb.push(color.r,color.g,color.b)
    }
    for(const i of g.index.array)indices.push(n+i)
  }
  function shell(tint,x,z,profile,depth=1){
    const points=profile.map(([r,y])=>new T.Vector2(r,y))
    add(new T.LatheGeometry(points,8),tint,x,0,z,1,1,depth)
  }
  function build(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(norm,3))
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3))
    g.setIndex(indices)
    return g
  }
  return {box:(...args)=>add(box,...args),shell,build}
}

function terrace(bay){
  const {box,build}=model()
  const width=span-.015
  for(let j=0;j<rows;j++){
    const y=j*.64,z=(rows-1-j)*aisle
    box(rail,0,y-.35,z,width,.56,aisle)
    box(metal,0,y-.116,z,width,.14,aisle)
    box(snow,0,y-.038,z,width,.076,aisle)
    for(const side of [-1,1]){
      const x=side*(width/2-.083)
      box(rail,x,y-1.91,z,.14,3.8,.14)
      box(metal,x,y+.46,z,.065,1.29,.065)
      box(metal,x,y+1.08,z,.086,.087,aisle+.06)
      if(j)box(metal,x,y+.42,z+aisle/2,.068,1.39,.068)
    }
  }
  for(const side of [-1,1]){
    const y=side>0?0:.64*(rows-1),z=side>0?(rows-.5)*aisle:-aisle/2
    for(const x of [-1.92,0,1.92]){
      box(rail,x,y-1.76,z,.09,5.69,.09)
      box(metal,x,y+.41,z,.11,1.38,.105)
    }
    box(rail,0,y+1.02,z,width,.095,.121)
    box(snow,0,y+1.08,z,width,.041,.124)
    if(side<0){
      box(rail,0,y+.52,z,width,.07,.064)
      for(const a of [-1,1])box(metal,0,y-2.46,z+a*.046,.082,5.61,.08,a*.73)
      continue
    }
    // Soft skirts hide the undersides. A white mountain is repeated
    // across both tiers of colour, like the course pennants up the hill.
    box(navy,0,.33,z+.065,width,1.27,.045)
    const tint=bay.k===0?orange:0x1263bf
    box(tint,0,.49,z+.089,width,.91,.022)
    for(let i=-1;i<=1;i++)for(const sign of [-1,1]){
      box(snow,i*1.09+sign*.172,.48,z+.108,.15,.66,.017,sign*.61)
    }
  }
  return build()
}

function winterKit(){
  const body=model(),upper=model(),lower=model(),flag=model()
  for(const sign of [-1,1]){
    const x=.118*sign
    body.shell(navy,x,0,[[.088,.08],[.097,.36],[.091,.42],[.117,.77],[.089,.88]],1.12)
    body.box(rail,x,.093,.056,.184,.186,.314)
  }
  body.shell(coat,0,0,[[0,.69],[.239,.69],[.247,.79],[.232,.84],[.247,.91],[.231,.98],
    [.257,1.09],[.242,1.13],[.26,1.264],[.224,1.38],[0,1.44]],.79)
  body.box(rail,0,1.049,.196,.023,.66,.013)
  body.shell(snow,0,0,[[.252,1.18],[.266,1.235]],.801)
  body.shell(rail,0,.018,[[.15,1.32],[.202,1.415],[.175,1.47],[0,1.49]],.94)
  body.shell(0xd49873,0,.037,[[.086,1.425],[.133,1.512],[.133,1.635]],1.06)
  body.box(navy,0,1.555,.154,.247,.111,.071)
  body.box(0x4787ab,0,1.572,.192,.215,.058,.014)
  body.shell(coat,0,.013,[[.154,1.598],[.153,1.683],[.116,1.747],[0,1.789]],1.07)
  body.shell(snow,0,.013,[[.159,1.601],[.163,1.642]],1.07)
  body.shell(snow,0,.013,[[.021,1.75],[.057,1.795],[.042,1.836],[0,1.855]])
  upper.shell(coat,0,0,[[0,-.083],[.085,-.048],[.109,.06],[.095,.187],[.1,.23],[.081,.348],[0,.39]])
  lower.shell(coat,0,0,[[0,-.078],[.083,-.046],[.095,.046],[.082,.205],[.064,.256],[0,.263]])
  lower.shell(snow,0,0,[[.092,.175],[.082,.222]])
  lower.shell(navy,0,0,[[.068,.237],[.081,.32],[.064,.385],[0,.411]])
  flag.box(snow,0,.32,0,.028,.93,.028)
  flag.box(coat,.259,.583,0,.52,.38,.016)
  flag.box(snow,.26,.582,0,.5,.073,.019)
  return [body,upper,lower,flag].map(m=>m.build())
}

// A front camera with a long lens can sit inside the grandstand if
// the skier finishes very wide. Cut only the obstructing bank out of
// the colour pass. Both banks still cast their original shadows.
function sightline(scene,w,group,bays,focus){
  const hidden={value:10000},ray=new T.Ray(),point=new T.Vector3()
  const volume=new T.Box3(new T.Vector3(-2.15,-4.6,-.85),new T.Vector3(2.15,4.7,3.17))
  const frames=bays.map(bay=>new T.Matrix4().makeRotationY(bay.yaw)
    .setPosition(bay.x,bay.y,-bay.s).invert())
  const before=scene.onBeforeRender
  scene.onBeforeRender=function(renderer,scene,camera,output){
    before.call(this,renderer,scene,camera,output)
    hidden.value=10000
    const eye=camera.position
    if(!group.visible||eye.z>-w.length-3.5)return
    const length=point.copy(focus.value).distanceTo(eye)
    for(let i=0;i<frames.length;i++){
      ray.origin.copy(eye)
      ray.direction.copy(focus.value).sub(eye).normalize()
      ray.applyMatrix4(frames[i])
      if(volume.containsPoint(ray.origin)||
        (ray.intersectBox(volume,point)&&point.distanceTo(ray.origin)<length)){
        hidden.value=w.center(w.length)+bays[i].side*17.5
        break
      }
    }
  }
  return hidden
}

function material(scene,focus,hidden,people){
  // Only the fill of the shell takes the instance colour. The light
  // stripe, hat, glasses and gloves keep their own fabric and finish.
  const mat=new T.MeshLambertMaterial({vertexColors:true})
  mat.customProgramCacheKey=()=>people?'fans':'terrace'
  mat.transparent=true
  mat.onBeforeCompile=shader=>{
    shader.uniforms.racer=focus
    shader.uniforms.hiddenBank=hidden
    shader.fragmentShader='uniform vec4 racer;uniform float hiddenBank;\n'+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        float worldX=cameraPosition.x-dot(viewMatrix[0].xyz,vViewPosition);
        if(abs(worldX-hiddenBank)<8.)discard;
        ${visibilityGLSL}
        if(visibility<.05)discard;
        diffuseColor.a*=visibility;`)
    if(!people)return
    shader.uniforms.night=nightLight(scene)
    shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`
      vColor = color.r<0.?instanceColor:color;
    `)
    shader.fragmentShader='uniform float night;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        totalEmissiveRadiance+=diffuseColor.rgb*(.09+night*(.32+.25*smoothstep(.75,.99,diffuseColor.g)));
      `)
  }
  return mat
}

export function stands(scene,w,focus){
  const rng=random(w.seed+742),group=new T.Group(),fans=[]
  const bays=standLayout(w),hidden=sightline(scene,w,group,bays,focus)
  const metalwork=material(scene,focus,hidden,false)
  group.name='Grandstands'
  group.visible=false
  scene.add(group)
  let flags=0
  for(const bay of bays){
    const deck=new T.Mesh(terrace(bay),metalwork)
    deck.rotation.y=bay.yaw
    deck.position.set(bay.x,bay.y,-bay.s)
    deck.castShadow=deck.receiveShadow=true
    group.add(deck)
    for(let row=0;row<rows;row++)for(let i=0;i<4;i++){
      if(row===1&&rng()<.24)continue
      const slot=(i-1.5)*.964+(row%2?.045:-.045)
      const pos=bay.point(slot,(rows-row-1)*aisle+(rng()-.5)*.13)
      const carries=row===rows-1&&i===(bay.side<0?1:2)
      fans.push({...pos,y:bay.y+row*.64,yaw:bay.yaw+(rng()-.5)*.18,
        tint:coats[Math.floor(rng()*coats.length)],size:.868+.199*rng(),
        phase:2*PI*rng(),rate:5+rng()*4,reach:.68+.32*rng(),
        side:rng()<.5?-1:1,both:rng()<.41,flag:carries?flags++:-1})
    }
  }
  const mat=material(scene,focus,hidden,true),n=fans.length,color=new T.Color()
  const people=winterKit().map((geo,k)=>{
    const parts=new T.InstancedMesh(geo,mat,[n,2*n,2*n,flags][k])
    parts.instanceMatrix.setUsage(T.DynamicDrawUsage)
    parts.castShadow=parts.receiveShadow=true
    group.add(parts)
    return parts
  })
  const [body,upper,lower,flag]=people
  for(const [i,fan] of fans.entries()){
    color.setHex(fan.tint)
    body.setColorAt(i,color)
    for(const arm of [2*i,2*i+1]){
      upper.setColorAt(arm,color)
      lower.setColorAt(arm,color)
    }
    if(fan.flag>=0)flag.setColorAt(fan.flag,color.setHex(fan.flag%2?orange:0x0878ff))
  }
  const m=new T.Matrix4(),joint=new T.Matrix4(),angle=new T.Matrix4()
  const size=new T.Vector3()
  // Drive each wave from the race clock and the closest arrival. No
  // spring state to unwind on a seek, a still or a change of lens.
  return (p,t,other)=>{
    const ahead=w.length-p.s
    group.visible=ahead<315
    if(!group.visible)return
    const distance=Math.min(ahead,Math.abs(w.length-(other?.s??0)))
    for(let i=0;i<n;i++){
      const f=fans[i],q=t*f.rate+f.phase
      const cheer=smooth((86-distance+12*cos(f.phase))/61)
      const lift=.5+.5*sin(q)
      const bounce=.013*sin(q*.54)+cheer*.052*(lift-.5)
      m.makeRotationY(f.yaw+.048*sin(q*.31))
        .scale(size.set(f.size,f.size+bounce,f.size)).setPosition(f.x,f.y,-f.s)
      body.setMatrixAt(i,m)
      for(let j=0;j<2;j++){
        const side=2*j-1,wave=side===f.side||f.both
        const weight=wave?cheer*f.reach:0
        const a=q+side*.82
        // Elbows travel forward before the hands rise. Sweeping the
        // arms sideways would strike the people on the next seats.
        const carrying=side===f.side&&f.flag>=0
        const up=carrying?.91+.08*sin(a):weight*(.82+.18*sin(a))
        const raise=2.93-2.55*up
        const reach=2.07-1.93*up
        const swing=side*(.17+.09*up)
        const wag=side*(-.12+.168*up*cos(a))
        joint.makeTranslation(side*.232,1.284,0)
        joint.multiply(angle.makeRotationX(raise))
        joint.multiply(angle.makeRotationZ(-swing))
        joint.premultiply(m)
        upper.setMatrixAt(2*i+j,joint)
        joint.multiply(angle.makeTranslation(0,.308,0))
        joint.multiply(angle.makeRotationZ(swing))
        joint.multiply(angle.makeRotationX(reach-raise))
        joint.multiply(angle.makeRotationZ(-wag))
        lower.setMatrixAt(2*i+j,joint)
        if(carrying){
          joint.multiply(angle.makeTranslation(0,.333,0))
          joint.multiply(angle.makeRotationZ(wag+.27*cos(a)))
          joint.multiply(angle.makeRotationX(-reach))
          joint.multiply(angle.makeRotationY(.35*sin(1.7*a)))
          flag.setMatrixAt(f.flag,joint)
        }
      }
    }
    for(const batch of people)batch.instanceMatrix.needsUpdate=true
  }
}
