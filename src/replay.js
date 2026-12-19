import {createHistory} from './history.js'
import {pitchSpeed} from './obstacles.js'
import {clamp,smooth} from './world.js'

const duration=8
const fields=['x','s','y','yaw','boardYaw','speed','air','jump','pitchSpeed','load','slip','turn',
  'steer','carve','snowDepth','powder','sink','tuck','sprint','back','brake','flow','transition',
  'preload','fold','grab','tweak','cork','stumble','absorb','rebound','glance','shoulderCheck','passGuard']
const allocate=()=>({})

// Store the poses actually shown by the renderer, including its interpolation
// between simulation ticks. Older poses prime the rolling tracks on a seek.
export function createReplay(){
  const frames=createHistory(duration+8)
  function record(t,p,transition,flow){
    const frame=frames.add(t,allocate)
    Object.assign(frame,p)
    frame.pitchSpeed=pitchSpeed(p)
    frame.transition=transition
    frame.flow=flow
    frame.at=t
  }
  function end(){return frames.time(frames.length-1)}
  function start(){return Math.max(frames.time(0),end()-duration)}
  function heading(time){
    const t=clamp(time,frames.time(0),end())
    const i=frames.find(t)
    const a=frames.at(i),b=frames.at(Math.min(i+1,frames.length-1))
    return a===b?a.yaw:a.yaw+(b.yaw-a.yaw)*(t-a.at)/(b.at-a.at)
  }
  function sample(time){
    if(!frames.length)return
    const t=clamp(time,start(),end()),i=frames.find(t)
    const a=frames.at(i),b=frames.at(Math.min(i+1,frames.length-1))
    // Replay a glancing impact continuously. Never draw a line through a
    // solid if resolving an overlap displaced the rider beyond one step.
    const cut=b.hit>a.hit+.5&&Math.hypot(b.x-a.x,b.s-a.s)>Math.max(a.speed,b.speed)*(b.at-a.at)+.1
    const u=b===a||cut?0:(t-a.at)/(b.at-a.at)
    const p={...a,at:t,riderTime:cut?a.at:t}
    if(u)for(const key of fields)p[key]=a[key]+u*(b[key]-a[key])
    // Keep the discrete race clock intact. Smooth the running herd and
    // its close-up camera together between recorded frames.
    if(a.encounter)p.herdTime=a.time+u*(b.time-a.time)
    if(u&&a.skiStance!=null&&b.skiStance!=null)p.skiStance=a.skiStance+u*(b.skiStance-a.skiStance)
    // Drive the mesh continuously between recorded simulation ticks,
    // keeping HUD time and the original contact event discrete.
    if(u&&(a.netTouch||b.netTouch)){
      p.netTime=a.time+u*(b.time-a.time)
      if(b.netTouch&&p.netTime>=b.netTouch.at)p.netTouch=b.netTouch
    }
    // Completed turns return to zero. Never interpolate a full reverse
    // revolution when a frame straddles touchdown.
    if(u)for(const key of ['flip','spin']){
      const angle=a[key]||0,delta=(b[key]||0)-angle
      p[key]=angle+u*Math.atan2(Math.sin(delta),Math.cos(delta))
    }
    // A centred shutter-independent pan is the same whether we approach
    // this frame from the front or the back, or scrub directly to it.
    // A triangular window spreads a sudden deflection across the shot.
    // Sparse taps made the same impact kick the camera several times.
    let pan=0
    for(let i=-24;i<=24;i++)pan+=heading(t+i/60)*(25-Math.abs(i))
    p.pan=pan/625
    const span=end()-start()
    p.orbit=span>0?(2*smooth((t-start())/span)-1)*clamp(span/6):0
    return p
  }
  return {record,sample,frames,clear:frames.clear,
    get start(){return frames.length?start():0},
    get end(){return frames.length?end():0}}
}
