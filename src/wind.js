// Air velocity in world metres per second. The positive course axis
// points towards negative Z, so the wind crosses and climbs the run.
function velocity(t,out){
  out.x=2.4+2.36*.53*Math.cos(.53*t)+.54*1.27*Math.cos(1.27*t+.58)
  out.z=.58+1.64*.41*Math.cos(.41*t-1.6)
}

// The snow volume wraps around the camera. Integrate the wind exactly
// so a pause, an orbital shot or a rewind cannot move a flake twice.
export function crosswind(t,offset,wind){
  offset.set(2.4*t+2.36*Math.sin(.53*t)+.54*Math.sin(1.27*t+.58),0,.58*t+1.64*Math.sin(.41*t-1.6))
  velocity(t,wind)
  wind.y=0
}

// Gusts reach neighbouring trees and flags a little apart. Evaluate
// their phase from position and time, independent of the visible pool.
export function mountainWind(t,weather,x,s,out){
  const local=t-.065*x+.016*s
  velocity(local,out)
  const curl=Math.sin(1.74*local-.061*s+.014*x)
  const scale=(weather===2?1:weather===3?.48:.64)*(1+.11*curl)
  out.x*=scale
  out.z=(out.z+.31*curl)*scale
  out.power=Math.min(1,Math.sqrt(out.x*out.x+out.z*out.z)/4.4)
  return out
}
