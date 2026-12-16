import {clamp,ease,smooth} from './world.js'

// Draw between the last two physical poses. At 90 Hz (or even 120 Hz
// with a little clock jitter) drawing the latest tick produces alternating
// short and long steps. The simulation, timer and results stay at 120 Hz.
const step=1/120
const fields=['x','s','y','air','jump','speed','sink','yaw','boardYaw','slip',
  'turn','steer','brake','tuck','sprint','back','powder','snowDepth','carve','load','preload',
  'fold','grab','tweak','cork','stumble','absorb','rebound','glance','shoulderCheck','passGuard']

// Draw the inside arm in just before the other rider passes. Measure in
// each rider's own stance, including a skidding board. The wrists need a
// little lead time but should never react to someone directly behind.
function foldArm(p,q){
  const dx=q.x-p.x,ds=q.s-p.s
  let target=0
  if(Math.abs(dx)<4&&Math.abs(ds)<4&&!p.hit&&!q.hit&&!p.done&&!q.done){
    const c=Math.cos(p.boardYaw),s=Math.sin(p.boardYaw)
    const side=dx*c-ds*s,along=dx*s+ds*c
    const cross=q.speed*Math.sin(q.yaw-p.boardYaw)+p.speed*Math.sin(p.slip)
    const passing=q.speed*Math.cos(q.yaw-p.boardYaw)-p.speed*Math.cos(p.slip)
    const gap=Math.abs(side)+clamp(.12*cross*Math.sign(side),-.65,0)
    const lead=Math.abs(along)+clamp(.12*passing*Math.sign(along),-.8,0)
    target=Math.sign(side)*smooth(Math.abs(side)/.48)*smooth((2.2-gap)/.99)*
      smooth((1.65-lead)/1.14)*smooth((1.14-Math.abs(p.y-q.y))/.67)
  }
  p.passGuard=ease(p.passGuard,target,Math.abs(target)>Math.abs(p.passGuard)?19:10,step)
  if(Math.abs(p.passGuard)<.0001)p.passGuard=0
}

function keyboardTurn(p,direction,held){
  // Seat the new edge promptly, then deepen it as the heading catches up.
  // During a reversal, the same key needs much less pressure to start turning.
  const lead=.21+.6*direction*p.yaw+.09*held+Math.max(0,.2-held)
  const target=clamp(Math.max(lead,held-1.5),.1,1)
  // Preserve pivoting at walking speeds and full lock after a sustained hold.
  return direction*(1-(1-target)*clamp((p.speed-4)/6))
}

function motionPose(p){
  const prev={},pose={}
  function store(){
    for(const key of fields)prev[key]=p[key]
    prev.flip=p.flip
    prev.spin=p.spin
  }
  function sample(t){
    // Recovery, collision and the finish must appear in a single frame.
    if(p.done||Math.abs(p.x-prev.x)>.5||Math.abs(p.yaw-prev.yaw)>.15)return p
    Object.assign(pose,p)
    for(const key of fields)pose[key]=prev[key]+t*(p[key]-prev[key])
    pose.flip=p.flip?prev.flip+t*(p.flip-prev.flip):0
    pose.spin=p.spin?prev.spin+t*(p.spin-prev.spin):0
    return pose
  }
  return {store,sample}
}

export function motionClock(run,rival){
  const {p}=run,player=motionPose(p),other=rival&&motionPose(rival.body)
  let tapTurn=null,previousTurn=0
  let remainder=0,queued=false,tuckTap=false,valid=false,direction=0,held=0,tricks=0
  function reset(){
    remainder=direction=held=0
    valid=false
    pause()
  }
  // Drop taps waiting for a tick or a landing without reseating an edge
  // or discarding the two poses bracketing the last displayed frame.
  function pause(){
    queued=tuckTap=false
    previousTurn=tricks=0
    tapTurn=null
    run.clearJumpBuffer?.()
  }
  function advance(seconds,input){
    remainder+=seconds
    if(input.jump)queued=true
    if(input.tuck||input.pressTuck)tuckTap=true
    tricks|=input.tricks
    // A steering tap can fit inside one slow frame, or a fast frame
    // can sample the press without reaching a simulation tick.
    const axis=input.turn||0
    if(input.cancelTurn)tapTurn=null
    else if(input.turnTap)tapTurn=input.turnTap
    else if(axis){
      if(remainder>=step)tapTurn=null
      else if(axis*previousTurn<=0||tapTurn){
        tapTurn={axis,duration:step,progressive:input.progressiveTurn}
      }
    }
    previousTurn=axis
    const next=input.progressiveTurn?axis:0
    if(direction!==next){direction=next;held=0}
    if(remainder<step&&!valid)return p
    const pulse=tapTurn&&remainder>=step?tapTurn:null
    if(pulse)tapTurn=null
    const racing=!p.done
    const tap=input.pressTuck||tuckTap&&!input.tuck
    const tick=direction||tricks||tap||pulse?{...input}:input
    const duration=pulse?Math.max(1,Math.round(pulse.duration/step)):0
    let age=0
    while(remainder>=step){
      if(remainder<2*step){
        player.store()
        other?.store()
        valid=true
      }
      if(pulse){
        tick.turn=age<duration?pulse.axis:0
        tick.progressiveTurn=age<duration&&!!pulse.progressive
        if(tick.turn&&pulse.progressive)tick.turn=keyboardTurn(p,tick.turn,age*step)
        age++
      }else if(direction){
        tick.turn=keyboardTurn(p,direction,held)
        held=p.speed>4?held+step:0
      }
      // A brief tap may start and end between ticks.
      if(tricks)tick.tricks=tricks
      if(tuckTap&&!tick.tuck)tick.pressTuck=true
      // Read both skiers at the start of the same tick. Sampling the
      // rendered player here changes the rival's line with frame rate.
      if(rival&&!p.idle)rival.step(step,p)
      run.step(step,queued&&!tick.jump?{...tick,jump:true}:tick)
      if(rival&&!p.idle){
        foldArm(p,rival.body)
        foldArm(rival.body,p)
      }
      if(tricks){tick.tricks=0;tricks=0}
      if(tick.pressTuck)tick.pressTuck=false
      remainder-=step
      queued=tuckTap=false
      // Freeze the results and both poses on the crossing tick. A slow
      // frame can otherwise give the other skier several metres more.
      if(racing&&p.done){
        remainder=0
        valid=false
        if(rival)rival.draw(rival.body)
        return p
      }
    }
    const t=remainder/step
    if(rival)rival.draw(other.sample(t))
    return player.sample(t)
  }
  return {advance,reset,pause}
}
