import {random,smooth} from './world.js'

// Elongated blocks fracture at slightly different depths. Store the
// surface slopes, cavity and frost as separate channels so they filter
// together and the same joints can catch light from either side.
export function glacierRelief(){
  const size=512,mask=size-1,columns=13,rows=4
  const field=new Float32Array(size*size)
  const bytes=new Uint8ClampedArray(field.length*4)
  const seed=random(46287)
  const grid=Float32Array.from({length:128*128},()=>seed()-.5)
  function noise(u,v,w,h){
    const x=u*w,y=v*h,i=Math.floor(x),j=Math.floor(y)
    const a=(j&(h-1))*128,b=((j+1)&(h-1))*128
    const l=i&(w-1),r=(i+1)&(w-1),s=x-i,t=y-j
    return (grid[a+l]*(1-s)+grid[a+r]*s)*(1-t)+(grid[b+l]*(1-s)+grid[b+r]*s)*t
  }
  // Repeat a ring of neighbours outside the tile to close the joints
  // across its edges. The two closest sites also set the width of a rift.
  const sites=Array.from({length:columns*rows},()=>({
    x:.16+.68*seed(),y:.16+.68*seed(),depth:seed(),tilt:seed()-.5
  }))
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const u=i/size,v=j/size,k=j*size+i
    const drift=noise(u,v,4,4),split=noise(u,v,16,8)
    const chips=noise(u,v,64,32),dust=noise(u,v,128,128)
    const x=u*columns+.67*drift+.14*split+.037*chips+.017*dust
    const y=v*rows+.29*split+.085*chips+.026*dust
    const a=Math.floor(x),b=Math.floor(y)
    let d=10,next=10,first,second,dx=0,other=0
    for(let t=b-1;t<=b+1;t++)for(let s=a-1;s<=a+1;s++){
      const m=sites[(s+columns)%columns+columns*((t+rows)%rows)]
      const du=x-s-m.x,dv=y-t-m.y
      const r=du*du+dv*dv
      if(r<d){
        next=d;second=first;other=dx
        d=r;first=m;dx=du
      }else if(r<next){
        next=r;second=m;other=du
      }
    }
    const gap=Math.sqrt(next)-Math.sqrt(d)
    // Favour long vertical rifts. Let the transverse joints die away as
    // the neighbouring blocks press together, leaving some in the frost.
    const open=smooth(Math.abs(dx-other)+split-.17)
    const depth=.21+.64*first.depth*second.depth+.39*open+.27*chips
    const cavity=1-smooth(gap/(.23*depth+.035))
    const rim=smooth(gap/.081)*(1-smooth((gap-.09)/.21))
    const edge=first.depth-second.depth
    const frost=smooth(.46+.61*edge+.82*chips+.71*dust)
    field[k]=.14*first.depth+first.tilt*dx*.19+.055*chips+.016*dust
      -.58*cavity*depth+.16*rim*frost
    bytes[k*4+2]=255*(cavity*depth+.16*(1-first.depth))
    bytes[k*4+3]=255*rim*frost*(.71+.29*open)
  }
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    // Filter across each slope before the narrow specular lobe is applied.
    const a=((j-1)&mask)*size,b=j*size,c=((j+1)&mask)*size
    const l=(i-1)&mask,r=(i+1)&mask,k=b+i
    const x=field[a+l]-field[a+r]+2*(field[b+l]-field[b+r])+field[c+l]-field[c+r]
    const y=field[a+l]-field[c+l]+2*(field[a+i]-field[c+i])+field[a+r]-field[c+r]
    bytes[k*4]=128+82*x
    bytes[k*4+1]=128+56*y
  }
  return {data:new Uint8Array(bytes.buffer),size}
}
