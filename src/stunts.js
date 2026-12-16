// One pulse can start a flip, a spin and a grab together.
export const BACKFLIP=1, FRONTFLIP=2, LEFT_SPIN=4, RIGHT_SPIN=8, GRAB=16
export const braceWindow=.35,airSlip=.36
const cleanSlip=.19
const tau=2*Math.PI
const linkGrace=10/120,linkRemaining=.58
const flipTime=.61,spinTime=.48,grabTime=.32,release=.06
const reach=.19,unfold=.20,minTweak=.32,secondTap=.10
// Both the skeleton and the helmet light rotate about this local axis.
export function setFlipAxis(axis,cork=0){
  const tilt=-.32*cork
  return axis.set(Math.cos(tilt),Math.sin(tilt),0)
}
function ease(x){
  const t=Math.min(1,Math.max(0,x))
  return t*t*(3-2*t)
}

// Follow the same ballistic arc and fall line as the simulation. Sampling
// the landing only on a trick request keeps ordinary skiing inexpensive.
function airtime(p,world,vy,speed,checkLip=false){
  const vx=Math.sin(p.yaw)*speed,vs=Math.cos(p.yaw)*speed
  let lowAt=Infinity
  for(let i=1;i<=360;i++){
    const t=i/120,s=p.s+vs*t
    if(s>world.length)return 0
    const gap=p.y+t*(vy-4.905*t)-world.height(p.x+vx*t,s)
    if(gap<=0)return t
    // A long arc can skim a rising lip halfway through a rotation.
    // Allow low clearance only during the last .2s before touchdown.
    if(checkLip){
      if(t>=.35&&t<=.8&&gap<.62)lowAt=Math.min(lowAt,t)
      if(t-lowAt>.2)return 0
    }
  }
  return 3
}

