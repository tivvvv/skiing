import {random} from './world.js'

// Store the projected area of four groups of oriented ice crystals.
// Mipmaps then average reflections instead of averaging random numbers
// and applying a nonlinear threshold to an already filtered signal.
export function iceGrains(){
  const size=512,data=new Uint8Array(size*size*4)
  const rand=random(129347)
  for(let i=0;i<size*size*.014;i++){
    const k=Math.floor(rand()*data.length)
    data[k]=Math.round(74+181*rand()**2)
  }
  return {data,size}
}

// A seamless heightfield of wind-carved snow. Wind runs along the first
// coordinate. Stretched ridges break into small rounded lips and sheltered
// hollows instead of evenly spaced waves. Derive both slopes from height
// so highlights stay attached to the same features as the light changes.
export function snowRelief(){
  const size=512,mask=size-1
  const seed=random(93761)
  const grid=Float32Array.from({length:256*256},()=>seed()-.5)
  function noise(x,y,w,h){
    const i=Math.floor(x),j=Math.floor(y)
    const left=i&(w-1),right=(i+1)&(w-1)
    const top=(j&(h-1))*256,bottom=((j+1)&(h-1))*256
    const u=x-i,v=y-j
    const tx=u*u*(3-2*u),ty=v*v*(3-2*v)
    return (grid[top+left]*(1-tx)+grid[top+right]*tx)*(1-ty)
          +(grid[bottom+left]*(1-tx)+grid[bottom+right]*tx)*ty
  }
  const field=new Float32Array(size*size)
  const rgba=new Uint8ClampedArray(field.length*4)
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=i/size,v=j/size
    const swell=noise(u*4,v*8,4,8)
    const drift=noise(u*8+89.5,v*16,8,16)
    const driftY=v+.021*swell+.009*drift
    const ripple=noise(u*16+1.73,driftY*64,16,64)
    const wave=noise(u*8+.16*ripple,driftY*32,8,32)
    const lee=Math.max(0,wave+.41*ripple-.045)
    const fine=noise(u*64,driftY*128,64,128)
    const k=j*size+i
    field[k]=1.59*swell+drift+.47*wave+.68*lee+.19*ripple+.092*fine
    rgba[k*4+3]=128+220*fine+160*lee
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const k=j*size+i
    const x=field[j*size+((i-1)&mask)]-field[j*size+((i+1)&mask)]
    const y=field[((j-1)&mask)*size+i]-field[((j+1)&mask)*size+i]
    rgba[k*4]=128+820*x
    rgba[k*4+1]=128+580*y
    rgba[k*4+2]=128+98*field[k]
  }
  return {data:new Uint8Array(rgba.buffer),size}
}

// Wind-carved ridges, in metres. Each formation has a short, steep
// windward brow, a tapering tail and a fracture on one exposed edge.
// Stamp them across the tile boundaries before measuring the gradients.
export function sastrugi(){
  const size=512,mask=size-1,dx=24/size,dy=16/size
  const rng=random(765432)
  const field=new Float32Array(size*size)
  function lip(x,y,length,radius,height,angle){
    const bend=(rng()-.5)*1.6,drift=(rng()-.5)*.88,fringe=rng()<.5?-1:1
    const phase=rng()*6.28,step=.13+.31*rng()
    const depth=1.8+.9*rng()
    for(let i=Math.floor((x-length*step)/dx);i*dx<x+length;i++){
      const u=(i*dx-x)/length
      const t=u<0?-u/step:u
      if(t>=1)continue
      const arch=1-t*t
      const weight=arch*arch
      const center=y+length*u*angle+radius*(bend*u*u+drift*u+.066*Math.sin(13*u+phase))
      const width=radius*(.51+.49*arch)*(.91+.09*Math.sin(9*u+phase))
      const top=weight*height
      for(let j=Math.floor((center-width)/dy);j*dy<center+width;j++){
        const v=(j*dy-center)*fringe/width
        if(Math.abs(v)>=1)continue
        const profile=v>0?1-v**4:(1-v*v)**2
        const edge=Math.min(1,Math.max(0,(.84-v)*depth))
        const k=(i&mask)+(j&mask)*size
        const h=top*profile*edge
        field[k]=Math.max(h,field[k])+.13*Math.min(h,field[k])
      }
    }
  }
  for(const [n,scale] of [[36,1],[86,.5],[215,.23]]){
    for(let k=0;k<n;k++){
      const x=rng()*24,y=rng()*16
      const angle=(rng()-.5)*.38
      const length=scale*(1.58+3.38*rng()),width=scale*(.29+.72*rng())
      const height=(.058+.088*rng())*scale
      lip(x,y,length,width,height,angle)
      for(let sub=1;sub<=3;sub++){
        const t=(rng()-.27)*length
        lip(x+t,y+t*angle+(rng()-.5)*width*2.87,length*(.33+.47*rng()),
            width*(.19+.36*rng()),height*(.23+.36*rng()),angle+.23*(rng()-.5))
      }
    }
  }
  // RG carry the upward normal as slopes. B is elevation, A is the
  // local convexity, including the toe of each drift.
  const out=new Uint8ClampedArray(4*size*size)
  const at=(x,y)=>field[(x&mask)+(y&mask)*size]
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const k=i+j*size
    out[k*4]=128+127.5*(at(i-1,j)-at(i+1,j))/dx
    out[k*4+1]=128+127.5*(at(i,j-1)-at(i,j+1))/dy
    out[k*4+2]=field[k]*1275
    out[k*4+3]=128+1120*(field[k]-.25*(at(i-6,j)+at(i+6,j)+at(i,j-5)+at(i,j+5)))
  }
  return {data:new Uint8Array(out.buffer),size}
}
