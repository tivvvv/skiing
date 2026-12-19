import {craft,white,iron,steel,brass,oak,MASONRY,METAL,GLASS,PAINT,WOOD,SNOW,LAMP} from './landmarkcraft.js'
import {crag} from './outcrops.js'

const {PI,sin,cos}=Math
const plaster=0xe0d2b4,copper=0xb66c35,slate=0x576171
const timber=[0x925637,0x76432e,0xaf7549,0x855538]
const shutters=[0xae3d2f,0x296665,0x45576d,0x934234]

function parapet(g,x,y,z,w,count,material=oak){
  g.box(x,y+.99,z,w+.17,.18,.21,material,WOOD)
  g.box(x,y+1.1,z,w+.19,.089,.23,white,SNOW)
  g.box(x,y+.24,z,w+.08,.12,.14,material)
  for(let i=0;i<=count;i++){
    const b=i%4===0?.19:.092
    g.box(x+w*(i/count-.5),y+.5,z,b,1,b,material)
  }
}

export function chalet(site,x,z,w,variant){
  const {g,wall,ground}=site
  const d=w*.82,y=ground(x,z),eave=y+5.21+variant*.49,pitch=.53+.042*variant
  const tint=timber[variant],ridge=eave+w*pitch
  const depth=d+1.63
  // The cellar keys into the hillside. Deep eaves, gable trusses and
  // the open gallery behind the balusters each have real thickness.
  g.box(x,y-1,z,2*w,6.43,2*d,0x9c9387,MASONRY)
  g.box(x,y+2.16,z,2*w+.14,.33,2*d+.19,oak)
  g.box(x,(eave+y+2.16)*.5,z,2*w,eave-y-2.16,2*d,tint,WOOD)
  g.box(x,y+2.28,z+d+.56,2*w+.2,.31,1.54,oak,WOOD)
  parapet(g,x,y+2.4,z+d+1.2,w*2,16,tint)
  for(const side of [-1,1]){
    const front=z+d*side
    g.face([x-w,eave,front],[x+w,eave,front],[x,ridge,front],null,tint,WOOD)
    g.box(x,eave,front,2*w,.2,.32,oak,WOOD)
    g.box(x,eave+(ridge-eave)*.5,front,.22,ridge-eave,.28,oak,WOOD)
    g.box(x+side*(w-.16),(y-2.7+eave)*.5,z+d+.96,.28,eave-y+2.7,.32,oak,WOOD)
    g.box(x+side*w,(y+2.2+eave)*.5,z,.18,eave-y-2.2,2*d+.26,tint,WOOD)
    for(let j=-1;j<=1;j++){
      const X=x+j*w*.59,Y=y+3.78
      const shade=(variant+j)%3===0?0x2e4254:0x526777
      g.box(X,Y,front,1.31,1.81,.22,shade,GLASS)
      g.box(X,Y,front+.132*side,.085,1.86,.112,oak)
      g.box(X,Y+.27,front+.132*side,1.36,.076,.119,oak)
      g.box(X,Y-.91,front+.11*side,1.63,.15,.34,plaster)
      for(const k of [-1,1])g.box(X+k*.847,Y,front,.342,1.8,.148,shutters[variant])
      const along=z+.63*j*d
      const wallX=x+(w+.12)*side
      g.box(wallX,Y,along,.131,1.72,1.38,shade,GLASS)
      g.box(wallX,Y,along,.184,1.78,.11,oak)
      g.box(wallX,Y+.28,along,.18,.081,1.4,oak)
      g.box(wallX,Y-.86,along,.315,.135,1.55,plaster)
      for(const k of [-1,1])g.box(wallX,Y,along+.83*k,.124,1.7,.26,shutters[variant])
    }
    const slope=-side*Math.atan(pitch),span=(w+1.31)/cos(slope)
    const X=x+side*(w+1.31)/2,Y=ridge-(w+1.31)*pitch/2
    g.box(X,Y,z,span,.45,2*depth,oak,WOOD,slope)
    g.box(X,Y+.43,z,span+.18,.53,2*depth+.23,white,SNOW,slope)
    g.box(X,Y-.06,z+depth,span+.08,.26,.29,tint,WOOD,slope)
    for(const k of [-1,1])g.box(x+side*w*.74,eave+.28,z+k*(d+.67),.25,.33,2.14,oak)
  }
  g.box(x,y+.82,z+d,1.48,2.52,.16,oak,WOOD)
  g.box(x,y+1.49,z+d+.1,.97,.65,.14,0x664938,GLASS)
  g.box(x,w*pitch+eave+.54,z,.68,.41,depth*2+.23,white,SNOW)
  const vent=x+w*.43,height=ridge+.76,flue=z-.91
  g.box(vent,height-1.24,flue,.86,3.56,.97,0x806857,MASONRY)
  g.box(vent,height+.55,flue,1.16,.24,1.28,slate)
  g.box(vent,height+.74,flue,1.18,.22,1.3,white,SNOW)
  wall(x,z,w,d+.56,ridge-y+.9,w+1.4,d+1.8)
  return [vent,height+.86,flue]
}

