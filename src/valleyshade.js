import {morning,evening,moon} from './canopy.js'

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
  const pitch=4,width=208,height=Math.ceil((world.length+896)/pitch)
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
  cast(grid,width,height,pitch,morning,data,1)
  cast(grid,width,height,pitch,evening,data,2)
  cast(grid,width,height,pitch,moon,data,3)
  return installValley(world,data)
}

export function installValley(world,data){
  const pitch=4,width=208,height=data.length/(width*4)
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
  const field={width,height,data,shadowAt}
  relief.set(world.height,field)
  return field
}
