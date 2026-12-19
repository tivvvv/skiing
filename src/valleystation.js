import * as T from 'three'
import {craft,white,steel,iron,oak,brass,WOOD,MASONRY,SNOW,METAL,GLASS,LAMP,PAINT} from './landmarkcraft.js'
import {chalet} from './rangebuildings.js'

const {sin,cos,PI}=Math
const amber=0xffad36,bulb=0xffda85,ruby=0xc2291a,slate=0x314059,limestone=0xdbbda0
const turn=2*PI

function cabin(){
  const g=craft()
  g.box(0,-1.97,0,3.38,1.02,2.56,ruby,PAINT)
  g.box(0,-1.49,0,3.48,.17,2.64,brass,METAL)
  g.box(0,-.82,0,3.22,1.25,2.47,0x3a5c6d,GLASS)
  for(const side of [-1,1]){
    for(const x of [-1.57,0,1.57])g.box(x,-.81,side*1.233,.145,1.29,.139,iron)
    g.box(0,-1.84,side*1.293,3.39,.09,.075,bulb,LAMP)
    g.box(0,.03,side*1.36,.81,.75,.18,iron)
  }
  g.box(0,-.19,0,3.4,.18,2.66,ruby)
  g.box(0,-.076,0,3.32,.16,2.53,white,SNOW)
  g.tube([0,0,-2.12],[0,0,2.12],.185,steel,METAL,8)
  return g.geometry()
}

// One rotating steel frame. Each suspended car follows its axle but
// remains upright, even when the clock is scrubbed backwards.
function wheel(site){
  const {g,ground,moving,group}=site
  const x=39,z=-78,r=30,y=ground(x,z)+35.3,n=20
  const rim=craft()
  const point=(i,R,Z)=>[R*cos(turn*i/n),R*sin(turn*i/n),Z]
  for(let i=0;i<n;i++){
    for(const k of [-1,1]){
      const h=k*2.04
      rim.tube(point(i,2.4,h*.65),point(i,r-2.37,h),.183,steel,METAL,6)
      rim.tube(point(i,4.1,h*.67),point(i+1,r-2.37,h),.062,iron,0,5)
      rim.tube(point(i,5,h+k*.28),point(i,r-2.4,h+k*.28),.13,amber,LAMP,5)
      for(let j=0;j<4;j++){
        const a=i+j*.25,b=a+.25
        rim.tube(point(a,r,h),point(b,r,h),.306,slate,METAL,6)
        rim.tube(point(a,r,h+k*.29),point(b,r,h+k*.29),.179,bulb,LAMP,6)
        rim.tube(point(a,r-2.37,h),point(b,r-2.37,h),.185,white,METAL,6)
        const d=j%2?0:2.37
        rim.tube(point(a,r-d,h),point(b,r+d-2.37,h),.104,brass,METAL,5)
      }
      rim.tube(point(i,4,h),point(i+1,4,h),.41,iron,METAL)
    }
    rim.tube(point(i,r,-2.04),point(i,r,2.04),.15,iron,0,6)
  }
  const frame=moving('Valley wheel',rim.geometry())
  frame.position.set(x,y,z)
  site.light(x,y,z+4.9,8)
  for(let i=0;i<n;i++){
    const [dx,dy,dz]=point(i,r,2.62)
    site.light(dx,dy,dz,4.6,true)
  }
  const pods=new T.InstancedMesh(cabin(),frame.material,n)
  pods.name='Observation cars'
  pods.instanceMatrix.setUsage(T.DynamicDrawUsage)
  pods.castShadow=pods.receiveShadow=true
  pods.boundingSphere=new T.Sphere(new T.Vector3(),r+4)
  pods.position.copy(frame.position)
  group.add(pods)
  const matrix=new T.Matrix4()
  site.animate.push(t=>{
    const a=t*.091
    frame.rotation.z=a
    for(let i=0;i<n;i++){
      const u=a+turn*i/n
      pods.setMatrixAt(i,matrix.makeTranslation(r*cos(u),r*sin(u),0))
    }
    pods.instanceMatrix.needsUpdate=true
  })
  for(const side of [-1,1])for(const k of [-1,1]){
    const X=x+side*16.3,Z=z+k*8.3,H=ground(X,Z)
    g.box(X,H+.65,Z,4.3,3.3,4.1,limestone,MASONRY)
    g.box(X,H+2.33,Z,4.42,.27,4.23,white,SNOW)
    g.tube([X,H+2.04,Z],[x,y,z+k*3.72],1.18,white,METAL,12,.61)
    g.tube([X,H+2.04,Z+k*1.13],[x,y,z+k*4.31],.136,amber,LAMP,6)
  }
  g.tube([x,y,z-4.33],[x,y,z+4.33],2.73,slate,METAL,24,2.73,true)
  g.tube([x,y,z+4.25],[x,y,z+4.68],2.47,brass,METAL,24,2.46,true)
  for(let i=0;i<8;i++){
    const dx=cos(turn*i/8),dy=sin(turn*i/8)
    g.tube([x,y,z+4.7],[x+3.25*dx,y+3.25*dy,z+4.7],.44,bulb,LAMP,7,.07)
  }
  g.box(x,y-35.5,z,26,2.75,10.5,slate,MASONRY)
  g.box(x,y-34.03,z,26.5,.32,11.2,white,SNOW)
  g.box(x,y-34.48,z+5.28,25,.26,.27,amber,LAMP)
}