export function village(site){
  const {ground,clear,g,place,post}=site
  const chimneys=[]
  const sites=[[-25,2,5.8],[24,-8,4.7],[31,17,4.7],[-37,-19,5.4],[-27,23,4.6],[33,-29,6.3],[-49,8,4.99]]
  for(let i=0;i<sites.length;i++){
    const [x,z,r]=sites[i]
    if(clear(x,z,r+2))chimneys.push(chalet(site,x,z,r,(i+place.lane)%4))
  }
  for(const side of [-1,1]){
    const z=-1.3*side,x=site.beside(side*16.1,z,.18),y=ground(x,z)
    g.drum(x,y-.44,z,.113,4.62,iron,0,8,.095)
    g.drum(x,y+3.63,z,.29,.68,0xffcc7d,LAMP,6,.41)
    g.drum(x,y+4.31,z,.58,.32,slate,METAL,6,.094)
    g.drum(x,y+4.42,z,.53,.32,white,SNOW,6,.11)
    post(x,z,.15,4.45)
  }
  site.smoke(chimneys)
}

function bell(){
  const g=craft()
  const rows=[[-3.21,1.91],[-3.12,1.95],[-2.93,1.65],[-2.76,1.55],[-2.1,1.34],[-.92,1.18],[-.38,.91],[-.22,.55],[-.15,.43],[0,.29]]
  for(let j=1;j<rows.length;j++){
    const [y,r]=rows[j-1],[top,rim]=rows[j]
    g.tube([0,y,0],[0,top,0],r,j===1?0xffce76:brass,METAL,26,rim)
  }
  for(const [y,r] of [[-2.79,1.59],[-2.22,1.43],[-1.06,1.25],[-.94,1.23]]){
    g.tube([0,y,0],[0,y+.082,0],r,copper,METAL,26)
  }
  g.drum(0,-3.54,0,.14,3.4,iron)
  g.drum(0,-3.67,0,.29,.44,copper,METAL)
  g.drum(0,-4.87,0,.049,1.21,0x963b23,0,6)
  return g.geometry()
}

export function shrine(site){
  const {g,ground,moving,wall,place}=site
  const z=-7,x=site.beside(place.s<3000?22:-22,z,6.39,5.51),y=ground(x,z),deck=y+3.1
  g.box(x,y-.43,z,10.51,6.93,8.85,0x9b8d80,MASONRY)
  g.box(x,deck,z,12.74,.48,10.97,oak,WOOD)
  g.box(x,deck+.24,z,12.83,.137,11.04,white,SNOW)
  for(const side of [-1,1]){
    parapet(g,x,deck+.24,z+side*5.28,12.2,20)
    for(const end of [-1,1]){
      const X=x+4.42*end,Z=z+side*3.72
      g.box(X,deck+3.77,Z,.63,7.71,.63,0x79422b,WOOD)
      g.box(X,deck+.79,Z,.85,1.22,.85,slate)
      g.box(X,deck+6.97,Z,.73,.41,.73,copper,METAL)
      g.box(X-end*.91,deck+6.27,Z,.35,3.44,.42,oak,WOOD,end*.724)
      g.tube([X,deck+5.05,Z],[X,deck+7.71,z+side*1.37],.193,oak,WOOD,6)
      g.drum(X-end*.94,deck+5.44,Z,.38,.97,0xffbc5f,LAMP,10,.33)
      g.drum(X-end*.94,deck+6.35,Z,.43,.22,iron,0,10,.136)
    }
    g.box(x,deck+7.46,z+side*3.72,12.5,.53,.73,oak,WOOD)
    g.box(x+side*4.42,deck+7.46,z,.51,.51,10.27,oak,WOOD)
  }
  g.box(x,deck+7.38,z,10.42,.72,.65,oak,WOOD)
  const roof=(i,t,dy)=>{
    const w=1-t
    return [x+cos(i*PI/4)*8.14*w,deck+7.51+5.79*t*t+.76*t+.48*(i%2)*w+dy,z+sin(i*PI/4)*7.37*w]
  }
  for(let i=0;i<8;i++)for(let j=0;j<5;j++){
    const a=j*.19,b=a+.19
    const sheet=(offset,c,k)=>g.face(roof(i,a,offset),roof(i,b,offset),roof(i+1,b,offset),roof(i+1,a,offset),c,k)
    sheet(0,0x673b24,WOOD)
    sheet(.36,white,SNOW)
    g.tube(roof(i,a,.37),roof(i,b,.37),.124,copper,METAL,6)
    if(!j)g.face(roof(i,0,0),roof(i+1,0,0),roof(i+1,0,.36),roof(i,0,.36),copper,METAL)
  }
  g.drum(x,deck+13.45,z,.58,.87,copper,METAL,8,.26)
  g.drum(x,deck+14.32,z,.24,1.64,brass,METAL,8,.056)
  const chime=moving('Summit bell',bell(),t=>{chime.rotation.z=.083*sin(t*2.53)})
  chime.position.set(x,deck+7,z)
  wall(x,z,5.25,4.46,17,6.39,5.51)
}

