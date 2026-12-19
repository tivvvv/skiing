import * as T from 'three'
import {random} from './world.js'
import {mountainWind} from './wind.js'
import {craft,landmarkMaterial,white,iron,steel,oak,WOOD,METAL,PAINT,SNOW,LAMP} from './landmarkcraft.js'
import {arch,crag,needles,falls} from './outcrops.js'
import {viaduct} from './viaduct.js'
import {observatory,shrine,village,turbines} from './rangebuildings.js'
import {valleyStation} from './valleystation.js'
import {harbour} from './frozenharbour.js'

const {sin,cos,PI,abs}=Math

function lake(site){
  const {world,g,ground,wall,post,rand}=site
  harbour(site)
  const shore=world.lake?.rx??130,y=ground(shore-14,0)
  const mooring=shore-23
  // A low timber jetty with white-tipped bollards and an overturned
  // dinghy. Let the stern and tapered bow share the same gunwale.
  for(let i=0;i<2;i++)g.box(shore-10,y+.48,i?1.74:-1.74,29,.27,.31,oak,WOOD)
  for(let i=0;i<51;i++){
    const x=shore-24.17+i*.562
    g.box(x,y+.67,0,.542,.21,4.44,i%4?0x967054:0x7e5839,WOOD)
    if(i%8===1){
      for(const k of [-1,1]){
        const z=k*1.99
        g.drum(x,y-2,z,.238,3.61,oak,WOOD,10)
        g.drum(x,y+1.55,z,.27,.18,steel,METAL,10)
        g.drum(x,y+1.72,z,.25,.16,white,SNOW,10,.208)
      }
    }
  }
  wall(shore-10,0,14.56,2.28,1.57)
  const hull=(i,j,side)=>{
    const t=i/10,f=Math.sin(PI*(.28+.72*t))**.72
    const [w,h]=[[1.26,0],[1.17,.39],[.7,.91],[.38,1.05],[0,1.13]][j]
    return [mooring+5.7-8.1*t,y+.048+h+.18*t*t,4.2+side*w*f]
  }
  for(const side of [-1,1]){
    for(let i=0;i<10;i++){
      for(let j=0;j<4;j++){
        const color=[oak,0x1e7280,0x328e98,white][j]
        g.face(hull(i,j,side),hull(i+1,j,side),hull(i+1,j+1,side),hull(i,j+1,side),color,j===3?SNOW:0)
      }
      g.tube(hull(i,1,side),hull(i+1,1,side),.056,white,0,6)
    }
  }
  for(let j=0;j<4;j++)g.face(hull(0,j,-1),hull(0,j,1),hull(0,j+1,1),j===3?null:hull(0,j+1,-1),0x905835,WOOD)
  wall(mooring+1.65,4.2,4.01,1.32,1.37)
  // Broken scree just above the waterline. Leave a gap for the jetty.
  for(const side of [-1,1])for(let j=0;j<7;j++){
    const a=-.51+j*.178+.04*(rand()-.5)
    if(side===1&&Math.abs(a)<.18)continue
    const x=side*(shore+3+9*rand())*cos(a),z=(world.lake?.rs??68)*sin(a)
    const r=2.1+3.6*rand(),height=r*(.59+1.24*rand())
    crag(site,x,z,r,height,side*r*.48,false,r,.19+.52*rand())
    post(x,z,r*.91,height)
    for(let k=0;k<2;k++){
      const dx=x-side*r*(.63+.35*rand()),dz=z+r*(k===1?1:-1)*(.22+.73*rand())
      const q=r*(.22+.39*rand()),h=q*(.62+rand())
      crag(site,dx,dz,q,h,-side*q*.14,false,q,.36)
      post(dx,dz,q*.94,h)
    }
  }
}

const build={arch,observatory,shrine,ice:needles,viaduct,wind:turbines,village,falls,lake,terminal:valleyStation}

function pennant(site){
  const {g,post,ground,clear,moving,place}=site
  const z=place.kind==='arch'?19:place.kind==='ice'?23:12
  const x=site.beside(clear(16,z,1)?16:-16,z,1),y=ground(x,z)
  g.drum(x,y-.64,z,.114,10.61,steel,METAL,9,.081)
  g.drum(x,y-.44,z,.36,2.68,0xf75426,PAINT,9)
  g.drum(x,y+1.64,z,.37,.27,white,PAINT,9)
  g.drum(x,y+2.23,z,.36,.21,iron,0,9,.221)
  g.drum(x,y+9.92,z,.182,.33,0xffd079,LAMP,8,.133)
  post(x,z,.34,10.23,'tower')
  const sheet=craft(),n=15
  function point(i,top){
    const u=i/n
    return [u,top?0:-1,0]
  }
  for(let i=0;i<n;i++)sheet.face(point(i,false),point(i+1,false),point(i+1,true),point(i,true),white,10)
  const geometry=sheet.geometry(),pos=geometry.attributes.position
  geometry.boundingSphere.radius=2
  const wind={}
  const flag=moving('Expedition pennant',geometry,(t,m)=>{
    mountainWind(t,m,place.x+x,place.s-z,wind)
    const clock=4.24*t+place.s*.13
    for(let i=0;i<pos.count;i++){
      const u=pos.getX(i),v=pos.getY(i)
      const ripple=sin(7.71*u-clock+v*.34)+.37*cos(13*u-1.3*clock+v*.14)
      pos.setZ(i,u*(.57*wind.z+ripple*(.41+wind.power*.53)))
    }
    pos.needsUpdate=true
    flag.rotation.z=-.13*(1-wind.power)
  })
  flag.scale.set(4.74,2.96,1)
  flag.position.set(x,y+9.81,z)
  flag.castShadow=false
}

