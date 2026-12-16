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
