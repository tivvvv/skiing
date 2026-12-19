import {craft,MASONRY,SNOW,METAL,GLASS,LAMP,PAINT,steel,iron,white} from './landmarkcraft.js'

const {PI,sin,cos}=Math
const stone=0xa2998f,trim=0xc2b6a9,border=0x676876
const bed=24.55

// Build the vault from the actual faces of the soffit and spandrels.
// The ring of pale voussoirs sits proud of the darker wall on each side.
function span(g,left,right,rand){
  const width=(right-left)/2-3.2,middle=(right+left)/2
  const count=29,rise=Math.min(width*.69,14.1),spring=bed-rise-3.8
  const point=(i,r,z)=>{
    const theta=PI*i/count
    return [middle-(width+r)*cos(theta),spring+(rise+r)*sin(theta),z]
  }
  for(let i=0;i<count;i++){
    const shade=.84+rand()*.24
    const inner=point(i,0,3.44),next=point(i+1,0,3.44)
    g.face(inner,next,point(i+1,0,-3.44),point(i,0,-3.44),0x736f6c,MASONRY,.69)
    for(const side of [-1,1]){
      const z=3.44*side,cap=1.55+(i===14?.45:0)
      const a=point(i,1.54,z),b=point(i+1,1.54,z)
      g.face(a,b,[b[0],bed,b[2]],[a[0],bed,a[2]],stone,MASONRY)
      const c=point(i,cap,z+.21*side),d=point(i+1,cap,z+.21*side)
      g.face(point(i,0,z),point(i+1,0,z),d,c,i===14?0xd3c6af:trim,0,shade)
      g.face(c,d,b,a,border)
    }
  }
  return spring
}

function pier(site,x,top){
  const {g,ground,wall}=site
  const floor=ground(x,0)
  const y=Math.min(floor,ground(x,-5),ground(x,5))-3
  const shoulder=Math.min(bed-2,top)
  if(shoulder>y){
    const edge=(w,h)=>[[-w,h,-4.2],[w,h,-4.2],[w,h,4.2],[-w,h,4.2]]
    const a=edge(4.15,y),b=edge(3.2,shoulder)
    for(let i=0;i<4;i++){
      a[i][0]+=x
      b[i][0]+=x
    }
    for(let i=0;i<4;i++)g.face(a[i],b[i],b[(i+1)%4],a[(i+1)%4],stone,MASONRY)
    g.box(x,shoulder-.63,0,6.84,.63,8.7,border)
    g.box(x,shoulder-.21,0,7.49,.42,9.26,trim)
    g.box(x,shoulder+.04,0,7.38,.11,9.18,white,SNOW)
    for(const side of [-1,1]){
      g.box(x,shoulder+1.28,side*3.91,2.81,2.54,.85,trim,MASONRY)
      g.box(x,shoulder+2.64,side*3.91,3.03,.18,1.15,white,SNOW)
    }
  }
  g.box(x,(bed+shoulder)/2,0,3.35,bed-shoulder,6.88,stone,MASONRY)
  if(floor<bed)wall(x,0,4.1,4.22,bed-floor)
}

// A three-car electric unit with panoramic glazing, staggered seat bays,
// bellows and a pair of sloped driver's windscreens.
function train(){
  const g=craft(),paint=0xed2a1e,roof=0x606c79
  for(let i=-1;i<=1;i++){
    const x=16.95*i
    g.box(x,.77,0,16.53,.75,2.52,iron)
    g.box(x,1.38,0,16.51,1.25,2.91,paint,PAINT)
    g.box(x,2.54,0,16.47,1.47,2.88,0x13273b)
    g.box(x,3.38,0,16.43,.31,2.92,paint,PAINT)
    g.box(x,3.71,0,16.26,.4,2.57,roof)
    g.box(x+1.61,4.02,0,4.52,.34,1.78,steel)
    for(const j of [-1,1]){
      const z=j*1.454
      g.box(x,1.81,z,16.56,.154,.049,white)
      g.box(x,1.06,z,16.54,.14,.042,0x91291f)
      g.box(x,3.27,z,16.55,.078,.048,white)
      for(let k=-4;k<=4;k++){
        const pos=x+1.49*k
        g.box(pos,2.61,z,1.357,1.097,.024,0x426888,GLASS)
        g.box(pos,2.98,z+j*.02,1.352,.18,.018,0x9bbdce)
      }
      for(const end of [-1,1]){
        const pos=x+7.36*end
        g.box(pos,2.08,z,1.15,2.41,.06,paint,PAINT)
        g.box(pos,2.45,z+j*.051,.81,1.02,.065,0x29435c,GLASS)
        g.box(pos,.86,z,1.22,.19,.13,iron)
        g.box(x+5.9*end,.563,j*1.04,3.24,.5,.46,0x1f2834)
        for(const offset of [-.89,.89]){
          const a=x+5.9*end+offset
          g.tube([a,.46,j*.65],[a,.46,j*1.18],.444,0x313743,0,10,.444,true)
        }
      }
    }
    if(!i){
      g.box(0,4.09,0,2.54,.21,1.2,iron)
      g.tube([-1.1,4.13,0],[.85,4.98,0],.082,iron)
      g.tube([.85,4.98,0],[-.46,5.96,0],.055,iron)
      g.box(-.46,5.93,0,.25,.09,1.64,steel)
      continue
    }
    g.box(i*8.44,2.18,0,.61,2.71,2.28,iron)
    const nose=x+i*8.27
    g.box(nose+i*.24,1.48,0,.54,1.32,2.8,paint,PAINT)
    g.box(nose+i*.13,2.69,0,.36,1.23,2.76,0x173345,GLASS,i*.184)
    for(const side of [-1,1]){
      g.box(nose+i*.53,1.58,side*.91,.078,.26,.55,i===1?0xfff4cf:0xed3924,LAMP)
      g.box(nose+i*.49,1.02,side*.96,.24,.2,.8,iron)
    }
  }
  return g.geometry()
}

