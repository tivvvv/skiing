import * as T from 'three'
import {clamp,smooth} from './world.js'
import {animal} from './fauna.js'
import {eagles} from './eagle.js'
import {craft,white,brass,iron} from './landmarkcraft.js'

const {sin,cos,abs,hypot,atan2}=Math
const jade=0x018c75,deep=0x084e4d

// A fabric pennant at the start and two smaller wands farther along the
// traverse. Like the piste edge wands, these bend when brushed by a ski.
function pennants(world,site,material){
  const g=craft()
  for(const [index,s] of [site.entry+19,site.entry+77,site.s-8,site.s+68].entries()){
    const k=site.side,x=world.track(site,s)+k*(index===0?7:12)
    const h=world.height(x,s),z=-s
    const y=h+(index?1.74:2.94)
    g.box(x,y-1.99,z,.087,4.08,.087,iron)
    g.box(x,y-.91,z,.112,1.38,.112,jade)
    for(const dy of [-1.35,-1.18])g.box(x,y+dy,z,.114,.072,.114,white)
    g.drum(x,y,z,.107,.115,brass,8)
    if(index){
      g.box(x,y-.31,z,.147,.64,.147,jade)
      g.box(x,y-.08,z,.15,.084,.15,white)
      continue
    }
    g.box(x,y-.52,z,1.06,1.06,.064,deep)
    g.box(x,y-.52,z+.044,.93,.94,.06,jade)
    g.box(x,y+.031,z,1.09,.064,.117,white)
    const toe=(dx,dy,r)=>g.tube([x+dx,y-.57+dy,z+.075],[x+dx,y-.57+dy,z+.091],r,white,0,12,r,true)
    toe(0,-.062,.162);toe(-.107,-.139,.108);toe(.107,-.139,.108)
    for(const side of [-1,1]){toe(side*.112,.242,.085);toe(side*.275,.104,.079)}
    for(const side of [-1,1]){
      const p=[x+.55*k,y-.51+side*.32,z],q=[x+1.04*k,y-.51,z]
      g.tube(p,q,.064,brass,0,7,.064,true)
    }
  }
  const mesh=new T.Mesh(g.geometry(),material)
  mesh.castShadow=mesh.receiveShadow=true
  return mesh
}