export function observatory(site){
  const {g,ground,place,post}=site
  const side=place.lane===0?-1:1,z=-3,x=site.beside(side*33,z,13.13),y=ground(x,z),base=y+10
  const radius=10.8,aim=-side*.41
  crag(site,x,z,15.1,3.36,.49,false,12.7,.78)
  g.drum(x,y-6,z,11.72,14.8,0xa69e92,MASONRY,36,10.8)
  g.drum(x,y+5.09,z,11.69,.58,iron,0,36)
  g.drum(x,y+5.62,z,11.81,.28,white,SNOW,36)
  g.drum(x,y+6,z,11.13,1.67,0x365772,GLASS,36)
  g.drum(x,y+7.73,z,11.59,.53,steel,METAL,36)
  g.drum(x,y+8.24,z,11.57,1.44,white,0,36)
  g.drum(x,y+9.68,z,11.2,.45,iron,0,36)
  for(let i=0;i<36;i++){
    const a=i*PI/18,X=x+11.13*sin(a),Z=z+11.13*cos(a)
    g.drum(X,y+5.92,Z,.134,1.79,slate,0,5)
  }
  // The dome panels turn back around the telescope opening, revealing
  // the recessed black baffle rather than a painted slit on the shell.
  const point=(a,b,r)=>[x+r*sin(a+aim)*cos(b),base+r*sin(b),z+r*cos(a+aim)*cos(b)]
  for(let i=0;i<40;i++)for(let j=0;j<10;j++){
    const a=i*PI/20,b=a+PI/20,c=j*PI/20,d=c+PI/20
    const slot=i<2||i>=38,r=slot?radius-1.8:radius
    const tint=slot?0x152431:i%5===0?0xcbd2dc:0xe9f1fa
    const A=point(a,c,r),B=point(b,c,r),C=point(b,d,r),D=point(a,d,r)
    g.face(A,B,C,j===9?null:D,tint)
    if(!slot&&i%2===0)g.tube(A,D,.054,steel,0,5)
    if(i===2||i===38){
      g.face(point(a,c,radius),point(a,c,radius-1.8),point(a,d,radius-1.8),point(a,d,radius),iron)
      g.tube(point(a,c,radius+.043),point(a,d,radius+.043),.17,steel,METAL)
    }
  }
  const axis=r=>point(0,.47,r)
  g.tube(axis(7),axis(13.1),1.74,0x4e637e,METAL,18)
  g.tube(axis(12),axis(13.44),1.86,white,METAL,18)
  g.tube(axis(13.39),axis(13.75),1.82,iron,0,18,1.82,true)
  g.tube(axis(13.67),axis(13.8),1.48,0x1d4550,METAL,18,1.48,true)
  post(x,z,13.13,21)
  // A smaller radio dish and its suspended feed face across the valley.
  const Z=z-20,X=site.beside(x-side*9,Z,1.58),Y=ground(X,Z)
  g.drum(X,Y-3,Z,1.73,7.72,steel,0,11,.66)
  g.drum(X,Y+4.52,Z,.89,.38,iron,METAL)
  g.drum(X,Y+4.89,Z,.81,.14,white)
  // Elevation axle and yoke bolt to the back of the dish.
  g.tube([X,Y+5.39,Z-.92],[X,Y+5.39,Z+.92],.32,iron,METAL,12,.32,true)
  g.tube([X+.29*side,Y+5.21,Z],[X,Y+5.98,Z],.71,steel,METAL,12,.49,true)
  for(const k of [-1,1]){
    g.box(X,Y+5.17,Z+k*.69,.62,.86,.19,steel)
    g.tube([X,Y+5.39,Z+.9*k],[X,Y+5.39,Z+.96*k],.16,white,0,9,.16,true)
  }
  const focus=[X-side*3.16,Y+10.08,Z+1.73]
  const dish=(i,f)=>{
    const a=i*PI/10,u=f*3.95*cos(a),v=f*3.95*sin(a)
    return [X+.77*u-side*1.13*f*f,Y+5.97+side*.627*u+1.46*f*f,Z+v]
  }
  for(let i=0;i<20;i++){
    g.face(dish(i,0),dish(i,.51),dish(i+1,.51),null,white)
    g.face(dish(i,.51),dish(i,1),dish(i+1,1),dish(i+1,.51),white)
    g.tube(dish(i,1),dish(i+1,1),.068,iron,0,5)
    if(i%5===0)g.tube(dish(i,1),focus,.046,steel,0,5)
  }
  g.drum(focus[0],focus[1]-.28,focus[2],.29,.64,iron)
  post(X,Z,1.58,10)
  const a=site.beside(x+side*18,z,.47),b=ground(a,z)
  g.drum(a,b-1,z,.42,26,steel,METAL,8,.129)
  g.drum(a,b+25,z,.23,.43,0xff421e,LAMP,8)
  for(let i=0;i<6;i++)g.box(a,b+18+i*.78,z,3.53-i*.41,.105,.13,iron)
  post(a,z,.47,26)
}