// Bury the line inside the two shoulders. Stop the collision wall where
// the roof meets the snow, leaving the traverse over the tunnel open.
function gallery({g,ground,wall},side){
  const a=side<0?-117:125,b=side<0?-144:162,x=(a+b)/2
  const width=(b-a)*side
  const bottom=Math.min(ground(a,0),ground(b,0),bed)-7
  const top=bed+8.6
  g.box(x,bed+7.64,0,width,1.42,10.9,stone,MASONRY)
  g.box(x,top,0,width+.38,.73,11.43,white,SNOW)
  for(const face of [-1,1]){
    g.box(x,(bottom+top)/2,face*4.35,width,top-bottom,1.81,stone,MASONRY)
    g.box(a,bed+3.2,face*4.36,2.19,7.88,2.09,trim,MASONRY)
    g.box(a,bed+6.92,face*4.36,2.41,.51,2.46,border)
    g.box(a-side*1.12,bed+4.2,face*4.36,.18,.47,.29,0xffaa34,LAMP)
  }
  g.box(b,(top+bottom)/2,0,1.2,top-bottom,10.9,border)
  g.box(a+side*12,bed+3.1,0,.4,7.4,7.4,0x172539)
  let length=0
  while(length<width&&ground(a+side*length,0)<top)length++
  if(length){
    const center=a+side*(length-1)/2
    wall(center,0,(length+1)/2,5.36,top-ground(center,0))
  }
}

export function viaduct(site){
  const {g,rand,moving}=site
  const piers=[-144,-100,-28,28,91,144]
  let previous=Infinity
  for(let i=0;i<piers.length;i++){
    const x=piers[i]
    const spring=i+1<piers.length?span(g,x,piers[i+1],rand):previous
    pier(site,x,Math.max(spring,i===0?spring:previous))
    previous=spring
  }
  g.box(0,bed-.29,0,290,.55,7.57,border)
  g.box(0,bed+.05,0,290,.24,7.96,trim)
  for(const side of [-1,1]){
    g.box(0,bed+.24,side*2.81,291,.26,2.35,white,SNOW)
    g.box(0,bed+.34,side*.94,297,.42,.21,iron)
    g.box(0,bed+.65,side*3.74,291,.54,.31,iron)
    g.box(0,bed+1.45,side*3.74,291,.138,.15,steel)
    for(let j=-36;j<=36;j++)g.box(j*4,bed+.96,side*3.74,.122,.98,.14,iron)
    gallery(site,side)
  }
  for(let i=-4;i<=4;i++){
    const x=32*i
    g.box(x,bed+4.22,-2.69,.24,8.19,.27,iron)
    g.box(x,bed+7.31,-1.1,.14,.19,4.13,iron)
    g.tube([x,bed+5.91,-2.69],[x,bed+7.28,.4],.075,steel)
    g.box(x,bed+6.88,0,.11,.91,.13,iron)
  }
  g.box(0,bed+6.48,0,290,.055,.055,iron)
  const trainMesh=moving('Mountain train',train(),t=>{
    trainMesh.position.x=((t*16+58)%366+366)%366-183
  })
  trainMesh.position.y=bed+.55
}
