// The DOM stays at native resolution. Only the WebGL drawing buffer changes.
// Observe entire runs, including sections that are heavier than the start.
export function resolution(width,height,dpr,quality){
  const area=Math.max(1,width*height)
  const budget=pixels=>Math.sqrt(pixels/area)
  if(quality===1)return {ratio:Math.min(.85,budget(1800000))}
  if(quality===2)return {ratio:Math.min(dpr,2.25)}

  const max=Math.min(dpr,2,budget(4600000))
  const min=Math.min(max,.78,budget(1250000))
  let ratio=max,elapsed=0,frames=0,misses=0,stable=0,cooldown=0
  function sample(ms){
    if(ms<=0||ms>200)return ratio
    frames++
    elapsed+=ms
    if(ms>24)misses++
    if(elapsed<1800)return ratio
    const mean=elapsed/frames
    if(misses>frames*.22||mean>24){
      // Drop quickly under sustained load. A single stutter never triggers it.
      ratio=Math.max(min,ratio*(mean>37?.72:.84))
      cooldown=stable>0?10:4
      stable=0
    }else if(mean<17.6&&misses<frames*.045){
      if(cooldown>0)cooldown--
      else if(ratio<max&&++stable>=3){
        // Recover detail gradually after leaving a dense section.
        ratio=ratio*1.16>=max?max:ratio*1.13
        stable=1
      }
    }else stable=0
    frames=elapsed=misses=0
    return ratio
  }
  return {ratio,sample}
}
