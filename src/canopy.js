// X, Y and Z offsets of the key light from its target. Snowfall and clear
// weather share the same direction. Map +Z to -s on the piste.
import {evening,moon} from './sunpath.js'
export {evening,moon}
export const morning=[-78,69,-42]

// Store ambient cover beneath the trunks in red. The remaining channels
// carry a filtered shadow of each crown for the three light directions.
// Near the player, detailed branch geometry takes over from this map.
// Keep the entire roaming area in a single atlas below 4096 rows.
export const canopyPitch=world=>world.explore?2:1
export function canopyCover(world,trunks){
  if(!trunks.length)return {width:1,height:1,data:new Uint8Array(4)}
  const pitch=canopyPitch(world)
  const width=world.explore?896:512,height=Math.ceil((world.length+384)/pitch)
  const data=new Uint8Array(width*height*4)
  function stamp(x,s,radius,channel,density){
    const cx=x/pitch+width*.5-.5,cy=(s+96)/pitch-.5
    radius=(radius+.24*(pitch-1))/pitch
    const x1=Math.min(width-1,Math.floor(cx+radius)),y1=Math.min(height-1,Math.floor(cy+radius))
    const x0=Math.max(0,Math.ceil(cx-radius)),inv=1/(radius*radius)
    for(let j=Math.max(0,Math.ceil(cy-radius));j<=y1;j++){
      const extent=1-(j-cy)*(j-cy)*inv
      let index=(j*width+x0)*4+channel
      for(let i=x0;i<=x1;i++,index+=4){
        const v=extent-(i-cx)*(i-cx)*inv
        if(v>0)data[index]=Math.max(data[index],density*v)
      }
    }
  }
  function cast(tree,light,channel){
    const {x,y,s,height:h,crown}=tree
    if(h<2.5)return
    const dx=-h*light[0]/light[1],ds=h*light[2]/light[1]
    const distance=Math.hypot(dx,ds)
    const ux=dx/distance,us=ds/distance
    const end=Math.ceil(1.45*distance)
    // At low sun the top can project across an entire bend. Trace the
    // height profile in short chords, interpolating the point on the tree
    // that occludes each metre of snow. A bank can cut the shadow short.
    let base=0
    for(let a=0;a<end;a+=8){
      const b=Math.min(end,a+8)
      const tip=b/distance+(world.height(x+b*ux,s+b*us)-y)/h
      const gradient=(tip-base)/(b-a)
      for(let r=a+.5;r<b;r++){
        const t=base+(r-a)*gradient
        if(t>=1)return
        if(t<0)continue
        const whorl=.88+.12*Math.cos(37*t+x)
        const radius=.94+crown*whorl*Math.min(1,.33+4*t)*(1-t*t)
        stamp(x+ux*r,s+us*r,radius,channel,(237-99*t*t)*(.53+.47*whorl))
      }
      base=tip
    }
  }
  for(const tree of trunks){
    // Cool broad sky occlusion below the canopy, with a tighter contact
    // shadow at the trunk. Both remain visible under overcast skies.
    stamp(tree.x,tree.s,.8+tree.crown*1.5,0,117)
    stamp(tree.x,tree.s,.91+tree.r*5,0,228)
    cast(tree,morning,1)
    cast(tree,evening,2)
    cast(tree,moon,3)
  }
  return {width,height,data}
}
