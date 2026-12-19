import {ROCK,ICE,SNOW,white} from './landmarkcraft.js'
import {random} from './world.js'

const {PI,sin,cos,abs}=Math
const slate=[0x5c6474,0x777678,0x676773,0x737789,0x806e65]
const blues=[0x5dabc3,0x60b0d1,0x559ab7,0x79c6dc,0x90d2e4]

// A broken prism with an asymmetric crown. Each ring leans with the same
// fault plane. The final lip turns under to keep the snow seated on top.
export function crag(site,x,z,r,h,lean=0,ice=false,depth=r,taper=.65){
  const {g,ground}=site
  const rand=random(Math.round(x*17381+z*1397+h*2341))
  const y=ground(x,z),foot=y-Math.max(r,depth)-1
  const palette=ice?blues:slate
  const tint=palette[Math.floor(rand()*palette.length)]
  const n=ice?8:10,phase=rand()*PI,bias=(rand()-.5)*.63
  const rim=[]
  for(let i=0;i<n;i++){
    const a=phase+2*PI*(i+.46*rand())/n
    const span=.76+.28*rand()
    rim.push({x:r*span*sin(a),z:depth*span*cos(a),cut:rand()-.5})
  }
  let previous
  function row(k,size,cap,dy=0){
    const ring=rim.map(p=>{
      const scale=size*(cap?1:.86+rand()*.21)
      const level=k<0?foot:y+k*h
      const fall=Math.min(.4*h,1.17*r)
      const cut=(p.x*bias*Math.min(1,h/r)+p.cut*fall)*Math.max(0,k)
      return [x+p.x*scale+lean*Math.max(0,k),level+dy+cut,z+p.z*scale]
    })
    if(previous)for(let i=0;i<n;i++){
      const j=(i+1)%n
      const light=cap?1:.69+.28*k+.29*(rand()-.5)
      g.face(previous[i],previous[j],ring[j],ring[i],cap?white:tint,cap?SNOW:ice?ICE:ROCK,light)
    }
    previous=ring
  }
  row(-1,1.13,false)
  row(.09+rand()*.12,.99,false)
  row(.32+rand()*.12,.68+.32*taper,false)
  row(.52+rand()*.22,.36+.64*taper,false)
  row(.79+rand()*.06,.22+.78*taper,false)
  row(1,taper,false)
  const blanket=Math.min(.63,.11+.09*r)
  row(1,taper*.88,true,blanket)
  const apex=[x+lean,y+h+blanket+.06*r,z]
  for(let i=0;i<n;i++)g.face(apex,previous[i],previous[(i+1)%n],null,white,SNOW)
}

// Extrude a continuous, eroded vault through the two buttresses. The
// inner radius is independent of the height and the snow on the crown.
export function arch(site){
  const {g,rand,wall,post,place}=site
  const tall=place.lane===2,hand=tall?-1:1
  const n=28,phase=tall?3:0
  let prior
  for(let i=0;i<=56;i++){
    const a=i*PI/56,dx=cos(a),dy=sin(a)
    const rise=tall?1.34:1.03
    const spur=1.81*sin(3*a+.9)+1.65*cos(6*a+phase)+.81*cos(a*17)
    const ring=[]
    for(let j=0;j<n;j++){
      const b=(j+.34*sin(i*.61))*2*PI/n,radial=cos(b),front=sin(b)
      const seam=.86*cos(7*a+2*b+phase)+.46*sin(9*b+4*a)+1.13*(rand()-.5)
      const radius=23.9+radial*(8.45+.95*cos(5*a))+seam+spur*.48
      const crown=radial*dy
      const cap=crown>.48?.8+.42*rand():0
      ring.push([radius*dx+hand*2.7*dy,6.3+rise*radius*dy+spur*.7+cap,
        front*(7.9+2.14*sin(3*a+b)+seam)+2.2*sin(a*3.7)])
    }
    if(prior)for(let j=0;j<n;j++){
      const k=(j+1)%n,face=cos((j+.5)*2*PI/n)
      const cap=face*dy>.94+.06*(rand()-.5)
      const tone=(.86+.12*rand())*(.84+.16*face)
      g.face(prior[j],ring[j],ring[k],prior[k],cap?white:0x776f70,cap?SNOW:ROCK,cap?1:tone)
    }
    prior=ring
  }
  for(const side of [-1,1]){
    const peak=side===hand?1:.71
    crag(site,side*25,0,11.4,21.7,2*side,false,11.3,.88)
    crag(site,side*35,1.5,12.4,peak*(tall?48:33),-2*side,false,13,.51)
    crag(site,side*44,-4,8.6,peak*(tall?38:26),-3*side,false,10,.67)
    wall(side*32.3,0,17.4,10.1,peak*(tall?48:33))
    for(let i=0;i<5;i++){
      const z=8.2+rand()*4,r=3.5+rand()*1.8,x=site.beside(side*(23+i*6.3),z,r)
      crag(site,x,z,r,2.3+rand()*9,side*(rand()*3-1),false,r,.32+.42*rand())
      post(x,z,r*.92,14)
    }
    for(let i=0;i<4;i++){
      const z=rand()*15-7,r=2.1+rand()*2.8,x=site.beside(side*(53+i*3.1),z,r)
      crag(site,x,z,r,(6.6-i)*r*.4)
      post(x,z,r*.9,9)
    }
  }
  // Ice teeth at the shaded rim of the stone window.
  for(let j=0;j<18;j++){
    const a=.88+rand()*1.22,x=15.2*cos(a)+hand*2.7
    const y=6.3+(tall?1.34:1.03)*15.6*sin(a)
    g.tube([x,y+5,2],[x,y-1.56*rand(),2],.28+rand()*.29,0xb6d9e6,ICE,5,.026)
  }
}

