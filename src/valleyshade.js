import {morning,evening,moon} from './canopy.js'
import {moraine} from './moraine.js'

// The open bowl catches lower, more lateral light than the tree-lined pistes.
export const sunrise=[-90,43,-29]

// Sweep a height field towards the lee of the mountain. Carry the highest
// intervening point along the projected sun ray, including fractional steps
// across rows. This includes occluders well outside the dynamic shadow map.
function cast(grid,width,rows,pitch,light,data,channel){
  const [x,y,z]=light,major=Math.max(Math.abs(x),Math.abs(z))
  const along=Math.abs(x)>Math.abs(z)
  const lines=along?width:rows,count=along?rows:width
  const sign=along?Math.sign(x):-Math.sign(z)
  const step=along?-z/major:x/major,inc=Math.sign(step)
  const ratio=Math.abs(step),drop=y*pitch/major
  const cache=new Float32Array(count).fill(-1e6)
  for(let i=0;i<lines;i++){
    const line=sign>0?lines-1-i:i
    for(let j=0;j<count;j++){
      const k=inc>0?j:count-1-j
      const at=along?line+k*width:line*width+k
      const next=cache[k+inc]??cache[k]
      const shadow=cache[k]*(1-ratio)+next*ratio-drop
      const value=grid[at]
      cache[k]=Math.max(shadow,value)
      const a=Math.min(1,Math.max(0,(shadow-value-.5)/(pitch*1.15)))
      data[4*at+channel]=Math.round(229*a*a*(3-2*a))
    }
  }
}

// Reuse the shadow texture layout of the forest. The three directional
// channels share a fourth, independent term for skylight in hollows.
const relief=new WeakMap()
export function valleyCover(world){
  if(relief.has(world.height))return relief.get(world.height)
  const pitch=4,width=world.freeride?384:208,height=Math.ceil((world.length+896)/pitch)
  const grid=new Float32Array(width*height),data=new Uint8Array(width*height*4)
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    grid[i+j*width]=world.height((i+.5-width*.5)*pitch,(j+.5)*pitch-96)
  }
  for(let j=21;j<height-21;j++)for(let i=21;i<width-21;i++){
    const k=j*width+i
    let bowl=0
    for(const n of [2,7,21]){
      const diff=grid[k-n]+grid[k+n]+grid[k-n*width]+grid[k+n*width]-4*grid[k]
      bowl+=Math.min(.9,Math.max(-.24,diff/(2*n*pitch)))
    }
    data[4*k]=Math.min(131,Math.max(0,20+79*bowl))
  }
  const rocks=world.freeride?moraine(world):[]
  // Deposit the crown of each rock in the same grid that casts the
  // shadows. An extra soft ring anchors its foot in the surrounding snow.
  for(const {x,s,w,d,y,h,slope,across,angle,bank} of rocks){
    const col=x/pitch+width*.5-.5,row=(s+96)/pitch-.5
    const a=Math.cos(angle),b=Math.sin(angle)
    const reach=(Math.max(w,d)+5)/pitch
    for(let j=Math.ceil(row-reach);j<=row+reach;j++)for(let i=Math.ceil(col-reach);i<=col+reach;i++){
      // Rotate back to the local fault. Dip the upper ramp in the same
      // direction as the visible ledge, with a little extra contact shade.
      const dx=pitch*(i-col),ds=pitch*(j-row)
      const side=a*dx-b*ds,along=-b*dx-a*ds
      const r=(side/(w+5))**2+(along/(d+5))**2
      if(r>=1)continue
      const k=j*width+i
      data[k*4]=Math.max(data[k*4],183*(1-r))
      const u=side/w*bank,q=along/d
      const crest=Math.min(.86+.19*q+.33*u,.98-(u-.16)**2-q*q)
      grid[k]=Math.max(grid[k],y+ds*slope+dx*across+h*crest)
    }
  }
  cast(grid,width,height,pitch,world.freeride?sunrise:morning,data,1)
  cast(grid,width,height,pitch,evening,data,2)
  cast(grid,width,height,pitch,moon,data,3)
  function shadowAt(x,s,weather){
    const u=x/pitch+width*.5-.5,v=(s+96)/pitch-.5
    const i=Math.floor(u),j=Math.floor(v)
    if(i<0||i>=width-1||j<0||j>=height-1)return 0
    const k=4*(j*width+i)+(weather===1?2:weather===3?3:1)
    const row=k+width*4
    const a=data[k]+(u-i)*(data[k+4]-data[k])
    const b=data[row]+(u-i)*(data[row+4]-data[row])
    return (a+(v-j)*(b-a))*(weather===2?.26:.93)/255
  }
  const field={width,height,data,rocks,shadowAt}
  relief.set(world.height,field)
  return field
}