export function stunts(p,world){
  let held=0,impactAt=-1,lastLanding=-10,lastScoredAt
  let lastMove,repeats
  let flip,spin,grab,failed,attempted
  let releasedAt=-1,braceAt=-1,initial=0
  function clearAbsorption(){
    p.absorbed=false
    p.absorb=p.rebound=0
  }
  function clearPrep(){
    p.pendingTricks=p.preload=p.preloadAt=0
    if(flip)flip.early=0
    if(spin)spin.early=0
  }
  function clear(){
    clearPrep()
    releasedAt=braceAt=-1
    p.absorbCue=''
    flip=spin=grab=null
    failed=attempted=false
    p.flip=p.spin=p.cork=p.grab=p.tweak=p.fold=0
    p.linkable=0
    p.touchdown=0
    p.unbalanced=false
    p.trickName=''
  }
  function reset(){
    held=0
    lastScoredAt=-Infinity
    p.trickScore=p.bestTrick=p.tricksLanded=p.lastTrick=0
    cancel()
  }
  function cancel(){
    clear()
    clearAbsorption()
    impactAt=-1;lastLanding=-10;p.legDrive=0
    p.trickAt=p.trickLandedAt=-1
    p.chain=p.stumble=p.trickUntil=0
    p.trickResult=''
  }
  function buttons(mask=0){
    const pressed=mask&~held
    held=mask
    if(p.absorbed){
      const t=p.time-p.trickLandedAt
      if(t>=.7||p.flight)clearAbsorption()
      else{
        p.absorb=(initial+(1-initial)*ease(t/.11))*ease((.31-t)/.2)
        p.rebound=ease((t-.12)/.24)*ease((.7-t)/.34)
      }
    }
    if(impactAt>=0){
      const age=p.time-impactAt
      p.stumble=ease(age/.096)*ease((.72-age)/.59)
      if(age>=.72)impactAt=-1
    }
    if(p.time-lastLanding>5+1e-8)p.chain=0
    // A second finger can add a grab or change direction while loading
    // the skis. A repeated tap here must never count as another rotation.
    let pending=p.pendingTricks
    if(pressed&(BACKFLIP|FRONTFLIP))pending&=~(BACKFLIP|FRONTFLIP)
    if(pressed&(LEFT_SPIN|RIGHT_SPIN))pending&=~(LEFT_SPIN|RIGHT_SPIN)
    return pressed|pending
  }
  function prepare(mask,vy,speed){
    const need=mask&(BACKFLIP|FRONTFLIP)?flipTime+release:
      mask&(LEFT_SPIN|RIGHT_SPIN)?spinTime+release:grabTime
    const age=p.pendingTricks?p.time-p.preloadAt:0
    // A valid takeoff is immediate. If the rising face would catch the
    // tails too soon, stay on the snow for at most 0.4 seconds.
    if(age>=.4-1e-8||airtime(p,world,vy,speed,true)>=need)return false
    if(!p.pendingTricks)p.preloadAt=p.time
    p.pendingTricks=mask
    p.preload=ease(age/.12)
    return true
  }
  function reject(text){
    p.notice=text;p.noticeT=.9
  }
  function turn(axis,dir,time,min,max){
    if(axis){
      // Each axis remembers only its own last tap. Reversing the
      // command cancels the request without unwinding the current turn.
      axis.early=0
      if(dir!==axis.dir)return axis
      if(axis.count-axis.turns>linkRemaining){
        if(!p.hit&&!p.unbalanced)axis.early=p.flight+linkGrace
        return axis
      }
    }
    if(!dir)return axis
    const count=(axis?.count||0)+1,from=axis?.turns||0
    const remaining=count-from
    if(time<release+min*remaining){reject('滞空时间不足');return axis}
    const duration=Math.min(max*remaining,time-release)
    // Join in mid-rotation. A cubic Hermite segment preserves both the
    // current orientation and angular velocity, stopping only on the last
    // turn. A fresh rotation starts from rest.
    const rate=axis?.rate||0
    return {start:p.flight,end:p.flight+duration,dir,count,from,min,max,early:0,
      turns:from,rate,tangent:rate*duration,compression:fold(axis)}
  }
  function fold(axis){
    if(!axis)return 0
    const closed=axis.compression||0
    const tuck=closed+(1-closed)*ease((p.flight-axis.start)/.17)
    return tuck*ease((axis.end-p.flight)/.2)
  }
  function progress(axis,u){
    const v=1-u
    return axis.from+(axis.count-axis.from)*u*u*(3-2*u)+axis.tangent*u*v*v
  }
  function angle(axis,positive,negative){
    if(!axis)return 0
    const duration=axis.end-axis.start
    const u=Math.min(1,(p.flight-axis.start)/duration),v=1-u
    const span=axis.count-axis.from
    axis.turns=progress(axis,u)
    axis.rate=v*(6*span*u+axis.tangent*(1-3*u))/duration
    const remaining=axis.count-axis.turns
    const room=p.touchdown-p.time-release
    if(!p.unbalanced&&remaining<=linkRemaining&&room>=axis.min*(1+remaining)){
      // Suppress flashes too short to act on, then keep the prompt right
      // up to the last tick when the key can be accepted.
      if(!axis.prompt){
        const soon=progress(axis,Math.min(1,u+.18/duration))
        axis.prompt=room-.18>=axis.min*(1+axis.count-soon)
      }
      if(axis.prompt)p.linkable|=axis.dir>0?positive:negative
    }
    return tau*axis.dir*axis.turns
  }
  function link(axis,keys){
    if(!axis?.early)return axis
    if(p.flight>axis.early+1e-8||p.unbalanced||p.hit)axis.early=0
    else if(p.linkable&keys){
      // Use the first safe pose, with exactly the angular velocity
      // and remaining flight of a tap on the following simulation tick.
      p.linkable&=~keys
      return turn(axis,axis.dir,p.touchdown-p.time,axis.min,axis.max)
    }
    return axis
  }
  function name(){
    const parts=[]
    if(flip)parts.push((flip.dir>0?'后空翻':'前空翻')+(flip.count===1?'':' × '+flip.count))
    if(spin)parts.push((spin.dir>0?'左转':'右转')+360*spin.count+'°')
    if(grab)parts.push(!grab.tweak?'抓板':p.board?'伸腿抓板':'剪刀抓板')
    return parts.join(' + ')
  }
  function hold(time){
    if(!grab){
      if(time<grabTime)return reject('来不及抓板')
      const start=p.flight,releaseAt=start+time-.025
      const end=Math.min(start+1.15,releaseAt)
      // Keep the glove on the edge through the whole extension. There
      // must be room to retract the leg, then let go before touchdown.
      const extended=Math.min(start+1.52,releaseAt)
      const last=Math.min(end,extended-minTweak)-unfold
      grab={start,end,extended,last}
    }else if(!grab.tweak&&p.flight-grab.start>=secondTap-1e-8&&p.flight<=grab.last&&!p.unbalanced){
      const start=Math.max(p.flight,grab.start+reach)
      const end=grab.extended-unfold
      if(end-start<minTweak)return
      grab.end=grab.extended
      grab.tweak={start,end,ramp:Math.min(.24,(end-start)*.39)}
    }
  }
  function request(mask,vy,speed){
    if(!mask)return
    const time=airtime(p,world,vy,speed)
    if(!time){reject('终点前来不及落地');return}
    const pitch=Number(!!(mask&BACKFLIP))-Number(!!(mask&FRONTFLIP))
    const yaw=Number(!!(mask&LEFT_SPIN))-Number(!!(mask&RIGHT_SPIN))
    if(mask&(BACKFLIP|FRONTFLIP))flip=turn(flip,pitch,time,flipTime,1.03)
    if(mask&(LEFT_SPIN|RIGHT_SPIN))spin=turn(spin,yaw,time,spinTime,.84)
    if(mask&GRAB)hold(time)
    if(!attempted&&(flip||spin||grab))p.trickAt=p.time
    attempted=!!(flip||spin||grab)
    if(attempted){
      p.touchdown=p.time+time-1/120
      p.trickName=name()
      p.trickUntil=0
    }
  }
  function inLine(){return Math.abs(p.slip)<cleanSlip&&p.brake<.24}
  // A fresh tuck late in a trick prepares the legs to absorb the
  // landing. Holding the accelerator throughout is still a normal jump.
  function brace(input){
    const left=p.touchdown-p.time
    const press=input.tuck||input.pressTuck
    const balanced=!p.unbalanced&&!input.brake&&!input.back
    const ready=left<=braceWindow+1e-8&&left>=-.01&&releasedAt>=0&&p.time-releasedAt>=.05-1e-8
    if(!press){
      if(releasedAt<0)releasedAt=p.time
    }else{
      if(ready&&balanced&&braceAt<0)braceAt=p.time
      releasedAt=-1
    }
    if(!balanced)braceAt=-1
    p.absorb=braceAt<0?0:.42*ease((p.time-braceAt)/.13)
    p.absorbCue=''
    if(failed||p.hit||left>.82)return
    // Wait for the board and the brake to settle after release. The
    // physical preload can survive a correction, but a held edge outside
    // the scoring tolerance should never light the accelerator.
    const steering=input.progressiveTurn?p.steer:input.turn||0
    if(input.brake)p.absorbCue='brake'
    else if(input.back)p.absorbCue='forward'
    else if(Math.abs(steering)*airSlip>=cleanSlip)p.absorbCue='center'
    // Steering decays before slip does. Slip may still be increasing
    // for a few ticks after the player has centred the stick.
    else if(!inLine()||Math.abs(p.steer)*airSlip>=cleanSlip)p.absorbCue='settle'
    else if(braceAt>=0)p.absorbCue='set'
    else if(press)p.absorbCue=left>.24?'release':''
    else if(!p.linkable)p.absorbCue=ready?'press':'wait'
  }
  function airborne(input,dt){
    if(p.absorbed)clearAbsorption()
    if(!attempted)return
    p.linkable=0
    p.unbalanced=failed||Math.abs(p.slip)>.34||p.brake>.72
    p.flip=angle(flip,BACKFLIP,FRONTFLIP)
    p.spin=angle(spin,LEFT_SPIN,RIGHT_SPIN)
    const offers=p.linkable
    flip=link(flip,BACKFLIP|FRONTFLIP)
    spin=link(spin,LEFT_SPIN|RIGHT_SPIN)
    if(offers!==p.linkable)p.trickName=name()
    if(grab){
      const age=p.flight-grab.start
      p.grab=ease((age-.04)/(reach-.04))*ease((grab.end-p.flight)/.18)
      if(grab.tweak){
        const {start,end,ramp}=grab.tweak
        p.tweak=ease((p.flight-start)/ramp)*ease((end-p.flight)/ramp)
      }else if(age>=secondTap-1e-8&&p.flight<=grab.last&&!p.unbalanced){
        if(grab.prompt||grab.last-p.flight>=.25){
          grab.prompt=true
          p.linkable|=GRAB
        }
      }
    }
    // The hips tip into the turn only while both rotations are loaded.
    // Waiting for the second takeoff input avoids a snap on late links.
    const tuck=fold(flip),twist=fold(spin)
    const lean=flip&&spin?flip.dir*spin.dir*tuck*twist:0
    p.cork+=(lean-p.cork)*(1-Math.exp(-24*dt))
    p.fold=Math.max(p.grab,tuck,twist,fold(grab))
    brace(input)
  }
  function hit(){
    if(attempted)failed=true
    if(p.absorbed)clearAbsorption()
    p.legDrive=0
  }
  function pump(){
    // Extend the legs on the ground after compression. A quick succession
    // of jumps leaves little time to load the skis again.
    const u=(p.time-p.trickLandedAt)/.8
    if(u>=1||!p.legDrive||p.brake>.2)return 0
    return p.legDrive*2.5*Math.sin(Math.PI*u)**2*(1-p.powder*.8)
  }
  function land(landing){
    if(!attempted)return
    const complete=p.flight>=Math.max(flip?.end||0,spin?.end||0,grab?.end||0)-.02
    const missed=!complete||p.unbalanced
    const aligned=inLine()
    p.absorbed=braceAt>=0&&!missed&&aligned
    if(p.absorbed)initial=p.absorb
    else clearAbsorption()
    const clean=aligned&&(landing<.92||p.absorbed)
    p.lastTrick=p.legDrive=0
    p.trickLandedAt=p.time
    if(missed){
      p.chain=0;lastLanding=-10
      p.speed*=.72;impactAt=p.time
      p.trickResult='落地失衡'
    }else{
      p.chain=Math.min(5,p.chain+1)
      const base=(flip?.count||0)*500+(spin?.count||0)*350+(grab?.tweak?340:grab?180:0)
      const parts=Number(!!flip)+Number(!!spin)+Number(!!grab)
      const reload=ease((p.time-lastLanding-p.flight)/1.8)
      if(clean)p.legDrive=reload*(2.25+.42*(parts-1)+(p.absorbed?.48:0))
      lastLanding=p.time
      const quality=p.absorbed?1.4:clean?1.2:1
      // Measure progress between scoring landings, including the flight.
      // Repeating a hop in place should not outscore a downhill combo.
      // Recovery breaks the chain but cannot move the previous landing.
      const distance=p.s-lastScoredAt
      lastScoredAt=p.s
      const full=base*(1+.2*(parts-1)+.1*(p.chain-1))*quality
      // A pair can open a chain. On further identical landings halve
      // the value each time, down to 1/8. Only apply the larger penalty.
      repeats=p.chain>1&&p.trickName===lastMove?Math.min(5,repeats+1):1
      lastMove=p.trickName
      const variety=2**Math.min(0,2-repeats)
      const progress=ease(distance/30)
      p.lastTrick=Math.max(10,Math.round(full*Math.min(variety,progress)/10)*10)
      p.trickScore+=p.lastTrick
      p.bestTrick=Math.max(p.bestTrick,p.lastTrick)
      p.tricksLanded++
      p.trickResult=(p.absorbed?'缓冲稳落  ':clean?'稳落  ':'')+p.trickName
      if(p.lastTrick<Math.round(full/10)*10)p.trickResult+=variety<progress?'  换个动作':'  落点较近'
    }
    if(!p.hit)p.noticeT=0
    p.trickUntil=p.time+1.65
    clear()
    return p.absorbed
  }
  return {reset,cancel,buttons,prepare,clearPrep,request,airborne,land,hit,pump}
}