export function turbines(site){
  const {g,post,ground,moving,place}=site
  const rotor=craft()
  for(let i=0;i<3;i++){
    const theta=2*PI*i/3
    const pts=[[.84,.44,-.18],[4.45,.85,-.3],[6.7,1.09,-.37],[17,.63,.06],[21.1,.39,.47],[24.2,.068,1.21]]
    const wing=(j,k)=>{
      const [length,width,sweep]=pts[j]
      const angle=k*PI*.5
      const u=sweep+width*cos(angle),z=.2*sin(angle)*width
      return [cos(theta)*u-sin(theta)*length,sin(theta)*u+cos(theta)*length,z]
    }
    for(let j=1;j<pts.length;j++)for(let k=0;k<4;k++){
      const stripe=j===4
      rotor.face(wing(j-1,k),wing(j-1,k+1),wing(j,k+1),wing(j,k),stripe?0xe44a2f:white,stripe?PAINT:0)
    }
  }
  rotor.tube([0,0,-.58],[0,0,1.41],1.43,white,0,16,.52,true)
  rotor.tube([0,0,1.39],[0,0,1.58],.54,0xd73e28,PAINT,16,.44,true)
  const wheel=rotor.geometry()
  const side=place.lane===0?-1:1
  for(let i=0;i<3;i++){
    const [shift,z,h]=[[34*side,-17,52],[-54*side,6,49],[92*side,16,63]][i]
    const x=site.beside(shift,z,3.4)
    const y=ground(x,z),top=y+h
    g.drum(x,y-2,z,2.61,h+2,0xe1edf5,0,18,1.14)
    g.drum(x,y-1,z,3.68,2.4,0x908d8c,MASONRY,20)
    g.drum(x,y+1.36,z,3.76,.42,white,SNOW,20,3.43)
    g.drum(x,top-8.7,z,1.41,3.5,0xea4b30,0,18,1.31)
    g.box(x,top,z-.45,3.02,2.87,6.63,white)
    g.box(x,top,z-3.2,3.1,2.71,1.47,steel)
    g.drum(x,top+1.44,z-2,.21,.55,0xff4024,LAMP,8)
    g.tube([x,top,z+2.77],[x,top,z+3.61],1.04,steel,0,12)
    const fan=moving('Rotor',wheel,(t,weather)=>{
      const speed=weather===2?1.19:weather===3?.58:.83
      fan.rotation.z=2.7*i-speed*t-.18*sin(.72*t+3*i)
    })
    fan.position.set(x,top,z+3.74)
    post(x,z,3.4,h)
  }
}