function tower({g,ground},x,z,size){
  const y=ground(x,z),i=size
  const block=(h,w,d,depth,c,k)=>g.box(x,y+i*h,z,i*w,i*d,i*depth,c,k)
  block(7.6,9,19,9,limestone,MASONRY)
  block(16.2,10,.8,10,oak,WOOD)
  block(20.1,9.37,7.1,9.37,0x80442d,WOOD)
  block(23.66,11.24,.72,11.24,iron)
  block(24.02,11.57,.24,11.57,bulb,LAMP)
  block(24.43,11.8,.63,11.8,white,SNOW)
  for(let side=0;side<4;side++){
    const a=PI*.5*side
    const at=(u,v,h)=>[x+i*(u*cos(a)+h*sin(a)),y+i*v,z+i*(h*cos(a)-u*sin(a))]
    g.tube(at(0,20,4.63),at(0,20,4.98),3.22,brass,METAL,24,3.22,true)
    g.tube(at(0,20,4.96),at(0,20,5.02),2.84,bulb,LAMP,24,2.84,true)
    for(let k=0;k<12;k++){
      const u=sin(turn*k/12),v=cos(turn*k/12)
      g.tube(at(2.19*u,20+2.19*v,5.03),at(2.62*u,20+2.62*v,5.03),.109,iron,0,5)
    }
    g.tube(at(0,20,5.06),at(1.83,21.12,5.06),.142,slate)
    g.tube(at(0,20,5.07),at(-1.34,20.87,5.07),.161,slate)
    for(let k=-1;k<=1;k++)for(const h of [6,12.4]){
      g.tube(at(2.4*k,h-1.46,4.51),at(2.4*k,h+1.46,4.51),.47,0x8e6142,LAMP,8,.47,true)
    }
  }
  g.drum(x,y+i*24.7,z,7.82*i,3.41*i,0x3a554f,METAL,8,3.78*i)
  g.drum(x,y+i*24.96,z,7.79*i,3.68*i,white,SNOW,8,3.57*i)
  g.drum(x,y+i*28.25,z,3.76*i,10.4*i,0x935637,METAL,8,.26)
  for(let k=0;k<8;k++){
    const a=turn*k/8
    g.tube([x+i*3.81*cos(a),y+i*28.28,z+i*3.81*sin(a)],[x,y+i*39.41,z],.14,brass,METAL,5)
  }
  g.drum(x,y+i*38.51,z,.71*i,.89*i,bulb,LAMP,9,.21)
  g.drum(x,y+i*39,z,.124,2.3,brass,METAL,6,.07)
}

