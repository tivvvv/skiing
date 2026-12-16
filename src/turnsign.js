import {BufferGeometry,Color,Float32BufferAttribute,Mesh,Vector3} from 'three'

const width=3.12,half=width/2
export const signPost=1.209
const ink=0x0b2037,lime=0xd2ff21,frame=0x405873,metal=0xa5b8c7,snow=0xf4faff

// Keep the whole panel inside the maintained edge. Leave room for the
// nearest boundary stakes and trail banners to fold independently.
export function signSite(world,gate,{side,crest,entryOnly,lead:entry}){
  if(!side)return null
  let best=null,cost=Infinity
  const {center,height}=world
  // On a blind entry the skier needs the sign before the first roll.
  const ideal=entryOnly?entry:crest?gate.s-crest+12:28
  for(let lead=ideal-8;lead<=ideal+7;lead++){
    const s=gate.s-lead
    if(s<42||s>=world.length-45)continue
    const stake=36+22*Math.round((s-36)/22)
    const banner=260+420*Math.max(0,Math.round((s-260)/420))
    if(Math.abs(s-stake)<5||Math.abs(s-banner)<7)continue
    const eye=center(s-44),run=world.width(s)
    // On a rapid traverse the outer verge can already be off screen.
    // Move in a little on that side while keeping the racing line clear.
    const maxInset=entryOnly?0:Math.min(.17*run,.29*run-half-.63)
    const inset=Math.max(0,Math.min(maxInset,(side*(eye-center(s))-7)*.33))
    const margin=run-half-.63-inset
    if(margin<gate.r+half)continue
    const x=center(s)-side*margin
    const a=height(x-half,s),b=height(x+half,s)
    const bank=Math.abs(b-a)/width
    if(bank>.27)continue
    // Favour an upright face above the crest, clear of the next gate
    // when viewed from the normal approach along the centre line.
    const y=height(eye,s-44)+2.4
    const span=44/(44+lead)
    if(Math.abs(x-eye-(gate.x-eye)*span)<half+(gate.r+2)*span)continue
    let score=Math.abs(lead-ideal)*.14+bank*9
    const target=(a+b)/2+1.88
    for(let d=5;d<44;d+=5){
      const u=d/44,h=height(x+(eye-x)*u,s-d)
      score+=4*Math.max(0,h+.8-target-(y-target)*u)
    }
    if(score<cost){
      best={x,s,width}
      cost=score
    }
  }
  return best
}

// One flexible roadside assembly. Print and backing share the bent
// hinge, the vertex-colour night reflector and the skier visibility mask.
export function buildTurnSign(group,solid,side){
  const positions=[],normals=[],colors=[],indices=[]
  const v=(x,y,z)=>new Vector3(x*side,y,z)
  const tone=new Color(),normal=new Vector3(),cross=new Vector3()
  function panel(a,b,c,d,tint){
    const n=positions.length/3
    normal.subVectors(b,a).cross(cross.subVectors(d,a)).normalize().multiplyScalar(side)
    tone.setHex(tint)
    // The fluorescent film stays distinct in the shadow of a crest.
    if(tint===lime){
      tone.r*=1.31
      tone.g*=1.89
      tone.b*=1.51
    }
    for(const p of [a,b,c,d]){
      positions.push(...p)
      normals.push(...normal)
      tone.toArray(colors,colors.length)
    }
    if(side>0)indices.push(n,n+1,n+2,n,n+2,n+3)
    else indices.push(n,n+2,n+1,n,n+3,n+2)
  }
  function block(x,y,z,w,h,d,tint){
    const p=[]
    for(const k of [-1,1])for(const j of [-1,1])for(const i of [-1,1])
      p.push(v(x+i*w/2,y+j*h/2,z+k*d/2))
    for(const [a,b,c,d] of [[4,5,7,6],[1,0,2,3],[0,4,6,2],[5,1,3,7],[6,7,3,2],[0,1,5,4]])
      panel(p[a],p[b],p[c],p[d],tint)
  }

  // Chamfer the padded rim and wrap the lip onto the uphill face.
  const y=1.88
  const rim=(w,h,c,z)=>[[-w+c,-h],[w-c,-h],[w,-h+c],[w,h-c],
    [w-c,h],[-w+c,h],[-w,h-c],[-w,-h+c]].map(([x,t])=>v(x,y+t,z))
  const back=rim(half,.846,.123,-.054)
  const edge=rim(half,.846,.123,.051)
  const lip=rim(half-.035,.811,.104,.078)
  const face=rim(half-.104,.742,.077,.078)
  function strip(a,b,tint){
    for(let i=0;i<8;i++){
      const j=(i+1)%8
      panel(a[i],a[j],b[j],b[i],tint)
    }
  }
  strip(back,edge,frame)
  strip(edge,lip,metal)
  strip(lip,face,ink)
  for(const [p,tint] of [[back,frame],[face,lime]]){
    const band=(a,b,c,d)=>p===back?panel(p[d],p[c],p[b],p[a],tint):panel(p[a],p[b],p[c],p[d],tint)
    band(0,1,2,7)
    band(6,3,4,5)
    if(p===back)band(7,2,3,6)
  }

  // Inlaid arrows. Drawing both colours in one plane keeps distant
  // stripes sharp without depth fighting between a print and its backing.
  const row=(h,t)=>[-half+.104,t-1.18,t-.608,t+.02,t+.592,half-.104].map(x=>v(x,y+h,.078))
  const mid=row(0,.588)
  function arrows(a,b){
    for(let j=0;j<5;j++)panel(a[j],a[j+1],b[j+1],b[j],j%2?ink:lime)
  }
  arrows(row(-.665,0),mid)
  arrows(mid,row(.665,0))
  for(const s of [-1,1]){
    const x=s*signPost
    block(x,1.219,-.108,.087,2.82,.092,frame)
    block(x,.35,-.108,.136,.77,.14,ink)
    block(x,.691,-.108,.143,.095,.147,lime)
    block(x,.169,-.108,.144,.195,.148,0xff481b)
    block(x,1.001,-.108,.117,.097,.121,metal)
    block(0,y+.494*s,-.081,2.834,.089,.061,metal)
    for(const sign of [-1,1]){
      block(x,y+.494*sign,-.148,.159,.15,.066,ink)
      block(1.339*s,y+.541*sign,.082,.051,.051,.016,frame)
    }
  }
  block(0,2.736,-.009,2.85,.062,.142,snow)
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(positions,3))
  g.setAttribute('normal',new Float32BufferAttribute(normals,3))
  g.setAttribute('color',new Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  const sign=new Mesh(g,solid)
  sign.name='Turn sign'
  sign.castShadow=sign.receiveShadow=true
  group.add(sign)
  return sign
}
