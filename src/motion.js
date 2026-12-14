import {clamp} from './world.js'

// Draw between the last two physical poses. At 90 Hz (or even 120 Hz
// with a little clock jitter) drawing the latest tick produces alternating
// short and long steps. The simulation, timer and results stay at 120 Hz.
const step=1/120
const fields=['x','s','y','air','jump','speed','sink','yaw','boardYaw','slip',
  'turn','steer','brake','tuck','back','powder','snowDepth','carve','load']

function powderTurn(p,direction,held){
  // Seat the new edge promptly, then deepen it as the heading catches up.
  // During a reversal, the same key needs much less pressure to start turning.
  const lead=.21+.6*direction*p.yaw+.09*held+Math.max(0,.2-held)
  const target=clamp(Math.max(lead,held-1.5),.1,1)
  // Preserve pivoting at walking speeds and full lock after a sustained hold.
  return direction*(1-(1-target)*clamp((p.speed-4)/6))
}

export function motionClock(run){
  const {p}=run,prev={},pose={}
  let remainder=0,queued=false,valid=false,direction=0,held=0
  function reset(){
    remainder=direction=held=0
    valid=false
    pause()
  }
  // Drop taps waiting for a tick or a landing without reseating an edge
  // or discarding the two poses bracketing the last displayed frame.
  function pause(){queued=false;run.clearJumpBuffer?.()}
  function advance(seconds,input){
    remainder+=seconds
    if(input.jump)queued=true
    const next=input.progressiveTurn?input.turn:0
    if(direction!==next){direction=next;held=0}
    if(remainder<step&&!valid)return p
    const tick=direction?{...input}:input
    while(remainder>=step){
      if(remainder<2*step){
        for(const key of fields)prev[key]=p[key]
        valid=true
      }
      if(direction){
        tick.turn=powderTurn(p,direction,held)
        held=p.speed>4?held+step:0
      }
      // A brief tap may start and end between ticks.
      run.step(step,queued&&!tick.jump?{...tick,jump:true}:tick)
      remainder-=step
      queued=false
    }
    // Recovery, collision and the finish must appear in a single frame.
    if(p.done||Math.abs(p.x-prev.x)>.5||Math.abs(p.yaw-prev.yaw)>.15)return p
    const t=remainder/step
    Object.assign(pose,p)
    for(const key of fields)pose[key]=prev[key]+t*(p[key]-prev[key])
    return pose
  }
  return {advance,reset,pause}
}