function vapour(site,vents){
  if(!vents.length)return
  const n=9,buffer=new T.BufferGeometry()
  const pos=new T.Float32BufferAttribute(new Float32Array(vents.length*n*3),3)
  const layer=new T.Float32BufferAttribute(new Float32Array(vents.length*n),1)
  buffer.setAttribute('position',pos)
  buffer.setAttribute('age',layer)
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute float age;
      varying float phase;
      void main(){
        phase=age;
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=min(154.,(880.+4400.*age)/max(1.,-p.z));
      }`,
    fragmentShader:`
      varying float phase;
      void main(){
        float d=length(gl_PointCoord-.5);
        float a=(1.-smoothstep(.0,.5,d))*.16*smoothstep(0.,.14,phase)*(1.-phase);
        gl_FragColor=vec4(.78,.83,.91,a);
        #include <colorspace_fragment>
      }`
  })
  const puff=new T.Points(buffer,material)
  puff.frustumCulled=false
  site.group.add(puff)
  const wind={}
  site.animate.push((t,m,range)=>{
    puff.visible=range<285
    if(!puff.visible)return
    mountainWind(t,m,site.place.x,site.place.s,wind)
    for(let i=0;i<vents.length;i++)for(let j=0;j<n;j++){
      const [x,y,z]=vents[i],k=i*n+j,f=(t*.197+j/n+i*.362)%1
      pos.setXYZ(k,x+(wind.x*2.23+.35*sin(i+f*14))*f,y+.12+7*f,z+(wind.z*1.2+.54*cos(f*9+i))*f)
      layer.setX(k,f)
    }
    pos.needsUpdate=layer.needsUpdate=true
  })
}

// Keep obstacle and visual coordinates in the same local frame. Replaying
// an arbitrary instant only needs the world clock and the current weather.
export function landmarks(scene,world){
  const obstacles=[],sites=[],dark={value:0}
  if(!world.explore)return {obstacles,update(){}}
  const material=landmarkMaterial(dark)
  const places=world.lake?[...world.places,{id:'plaza',kind:'terminal',x:0,s:world.length}]:world.places
  for(const place of places){
    const {x,s,kind}=place,y=world.height(x,s),group=new T.Group(),g=craft()
    group.name=kind==='terminal'?'Valley station':'Landmark '+place.id
    group.position.set(x,y,-s)
    scene.add(group)
    const rand=random(Math.round(s*53+281)),animate=[]
    function ground(dx,z){return world.height(x+dx,s-z)-y}
    // Approach a bend at an oblique angle. Test the entire frontage,
    // including both corners, before setting a building or cliff down.
    function clear(dx,z,r,d=r){
      if(abs(dx)<r+12)return false
      const steps=Math.ceil(d*2)
      for(let j=0;j<=steps;j++){
        const depth=s-z+d*(2*j/steps-1)
        if(abs(world.trail(x+dx,depth))<r+12.3)return false
      }
      return true
    }
    function beside(dx,z,r,d=r){
      const side=Math.sign(dx)
      for(let i=0;i<80;i++)if(clear(dx+i*side,z,r,d))return dx+i*side
      return dx
    }
    const solid={arch:'rock',lake:'rock',viaduct:'bridge',ice:'ice',falls:'ice',wind:'tower',
      observatory:'tower',village:'tower',shrine:'lodge'}[kind]
    function post(dx,z,r,height,type=solid){
      obstacles.push({kind:type,x:x+dx,s:s-z,y:y+ground(dx,z),r,height})
    }
    function wall(dx,z,w,d,height,roofWidth=w,roofDepth=d){
      if(s-z-roofDepth>world.length)return
      const type=kind==='lake'||kind==='village'?'lodge':solid
      obstacles.push({kind:type,x:x+dx,s:s-z,y:y+ground(dx,z),halfWidth:w,halfDepth:d,roofWidth,roofDepth,height})
    }
    function moving(name,geometry,advance){
      const mesh=new T.Mesh(geometry,material)
      mesh.name=name
      mesh.castShadow=mesh.receiveShadow=true
      group.add(mesh)
      if(advance)animate.push(advance)
      return mesh
    }
    const site={world,place,g,group,animate,ground,clear,beside,post,wall,moving,rand,smoke:vents=>vapour(site,vents)}
    build[kind](site)
    if(kind!=='terminal')pennant(site)
    moving(kind,g.geometry())
    sites.push({group,animate,x,s,range:kind==='viaduct'?1020:kind==='lake'?878:794})
  }
  function update(p,t,weather){
    dark.value=weather===3?1:0
    for(const site of sites){
      const distance=Math.hypot(p.x-site.x,p.s-site.s)
      site.group.visible=distance<site.range
      if(!site.group.visible)continue
      for(const step of site.animate)step(t,weather,distance)
    }
  }
  update({x:0,s:0},0,0)
  return {obstacles,update}
}
