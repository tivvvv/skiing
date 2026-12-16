import {createRun,smooth} from './world.js'

// Teach the timing on the first approach. At cruising speed the prompt
// leaves roughly a quarter second to react before the best part of the lip.
export function firstJump(world,p,meter){
  const {first,lead}=world.takeoff
  const remaining=first-lead-p.s
  if(remaining< -3||remaining>55||p.flight||p.tricksLanded||p.hit||p.brake>.1||p.back>.1)return
  const pace=p.speed*Math.cos(p.yaw)
  if(pace<16||remaining>1.25*pace||Math.abs(p.steer)>.18||
     Math.abs(p.x-world.center(p.s))>6.5)return
  // Express both ends of the timing strip in metres. The cursor enters
  // the green section at the same instant the buffered input is invited.
  if(meter){
    const length=1.25*pace+3
    meter.left=(remaining+3)/length
    meter.target=(.4*pace+3)/length
  }
  return remaining>.4*pace?'approach':'launch'
}

// Where would we cross if we released the steering now? The actual edge,
// angular velocity and slip carry into the turn. Keep the rider's other
// controls and the run's 120 Hz steps, especially at sharp crests.
export function gateGuide(world){
  const probe=createRun(world),q=probe.p
  const hz=120,dt=1/hz
  let last,trackedGround=false
  function clear(){
    trackedGround=false
    last=null
  }
  return (p,input)=>{
    const gate=world.gates[p.passed]
    if(!gate||!input||p.idle||p.done||p.speed<4||p.hit>0||
       Math.abs(p.x-world.center(p.s))>world.width(p.s))return clear()
    // Manual jumps and new tricks can change the trajectory. For a
    // natural crest, copy the live velocities below. Replaying raw key
    // input misses the progressive edge applied on each physics tick.
    if(p.flight){
      if(!trackedGround||!p.naturalFlight||input.jump||input.tricks)return clear()
    }else trackedGround=true
    const held=last?.held,direction=Math.sign(input.turn||0)
    const tracking=last&&last.gate===gate&&p.time>=last.time&&last.board===p.board&&
      last.recoveries===p.recoveries
    // A completed tap leaves the steering axis centred. Its change of
    // heading still invalidates the cached coasting line.
    const same=tracking&&!input.turnTap&&!held.turnTap&&last.pending===p.pendingTricks&&
      last.direction===direction&&input.assist===held.assist&&
      input.brake===held.brake&&input.back===held.back&&input.tuck===held.tuck&&input.sprint===held.sprint
    // A known crossing on an unchanged line is cheap to keep. Track a
    // held edge every physics tick once the gate enters the preview.
    if(same&&(p.flight?Math.abs(p.time-p.flight-last.launch)<.001:p.time<last.launch)){
      const far=last.crossing===null
      const ticks=direction?(far?4:1):(far?12:24)
      if(Math.round((p.time-last.time)*hz)<ticks)return last
    }

    probe.reset()
    Object.assign(q,p)
    // Look past the flight while there is still snow to turn on. Keep
    // that horizon when a change of line just avoids the lip, so the
    // target doesn't blink out. Always compute a fresh crossing.
    const extended=tracking&&last.crossing!==null
    let ticks=extended?3*hz:Math.round(hz*(2.1+.3*smooth((p.speed-16)/16)))
    const line=[]
    last={line,gate,time:p.time,board:p.board,recoveries:p.recoveries,direction,pending:p.pendingTricks,
      held:{...input,turn:0,jump:false,tricks:0},launch:p.flight?p.time-p.flight:Infinity,crossing:null}
    for(let i=1;i<=ticks;i++){
      const x=q.x,s=q.s,flying=q.flight>0
      probe.step(dt,last.held)
      // Trees and buildings outside the piste are not part of the copy.
      if(Math.abs(q.x-world.center(q.s))>world.width(q.s)||q.speed<1)break
      if(q.flight>0){
        ticks=3*hz
        if(!flying){
          if(last.launch===Infinity)last.launch=q.time-q.flight
          if(s>p.s&&line.at(-1)?.s!==s)line.push({x,s})
        }
      }
      // The segment ending at this point was flown. Include the precise
      // takeoff and touchdown even between the 10 Hz map samples.
      if(q.s>=gate.s){
        last.crossing=x+(q.x-x)*(gate.s-s)/(q.s-s)
        const end={x:last.crossing,s:gate.s}
        if(flying||q.flight)end.air=true
        line.push(end)
        break
      }
      if(i%12===0||flying&&!q.flight||i===ticks){
        const point={x:q.x,s:q.s}
        if(flying||q.flight)point.air=true
        line.push(point)
      }
    }
    return last
  }
}