export function needles(site){
  const {place,rand,post}=site
  for(const side of [-1,1]){
    for(let i=0;i<6;i++){
      const z=34-13.1*i,x=site.beside(side*(29+rand()*17),z,9)
      const scale=(.74+.26*rand())*(1-.26*abs(i-2))
      const rise=(side===(place.lane===2?1:-1)?49:39)*scale
      const r=6+rand()*3
      crag(site,x,z,r,rise,side*(3+rand()*5),true,7.5,.18+rand()*.31)
      post(x,z,r*.94,rise)
      const inner=site.beside(side*(18.7+rand()*3.1),z-2.4,4.45)
      crag(site,inner,z-2.4,4.1,5+rand()*13,4.3*side,true,4.4,.25)
      post(inner,z-2.4,4,18)
      if(i%2===0){
        const outer=site.beside(side*(51+rand()*6),z-2,8.1)
        crag(site,outer,z-2,8.1,rise*.61,7*side,false,7.22,.47)
        post(outer,z-2,7.4,rise*.7,'rock')
      }
    }
  }
}

// Radiating flutes split and rejoin over two lips of the cliff. The
// icicles project from those lips, so their roots stay inside the flow.
function cascade(site,side,x,z,base,lip,rise){
  const {g,rand}=site
  const frost=[0x9ccfe2,0xb5ddeb,0x81c3d4]
  let last
  for(let j=-12;j<=12;j++){
    const t=j/12,fall=abs(t),Z=z+t*7.5
    const X=x-side*(7.2+2.2*cos(t*3.1)+1.2*rand())
    const high=lip-rise*(.26*fall**3+.08*rand())
    const low=base+rise*(.34+.04*cos(4*t)+.05*rand())
    const shoulder=high-.62-1.07*rand()
    const min=site.ground(X,Z)-2.36
    const row=[
      [X+side*5,high-.8,Z-4],[X+side*3,high+.23,Z-1.2],
      [X+side*1.8,high,Z],[X+side*1.3,shoulder,Z+.15],
      [X+side*.7,low+(high-low)*.35,Z+.72],[X,low,Z+1],
      [X-side*1.5,low-.2,Z+1.9],[X-side*1.9,low-1.18,Z+2.3],
      [X-side*2.3,base+1.04,Z+2.94],[X-side*3.2,min,Z+3.5]
    ]
    if(last){
      const paint=blues[Math.floor(rand()*blues.length)]
      for(let i=1;i<row.length;i++){
        const snow=i<=1||i===6&&rand()<.36
        const tone=.8+.19*rand()+(i===2||i===6?.31:0)
        g.face(last[i-1],last[i],row[i],row[i-1],snow?white:paint,snow?SNOW:ICE,tone)
      }
      // Vary both the diameter and length of the hanging tongues.
      for(const k of [2,6])if(rand()<.81){
        const [a,b,c]=row[k],length=(.035+.39*rand())*rise
        const color=frost[Math.floor(rand()*frost.length)],r=.21+.32*rand()
        const start=[a,b-.06,c],elbow=[a-side*1.56,b-length*.12,c+.91]
        g.tube(start,elbow,r,color,ICE,6,r*.84,true)
        g.tube(elbow,[elbow[0]-.88*side,b-length,elbow[2]+.48],r*.84,color,ICE,6,.019)
      }
    }
    last=row
  }
}

export function falls(site){
  const {ground,place,rand,post,wall}=site
  const side=place.lane===0?-1:1
  for(let i=-2;i<=2;i++){
    const z=11*i-9
    const x=site.beside(side*(39+i*5),z,16.4,12)
    const rise=45-6*abs(i)+rand()*4
    const y=ground(x,z)
    crag(site,x,z,12.5,rise,side*1.8,false,13,.78)
    wall(x,z,10.9,10.2,rise)
    cascade(site,side,x,z,y,y+rise*(.8+rand()*.16),rise)
    const apron=x-side*10
    crag(site,apron,z+1,5.35,6+rand()*6,side*1.5,true,7,.7)
    post(apron,z+1,5.3,10)
    // Break the silhouette behind the ice with higher rock pinnacles.
    const shoulder=site.beside(x+side*(13+rand()*6),z-1,10.55)
    const outer=rise*(.96+.4*rand())
    crag(site,shoulder,z-1,10.64,outer,side*2.1,false,11.3,.31)
    post(shoulder,z-1,10.55,outer,'rock')
  }
}