function festival({g,ground,light},x,z){
  const height=ground(x,z)+9.1
  for(const side of [-1,1]){
    const X=x+side*16,Y=ground(X,z)
    g.drum(X,Y-1,z,.93,2.6,limestone,MASONRY,8)
    g.drum(X,Y+1.5,z,.38,height-Y-1.48,oak,WOOD,8,.27)
    g.drum(X,height-.44,z,.63,.45,brass,METAL,8)
    g.drum(X,height,z,.69,1.39,bulb,LAMP,8,.94)
    light(X,height+.7,z,7.4)
    g.drum(X,height+1.38,z,1.23,1.05,slate,0,8,.18)
    g.drum(X,height+1.62,z,1.08,.94,white,SNOW,8,.14)
    for(let j=0;j<3;j++){
      const dx=side*(1.48+j*.8)
      g.box(X+dx,height-1.68,z,.59,3.24-.52*j,.086,j===1?bulb:0xf1582e,j===1?LAMP:PAINT)
      g.box(X+dx,height-.04,z,1.6,.18,.17,brass,METAL)
    }
  }
  const at=u=>[x+16*u,height-2.73*(1-u*u),z]
  for(let i=-14;i<14;i++){
    g.tube(at(i/14),at((i+1)/14),.039,iron,0,5)
    const [X,Y]=at((i+.5)/14)
    g.drum(X,Y-.3,z,.136,.29,i%3?bulb:0xff7242,LAMP,6,.087)
    light(X,Y-.18,z,1.88)
  }
}

// One batch of depth-tested glows. Moving lamps use the exact axle
// positions from the wheel so they follow a paused shot or a rewind.
function lamplight(site){
  const xyz=[],source=[]
  site.light=(x,y,z,size,move=false)=>{
    xyz.push(x,y,z)
    source.push(size,Number(move))
  }
  return ()=>{
    const geometry=new T.BufferGeometry(),bufferSize=new T.Vector2()
    geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    geometry.setAttribute('source',new T.Float32BufferAttribute(source,2))
    const wheel=site.group.getObjectByName('Valley wheel')
    const uniforms={power:{value:0},angle:{value:0},pixels:{value:0},hub:{value:wheel.position}}
    const material=new T.ShaderMaterial({
      uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`
        uniform float pixels,angle;
        uniform vec3 hub;
        attribute vec2 source;
        varying float fade;
        void main(){
          vec3 q=position;
          if(source.y>.5){
            float a=cos(angle),b=sin(angle);
            q.xy=mat2(a,b,-b,a)*q.xy;
            q+=hub;
          }
          vec4 p=modelViewMatrix*vec4(q,1.);
          p.z+=.13*source.x;
          gl_Position=projectionMatrix*p;
          fade=1.-smoothstep(190.,506.,-p.z);
          gl_PointSize=min(183.,source.x*pixels/max(1.,-p.z));
        }`,
      fragmentShader:`
        uniform float power;
        varying float fade;
        void main(){
          float x=max(0.,1.-2.*length(gl_PointCoord-.5));
          gl_FragColor=vec4(1.,.56,.16,power*fade*x*x*x);
        }`
    })
    const lights=new T.Points(geometry,material)
    lights.frustumCulled=false
    lights.onBeforeRender=(renderer,scene,camera)=>{
      uniforms.pixels.value=renderer.getDrawingBufferSize(bufferSize).y*.5*camera.projectionMatrix.elements[5]
    }
    site.group.add(lights)
    site.animate.push((t,m,distance)=>{
      lights.visible=distance<540&&(m===1||m===3)
      uniforms.angle.value=wheel.rotation.z
      uniforms.power.value=m===3?.95:.58
    })
  }
}