// Trace the local slope with a separate quad for each step. Relief on
// the shaded side of the hoof and a fine white lip catch low sunlight.
function footprints(world,site,material){
  const coords=[],uv=[],indices=[]
  for(let i=0,s=site.entry;s<site.s;s+=.81+.12*sin(i*2.65),i++){
    const x=world.track(site,s)+.48*sin(.196*s)+.23*sin(.56*s)
    const a=atan2(world.track(site,s+1)-world.track(site,s-1),2)+.08*sin(i)
    const left=i%2?1:-1,start=coords.length/3
    for(const j of [-1,1])for(const k of [-1,1]){
      const d=.174*k+.193*left,u=.217*j
      const px=x+d*cos(a)+u*sin(a),ps=s+u*cos(a)-d*sin(a)
      coords.push(px,world.height(px,ps)+.011,-ps)
      uv.push(k,j)
    }
    indices.push(start,start+1,start+2,start+2,start+1,start+3)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(indices)
  const mesh=new T.Mesh(g,material)
  mesh.renderOrder=2
  return mesh
}

function printMaterial(fox){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,
    uniforms:{night:{value:0}},defines:fox?{PAW:1}:{},
    vertexShader:`
      varying vec2 point;
      varying float visibility;
      void main(){
        point=uv;
        vec4 eye=modelViewMatrix*vec4(position,1.);
        visibility=1.-smoothstep(31.,54.,length(eye.xyz));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader:`
      varying vec2 point;
      varying float visibility;
      uniform float night;
      void main(){
        vec2 p=vec2(abs(point.x),point.y);
        #ifdef PAW
          float r=min(length((p-vec2(.18,-.19))*vec2(1.95,2.76)),
            min(length(p-vec2(.216,.402))*4.8,length(p-vec2(.572,.21))*5.));
        #else
          float r=length((p-vec2(.321-.064*p.y,0.))*vec2(3.55,1.48));
        #endif
        float lip=smoothstep(.64,1.11,r)*smoothstep(-.57,.38,p.y);
        float coverage=(1.-smoothstep(.79,1.23,r))*visibility;
        vec3 pigment=mix(vec3(.042,.105,.20),vec3(1.),lip);
        gl_FragColor=vec4(mix(pigment,pigment*vec3(.068,.128,.22),night),coverage*.72);
        #include <colorspace_fragment>
      }`
  })
}

// A pose is a pure function of the recorded encounter and current clock.
// The family breaks into a run one by one, then beds down on the far
// side of the glade. Sideways separation keeps the ski line open.
export function herdPose(world,site,i,p){
  const small=site.kind==='fox'
  const side=site.side*(i===1?-1:1)
  const dt=p.encounter?.id===site.id?(p.herdTime??p.time)-p.encounter.at:-1
  const alert=smooth(dt/.24)*(1-smooth((dt-5.2)/3))
  const start=.66+.164*i
  const duration=small?3.98:4.35
  const u=clamp((dt-start)/duration)
  const distance=small?18:25
  const along=distance*smooth(u),speed=distance*6*u*(1-u)/duration
  const lead=(i===2?12:i===1?6:1)+(small?3:0)
  const drift=5.4+1.63*i
  const a=atan2(world.track(site,site.s+6)-world.track(site,site.s-6),12)
  const angle=a+side*(.476+.114*i)
  const startX=site.x+lead*sin(a)+side*drift*cos(a)
  const startS=site.s+lead*cos(a)-side*drift*sin(a)
  const x=startX+along*sin(angle)
  const s=startS+along*cos(angle)
  const yaw=angle+side*(1.38-.14*i)*(1-smooth((dt-start+.34)/.81))
  const dx=sin(yaw),ds=cos(yaw),h=world.height
  const y=h(x,s)
  const pitch=Math.atan((h(x+dx*.59,s+ds*.59)-h(x-dx*.59,s-ds*.59))/1.18)
  const roll=Math.atan((h(x+ds*.23,s-dx*.23)-h(x-ds*.23,s+dx*.23))/.46)
  return {x,y,s,yaw,pitch,roll,alert,speed}
}

export function wildlife(scene,world){
  const sky=eagles(scene,world)
  const coat=new T.MeshStandardMaterial({vertexColors:true,roughness:.77})
  const paw=printMaterial(true),hoof=printMaterial(false)
  const glades=world.habitats.map(site=>{
    const signs=pennants(world,site,coat),prints=footprints(world,site,site.kind==='fox'?paw:hoof)
    const group=new T.Group()
    group.name='Glade '+site.id
    const family=site.kind==='stag'?['stag','doe','doe']:site.kind==='fox'?['fox','fox']:['ibex','ibex','ibex']
    const herd=family.map((kind,i)=>{
      const model=animal(kind,i)
      group.add(model.root)
      return model
    })
    group.add(prints,signs)
    scene.add(group)
    return {group,site,herd,prints}
  })
  function update(p,t,weather,session){
    sky.update(p,t,weather)
    paw.uniforms.night.value=hoof.uniforms.night.value=weather===3?1:0
    for(const {group,site,herd,prints} of glades){
      group.visible=!session&&p.s>=site.entry-207&&p.s<=site.exit+130&&abs(p.x-site.x)<395
      if(!group.visible)continue
      prints.visible=p.s>site.entry-64&&p.s<site.s+64
      const nearby=hypot(p.x-site.x,p.s-site.s)<185
      for(const [i,model] of herd.entries()){
        const {root}=model
        root.visible=nearby
        if(!nearby)continue
        const q=herdPose(world,site,i,p)
        root.position.set(q.x,q.y-(site.kind==='fox'?.018:.037),-q.s)
        root.rotation.set(q.pitch,-q.yaw,q.roll,'YXZ')
        const size=(site.kind==='fox'?1.23:1.056)*(i===2?.79:1)
        root.scale.setScalar(size)
        model.pose(t,q.speed,q.alert)
      }
    }
  }
  return {update}
}
