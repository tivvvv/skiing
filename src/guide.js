import {createRun,smooth} from './world.js'

// Where would we cross if we released the steering now? The actual edge,
// angular velocity and slip carry into the turn. Keep the rider's other
// controls and the run's 120 Hz steps, especially at sharp crests.
export function gateGuide(world){
  const probe=createRun(world),q=probe.p
  const hz=120,dt=1/hz,ground={}
  let last,takeoff
  function clear(){
    ground.time=undefined
    last=takeoff=null
  }
  // Horizontal speed and vertical velocity are private to the simulation.
  // Recreate them from the last observed ground tick. Inputs after takeoff
  // only change the edge on landing, so the path up to now must agree.
  function resumeFlight(p){
    const steps=Math.round((p.time-ground.time)*hz)
    if(!(steps>0&&steps<=3*hz))return false
    Object.assign(q,ground)
    for(let i=0;i<steps;i++)probe.step(dt,takeoff)
    return Math.abs(q.flight-p.flight)<1e-6&&Math.abs(q.y-p.y)<1e-6&&
      Math.abs(q.x-p.x)+Math.abs(q.s-p.s)<1e-6
  }
  return (p,input)=>{
    const gate=world.gates[p.passed]
    if(!gate||!input||p.idle||p.done||p.speed<4||p.hit>0||
       Math.abs(p.x-world.center(p.s))>world.width(p.s))return clear()
    if(p.flight>0){
      if(input.jump||ground.time===undefined)return clear()
      takeoff??={...input}
    }else{
      Object.assign(ground,p)
      takeoff=null
    }
    const held=last?.held,direction=Math.sign(input.turn||0)
    const tracking=last&&last.gate===gate&&p.time>=last.time&&last.board===p.board&&
      last.recoveries===p.recoveries
    const same=tracking&&last.direction===direction&&input.assist===held.assist&&
      input.brake===held.brake&&input.back===held.back&&input.tuck===held.tuck
    // A known crossing on an unchanged line is cheap to keep. Track a
    // held edge every physics tick once the gate enters the preview.
    if(same&&(p.flight?Math.abs(p.time-p.flight-last.launch)<.001:p.time<last.launch)){
      const far=last.crossing===null
      const ticks=direction?(far?4:1):(far?12:24)
      if(Math.round((p.time-last.time)*hz)<ticks)return last
    }

    probe.reset()
    if(p.flight&&!resumeFlight(p))return clear()
    Object.assign(q,p)
    // Look past the flight while there is still snow to turn on. Keep
    // that horizon when a change of line just avoids the lip, so the
    // target doesn't blink out. Always compute a fresh crossing.
    const extended=tracking&&last.crossing!==null
    let ticks=extended?3*hz:Math.round(hz*(2.1+.3*smooth((p.speed-16)/16)))
    const line=[]
    last={line,gate,time:p.time,board:p.board,recoveries:p.recoveries,direction,
      held:{...input,turn:0,jump:false},launch:p.flight?p.time-p.flight:Infinity,crossing:null}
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