export function valleyStation(site){
  const finishLights=lamplight(site)
  wheel(site)
  tower(site,-30,-48,1.02)
  tower(site,-176,-72,.79)
  tower(site,177,-67,.82)
  const chimneys=[]
  const houses=[
    [-31,22,6],[-54,36,7.5],[-77,51,5.6],[-24,83,7.4],[-52,108,6.4],
    [30,26,6],[58,40,6.9],[85,65,6],[109,89,7.1],[83,116,6.2]
  ]
  for(const side of [-1,1])for(const [dx,d,w] of [[27,27,6],[-29,36,6.7],[51,52,7.4],
    [-52,55,6.5],[-75,72,7.1],[31,76,5.1],[-69,98,6],[-27,118,6.3]]){
    houses.push([side*(207+dx),d+(side>0?6:0),w])
  }
  for(const [i,[x,d,w]] of houses.entries()){
    const z=-d
    const vent=chalet(site,x,z,w,i%4)
    if(i%2)chimneys.push(vent)
    const y=site.ground(x,z)+4.84+i%4*.49
    for(const k of [-1,1]){
      gable(site.g,x,y,z+w*.82+1.84,w,k,.53+.042*(i%4))
    }
  }
  for(const x of [-207,0,207])festival(site,x,-18)
  for(const [i,[x,d,w]] of [[-257,107,18],[-113,113,17],[-82,99,12],
    [-33,131,19],[39,132,18],[123,126,15],[156,138,14],[260,104,17]].entries()){
    const levels=3+i%3
    hotel(site,x,-d,w,levels)
  }
  for(const [x,d,h] of [[-20,64,18],[19,46,11],[70,88,12],[-69,32,10],[-96,64,16],
    [-228,62,14],[-192,53,10],[-220,92,12],[-152,81,15],[154,82,11],
    [223,60,18],[192,56,10],[277,87,17],[101,54,16]]){
    spruce(site,x,-d,h)
  }
  for(const x of [-207,0,207])for(const side of [-1,1]){
    stall(site,x+side*17,-31-side*3,side)
  }
  site.smoke(chimneys)
  finishLights()
}

function gable(g,x,y,z,w,k,rise){
  g.tube([x,y+w*rise,z],[x+k*(w+1.24),y-1.24*rise,z],.104,amber,LAMP,5)
}

// Wider guest houses enclose the square. Each floor has a continuous
// gallery, window recesses and a glazed corner at the end of the bay.
function hotel({g,ground},x,z,w,count){
  const y=ground(x,z),eave=y+3.24*count+1.3,d=7.41
  const shade=[0xf5d3a8,0xb85d37,0xf1dcb9][count-3]
  const pitch=.35+.035*(count-3)
  g.box(x,y+1,z,w*2,5.2,2*d,limestone,MASONRY)
  g.box(x,(y+3.36+eave)/2,z,w*2,eave-y-3.36,2*d,shade)
  for(const side of [-1,1]){
    const f=z+d*side
    g.face([x-w,eave,f],[x+w,eave,f],[x,eave+w*pitch,f],null,oak,WOOD)
    g.box(x,eave,f,w*2+.88,.47,.5,oak)
    g.box(x+side*(w+.92)/2,eave+pitch*(w-.92)/2,z,
      (w+.92)*Math.hypot(1,pitch),.86,2*d+3.2,slate,0,-side*Math.atan(pitch))
    g.box(x+side*(w+.92)/2,eave+pitch*(w-.92)/2+.61,z,
      (w+1.1)*Math.hypot(1,pitch),.63,2*d+3.31,white,SNOW,-side*Math.atan(pitch))
    gable(g,x,eave,z+d+1.74,w,side,pitch)
    g.box(x+w*side*.67,eave+1,z-.7,1.65,5.2,1.8,0x986c5c,MASONRY)
    g.box(x+w*side*.67,eave+3.69,z-.7,2.06,.25,2.23,white,SNOW)
  }
  const bays=Math.floor(w*.53)
  for(let floor=0;floor<count;floor++){
    const level=y+3.24*floor
    g.box(x,level+.21,z+d+.55,2*w+.43,.34,1.76,oak)
    g.box(x,level+1.08,z+d+1.28,2*w+.23,.66,.16,0x603828,WOOD)
    g.box(x,level+1.43,z+d+1.28,2*w+.46,.091,.29,white,SNOW)
    for(let j=0;j<bays;j++){
      const X=x+(2*j+1-bays)*w/bays
      g.box(X,level+1.74,z+d,2.32,2.43,.25,oak,WOOD)
      g.box(X,level+1.74,z+d+.15,1.92,2.12,.12,(j+2*floor)%7?0x3c5a6a:0x853716,GLASS)
      g.box(X,level+1.76,z+d+.23,.144,2.31,.12,iron)
      g.box(X-w/bays,level+1.72,z+d+1.24,.19,3.31,.19,oak)
    }
    for(const side of [-1,1]){
      for(const dz of [-4,0,4])g.box(x+side*w,level+1.82,z+dz,.19,2,2,slate,GLASS)
    }
  }
}

// Packed snow on the branch tips, with a spiral of little lanterns.
function spruce({g,ground,rand},x,z,h){
  const y=ground(x,z)
  g.drum(x,y-.39,z,.28,h*.84,oak,0,7,.099)
  for(let j=0;j<7;j++){
    const width=h*(.224-.024*j),a=y+h*(.148+.113*j),phase=3*rand()
    const edge=[]
    for(let i=0;i<18;i++){
      const theta=phase+i*turn/18
      const length=width*(i%2?.63:.91+.18*rand())
      edge.push([x+length*cos(theta),a+h*(i%2?.038:.011*rand()),z+length*sin(theta)])
    }
    for(let i=0;i<18;i++){
      const u=edge[i],v=edge[(i+1)%18]
      const peak=[x,a+width*1.26,z]
      const cap=point=>[point[0],point[1]+.039,point[2]]
      g.face(u,v,[x,a+.11*h,z],null,0x132e33)
      g.face(u,v,peak,null,0x18423d,0,.63+.44*rand())
      if((i+j)%5!==0)g.face(cap(u),cap(v),[x,a+width*1.41,z],null,0xcaddef,SNOW)
      if(i%2===0&&j%2===0)g.drum(u[0],u[1]-.11,u[2],.12,.19,i%3?bulb:ruby,LAMP,5)
    }
  }
  for(let j=0;j<8;j++){
    const a=j*turn/8
    g.tube([x,y+h*.94,z],[x+h*.062*cos(a),y+h*(.94+.062*sin(a)),z],.156,bulb,LAMP,5,.022)
  }
}

function stall({g,ground},x,z,side){
  const y=ground(x,z)
  g.box(x,y+.42,z,5.9,1.91,3.16,oak,WOOD)
  g.box(x,y+1.44,z,6.26,.17,3.51,limestone)
  for(const sign of [-1,1])for(const end of [-1,1]){
    g.box(x+2.84*sign,y+2.21,z+end*1.43,.21,2.29,.21,oak)
    g.drum(x+2.31*sign,y+2.49,z+end*1.29,.21,.48,bulb,LAMP,7)
  }
  for(let i=-4;i<=4;i++){
    const c=i%2?white:side===1?ruby:0x147675
    g.box(x+i*.74,y+3.46,z,.75,.24,4.32,c,PAINT)
    g.box(x+i*.74,y+3.24,z+2.06,.75,.32,.21,c,PAINT)
    g.box(x+i*.74,y+3.78,z,.75,.41,4.29,white,SNOW)
  }
}
