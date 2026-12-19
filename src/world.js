import {flanks} from './foothills.js'
import {obstacleField} from './obstacles.js'
import {boardPhase,boardPress} from './push.js'
import {airSlip,stunts} from './stunts.js'
// Metres, seconds, +Y up. Distance s is measured along world -Z.
export const routes = [
  {name:'云海之脊',opponent:'王宇轩',slug:'CLOUD RIDGE',length:2160,grade:.299, seed:31, width:21, bend:1, level:'中级', altitude:3260, sky:.592},
  {name:'冰瀑之巅',opponent:'高润丁',slug:'ICEFALL',length:2880,grade:.388,seed:129,width:16,bend:1.23,level:'高级',altitude:3798,sky:.665},
]
export const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v))
export const smooth=v=>{v=clamp(v);return v*v*(3-2*v)}
export const ease=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt))
export function random(seed){
  return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
}
const {sin,cos,abs}=Math
const objectNames={lift:'缆车立柱',lodge:'木屋',net:'防护网',tree:'树干',rock:'岩壁',bridge:'桥墩',ice:'冰壁',tower:'塔柱',sign:'指路牌'}
export const gateHeight=2.74
export const takeoff={first:175,spacing:270,lead:7.64,post:4.2,offset:k=>sin(k*7.53)*7}
// Earlier launch marks leave more time to turn on the runout of
// these three crests. The slope profile and pop impulse stay the same.
const icefallLeads={715:10.64,1255:10.64,2605:13}
export function launchLead(world,crest){
  return world.index===1?icefallLeads[crest]??takeoff.lead:takeoff.lead
}
export function course(index=0){
  const route=routes[index]
  const {bend,grade,length}=route
  const icefall=index===1,phase=icefall?2:0
  function center(s){
    const f=s*0.0145+phase
    return smooth((s-15)/135)*bend*(21*sin(f-1.15)+16*sin(f*.52)+6*sin(f*1.87+1)+5*cos(f*.37))
  }
  function width(s){return route.width+2.3*sin(s*.015)+1.5*sin(s*.04)+smooth((s-length+120)/90)*10}
  function base(s){
    return -grade*s-5.8*Math.tanh(s/20)+3.45*sin(s*.024)+1.05*sin(s*.051)+2.1*sin(s*.013)
      + (icefall?(.55*sin(.13*s)+.3*sin(.19*s))*smooth((s-50)/65):0)
  }
  function bed(x,s,carved,sample){
    const u=x-center(s), a=abs(u), w=width(s)
    const verge=smooth((a-w+5)*.084)
    const m=Math.max(0,a-w-3)
    // Carved piste with wind lips, sheltered powder, natural bowls and rolling ridgelines.
    const side=(u<0?-1:1), ridge=Math.max(0,m-12)
    const slope=.23+.19*sin(.013*s+side*2.3)+.085*cos(s*.031+side)+.13*sin(m*.026+s*.01)
    const rough=sin(x*.31+s*.19)*cos(.112*s-x*.181)+.46*sin(s*.51+x*.33)+.24*cos(.87*s-x*.41)
    const turns = smooth((s-15)/90)
    let h=base(s) + .18*sin(x*.18+s*.058)+.085*cos(x*.36+s*.107)+.025*rough
      + (u*0.036*sin(s*.035)+.0006*u*u*clamp(1-a/85))*turns
      + .18*verge*(rough+cos(.7*x-.34*s)) + .73*verge
      + smooth(m/27)*(1.95*sin(s*.055+x*.092)+1.3*sin(x*.15)*cos(s*.137))
      + ridge*slope*smooth(ridge/50)*(1-smooth((ridge-92)/195))
      + smooth(ridge/60)*(sin(.092*s+side*.16*m)*3.8+cos(.063*s-.093*x)*4)
      - 34*smooth((ridge-180)/144)
    // Natural takeoffs repeated down the run; soft landing transitions.
    if (s>115 && s<length-80){
      const k=Math.round((s-takeoff.first)/takeoff.spacing)
      const d=s-takeoff.first-k*takeoff.spacing
      if(d>-18 && d<13){
        const jumpX=takeoff.offset(k)
        h+=1.8*smooth((d+18)/18)*smooth((13-d)/13)*smooth((8-abs(u-jumpX))/5)
      }
    }
    return carved?h+flanks(index,x,s,u,a-w,sample):h
  }
  const pisteBed=(x,s)=>bed(x,s,false)
  const height=(x,s,sample)=>bed(x,s,true,sample)
  const gates=[]
  for(let s=80,i=0;s<length-60;s+=110,i++){
    const x=center(s)+sin(i*2.56+.42)*width(s)*.39
    gates.push({x,s,r:icefall?5:7})
  }
  // Use the actual flag lines closest to each third of the descent.
  const splits=[length/3,2*length/3].map(at=>gates.reduce((best,g)=>
    abs(g.s-at)<abs(best.s-at)?g:best).s)
  const drop=Math.round(height(0,0)-height(center(length),length))
  return {...route,center,width,base,height,pisteBed,drop,gates,splits,index,takeoff}
}
// Local unconsolidated snow, before the skier's load and planing lift.
function loose(x,s,coverage){return coverage*(.63+.16*sin(s*.123+x*.18)+.095*cos(x*.32))}

// On a bank the shortest route back may point uphill. Use the local
// fall line to open that traverse just enough to start sliding again.
function restartHeading(height,x,s,heading){
  const down=(height(x,s-1.1)-height(x,s+1.1))/2.2
  const across=(height(x-1.1,s)-height(x+1.1,s))/2.2
  const grade=down*cos(heading)+across*sin(heading)
  if(grade>=.17)return heading
  const fall=clamp(Math.atan2(across,down),Math.min(0,heading),Math.max(0,heading))
  const gain=down*cos(fall)+across*sin(fall)-grade
  return heading+(fall-heading)*smooth(gain/.1)*smooth((.17-grade)/.19)
}

export function createRun(world,obstacles=[]){
  const {center,height,width,length,gates,explore}=world
  const p={}
  const jumpImpulse=4.7,minJumpSpeed=1.8
  let safe=0
  let jumpHeld=false,jumpUntil=0
  const solids=obstacleField(obstacles)
  const tricks=stunts(p,world)
  function clearJumpBuffer(){jumpUntil=0;tricks.clearPrep()}
  function approachingLip(u){
    if(explore)return world.jumps.some(lip=>lip.s-p.s>9&&lip.s-p.s<27&&abs(p.x-lip.x)<15)
    if(!world.takeoff)return false
    const k=Math.round((p.s-takeoff.first)/takeoff.spacing)
    const crest=takeoff.first+k*takeoff.spacing
    const ahead=crest-p.s
    // On the upper launch face preserve the skier's exact timing.
    // This cutoff follows the slope, independent of early paint marks.
    return k>=0&&crest<length-80&&ahead>takeoff.lead+3&&ahead<27&&abs(u-takeoff.offset(k))<8
  }
  function reset(){
    tricks.reset()
    Object.assign(p,{x:0,s:0,y:height(0,0),yaw:0,speed:0,jump:0,air:0,steer:0,tuck:0,sprint:0,back:0,brake:0,pole:0,
      edge:1,turn:0,carve:0,slip:0,boardYaw:0,glance:0,shoulderCheck:0,passGuard:0,
      load:1,powder:0,snowDepth:0,sink:0,ice:0,runout:0,
      tracking:null,joined:0,encounter:null,
      idle:true,time:0,impact:0,hit:0,collision:null,stalled:0,passed:0,hits:0,bestSpeed:0,flight:0,maxAir:0,
      streak:0,bestStreak:0,gateAt:-2,miss:0,splits:[],netTouch:null,
      carveMetres:0,carving:0,arcMetres:0,lastArc:0,longestArc:0,recoveries:0,done:false,notice:'',noticeT:0})
    safe=p.vy=p.airSpeed=0;solids.reset()
    jumpHeld=p.naturalFlight=false;clearJumpBuffer()
    return p
  }
  function notice(msg){p.notice=msg;p.noticeT=1.35}
  function recover(msg='已回到雪道'){
    tricks.cancel()
    p.recoveries++
    p.gateAt=-2
    p.collision=p.netTouch=null
    p.hit=p.impact=p.passGuard=p.sprint=p.runout=0
    const lane=explore?world.lane(p.x,p.s):1
    const path=explore?s=>world.trails(s)[lane]:center
    p.x=path(p.s);p.y=height(p.x,p.s)
    p.ice=iceCover()
    p.tracking=null
    p.yaw=Math.atan((path(p.s+4)-p.x)/4)
    p.boardYaw=p.yaw;p.speed=4;p.load=1;p.edge=1
    p.powder=p.snowDepth=p.sink=p.slip=p.carve=p.pole=p.stalled=0
    p.carving=p.arcMetres=p.lastArc=0
    p.air=p.jump=p.steer=p.turn=p.vy=p.airSpeed=p.flight=0;p.naturalFlight=false
    solids.reset();clearJumpBuffer();safe=1;notice(msg)
  }
  function iceCover(){
    return explore?smooth((1.06-world.lakeRadius(p.x,p.s))/.2):0
  }
  function step(dt,input){
    if(p.done||p.idle||dt<=0)return
    // Keep both velocity components on the pose so a coasting forecast
    // can continue a flight from the exact physical tick.
    let ground=!p.flight
    p.time+=dt;p.noticeT-=dt;safe-=dt
    p.hit=Math.max(0,p.hit-dt*1.9); p.impact=Math.max(0,p.impact-dt*3.2)
    if(!p.hit)p.collision=null
    if(p.netTouch&&p.time-p.netTouch.at>2)p.netTouch=null
    const u=p.x-center(p.s),w=width(p.s)
    const offset=explore?world.trail(p.x,p.s):u
    const ice=p.ice=iceCover()
    const snow=explore?((1-ice)*.72*smooth((abs(offset)-10)/15)):smooth((abs(u)-w*.76)/(w*.38))
    p.powder=ease(p.powder,snow,9,dt)
    // Use the remaining stopping distance, not a fixed braking line.
    // Slow arrivals stay in control while a sprint needs a longer runout.
    const remaining=length-p.s
    const demandStop=explore?(p.speed*p.speed-1)/(2*Math.max(.05,remaining)):0
    const runout=p.runout=smooth((demandStop-3.1)/2.6)
    // Sprint holds a tuck, including across a crest. Leave the actual W button
    // independent so landing preparation still needs a fresh press.
    const forward=(input.tuck||input.sprint)&&!input.brake&&!input.back&&runout<.18
    const sprint=forward&&input.sprint&&ground&&!p.hit&&!p.stumble
    p.sprint=ease(p.sprint,sprint?1:0,8,dt)
    p.brake=ease(p.brake,input.brake?1:runout,8,dt)
    p.tuck=ease(p.tuck,forward?1:0,6,dt)
    p.back=ease(p.back,input.back?1:0,6,dt)
    // Finish each pole stroke as the skis accelerate out of push-off speed.
    if(!p.board&&ground&&!input.brake&&!input.back&&(p.pole>0||(forward&&p.speed<7))){
      p.pole+=dt/.8
      if(p.pole>=1)p.pole=0
    }else p.pole=0
    // Rearward pressure and a wider board keep the nose up in soft snow.
    p.snowDepth=(1-ice)*loose(p.x,p.s,p.powder)
    const planing=1/(1+.045*p.speed+.0041*p.speed*p.speed)
    const support=p.board?.32+.18/(1+.006*p.speed*p.speed):.85
    const pressure=clamp(1+.13*(p.load-1)+.12*p.tuck-.32*p.back,.58,1.27)
    const sink=p.snowDepth*planing*support*pressure
    p.sink=Math.min(p.snowDepth,ease(p.sink,ground?sink:0,ground?7:22,dt))
    const turn=clamp(input.turn||0,-1,1)
    // Release pressure on the old edge before loading the opposite one.
    // A continuous path follower uses a softer filter on its corrections.
    const active=input.smoothSteering?0:smooth((p.speed-18)/12)
    const response=7.3+active*(turn*p.steer<0?8.7:5.7)
    p.steer=ease(p.steer,turn,response,dt)
    // Assistance and manual input share the same grip limit.
    const look=clamp(12+p.speed*.88,13,37)
    const line=Math.atan((center(p.s+look)-center(p.s))/look)
    const assist=clamp((abs(u)/w-.35)*.9)*.56*(input.assist?1:0)
    const follow=input.assist ? line*.94-clamp(u/look,-.8,.8)*.62:0
    let desired=clamp(follow*(1-.7*abs(p.steer))+p.steer*1.17-assist*Math.sign(u),-1.31,1.31)
    if(explore){
      const guide=input.assist?world.guide(p.x,p.s,look,input.pin):0
      const edge=smooth((abs(u)-w+72)/60)
      const path=world.followTracks(p,input,offset,look)
      desired=(path??(guide*(1-abs(p.steer))+p.steer*1.47))*(1-edge)-Math.sign(u)*edge
    }
    const restart=ground&&forward&&input.assist&&abs(u)>w&&desired*u<0&&p.speed<3.4
      ?smooth((3.4-p.speed)/2.6)*smooth(abs(u)-w)*p.tuck:0
    if(restart)desired+=(restartHeading(height,p.x,p.s,desired)-desired)*restart
    const demand=clamp((desired-p.yaw)*(p.board?2.55:2.8),-1.9,1.9)
    const grip=(1-.23*p.powder-.21*p.brake+.08*p.tuck-.17*p.back)*(.72+.28*p.load)*(1-.41*ice)
    const limit=Math.min(p.board?1.89:1.62,(p.board?17:19)*grip/Math.max(1,p.speed))
    const rate=clamp(demand,-limit,limit)
    // Shorten the response to deliberate steering without adding grip or
    // amplifying corrections when following the centre of the piste.
    const manual=active*smooth((abs(p.steer)+abs(turn))*3)
    p.turn=ease(p.turn,rate,(9+3*manual)*(1-.46*ice),dt)
    const oldYaw=p.yaw
    const pivot=input.brake?0:.33*(1-p.brake)*(forward?1:abs(turn))
    const yawLimit=explore?1.47:1.32
    if(ground)p.yaw=clamp(p.yaw+p.turn*dt*clamp(p.speed*.22,pivot),-yawLimit,yawLimit)
    // Lean into realised lateral acceleration. Excess turn demand washes the tail out.
    const lateral=p.speed*(p.yaw-oldYaw)/dt
    p.carve=ease(p.carve,clamp(Math.atan(lateral/9.81),-1,1),10,dt)
    if(abs(p.steer)>.14)p.edge=Math.sign(p.steer)
    const brakeAngle=p.brake*(p.board?p.edge*1.08:p.steer*.34)
    const drift=(rate*(p.board?.095:.055)+(demand-rate)*(.29+.17*ice))*clamp(p.speed/7)
    p.slip=ease(p.slip,ground?clamp(brakeAngle+drift,-1.25,1.25):p.steer*airSlip,9,dt)
    p.boardYaw=p.yaw+p.slip
    const dx=sin(p.yaw),ds=cos(p.yaw),g=height(p.x,p.s)
    // Sample across the running length to suppress tiny variations in the snow.
    const span=1.1
    const front=height(p.x+dx*span,p.s+ds*span),rear=height(p.x-dx*span,p.s-ds*span)
    const gradient=(front-rear)/(2*span),slope=Math.hypot(gradient,1)
    // Changing line or braking cancels a loaded takeoff. A fresh manual
    // jump is always immediate, even on the approach to a marked lip.
    const stable=!input.brake&&!input.back&&abs(turn)<.22&&p.brake<.24&&abs(p.slip)<.24&&p.speed>=12&&!p.hit
    if(p.pendingTricks&&!stable)tricks.clearPrep()
    const action=tricks.buttons(input.tricks)
    const pressed=input.jump&&!jumpHeld
    jumpHeld=!!input.jump
    if(ground){
      const grav=-9.81*gradient/slope
      const skid=abs(sin(p.slip))
      const brake=p.brake*(.84+abs(p.yaw)*.5)*(p.board?6+7*skid:10.4)*(1-.26*ice)
      const resistance=.28-.16*ice+p.powder*(.54+p.speed*.05)*(p.board?.62:1)+.00295*p.speed*p.speed*(1-.46*p.tuck)
        +p.sink*1.4+abs(lateral)*.044+skid*p.speed*(.09+.08*p.powder)+brake
      // A short extension against the edge helps a board float out of
      // powder. On the compression half of the stroke there is no drive.
      const press=p.board&&forward&&p.powder>0&&p.speed<2.8
        ?2.4*p.tuck*p.powder*boardPress(p.speed)*Math.max(0,-sin(boardPhase(p.time))):0
      const push=3.2*sin(Math.PI*p.pole)**2+tricks.pump()+press
      let acceleration=grav-resistance+push+p.tuck*(p.board?.62:.65)
      // Short skating strides get across the frozen lake and out of hollows.
      if(explore&&forward&&p.speed<5)acceleration=Math.max(acceleration,(5-p.speed)*.94*p.tuck)
      // Let drive fade at racing speed. Releasing the key removes
      // the force, never the momentum already carried into a turn.
      if(sprint)acceleration+=p.sprint*1.5*(1-smooth((p.speed-12)/31))
      // A porch can block the only downhill line. Brace against it to
      // shuffle sideways at walking pace, still subject to the wall sweep.
      if(forward&&p.speed<1.2&&solids.atPorch(p)){
        acceleration+=clamp(2*(1.2-p.speed)-acceleration,0,5*p.tuck)
      }
      // On the steep approach an edge set across the fall line may need
      // extra grip. Never override a stronger brake requested by the rider.
      if(runout>.96)acceleration=Math.min(acceleration,-demandStop*ds/slope)
      p.speed=clamp(p.speed+acceleration*dt,0,43)
      // The normal force falls away over convex rolls and rises in hollows.
      const curvature=(front+rear-2*g)/(span*span)
      const support=(1+curvature*(p.speed/slope)**2/9.81)/slope
      p.load=ease(p.load,clamp(support,0,2.4),13,dt)
      const manual=pressed||p.time<jumpUntil
      const jump=(manual||action)&&p.speed>minJumpSpeed&&(!explore||remaining>p.speed*1.85+5)
      if(action&&!jump)notice(explore&&remaining<=p.speed*1.85+5?'即将到站':'先加速再起跳')
      jumpUntil=0
      // Legs absorb short ripples. Launch only after unloading over a crest.
      const crest=support<-.8&&p.load<.25&&p.speed>10&&p.time>.5&&safe<=0
      if(jump||crest){
        const tangent=(height(p.x+dx*.025,p.s+ds*.025)-g)/.025
        p.airSpeed=p.speed/Math.hypot(1,tangent);p.vy=tangent*p.airSpeed+(jump?jumpImpulse:0)
        const wait=action&&!manual&&!crest&&stable&&approachingLip(u)&&tricks.prepare(action,p.vy,p.airSpeed)
        if(!wait){
          tricks.clearPrep()
          ground=false
          p.naturalFlight=!jump
          p.load=p.pole=0
        }
      }
    }else if((pressed||action)&&p.speed>minJumpSpeed){
      // Just off a natural lip, finish the same push. Keep the original
      // tangent, elapsed flight and gravity already spent on the way up.
      if(p.naturalFlight&&p.flight<.07&&p.air<.15){
        p.vy+=jumpImpulse
        p.naturalFlight=false
      }else if(pressed)jumpUntil=p.time+.095
    }
    if(action&&!ground)tricks.request(action,p.vy,p.airSpeed)
    const travel=(ground?p.speed/slope:p.airSpeed)*dt
    const prev=p.s,oldX=p.x
    p.s=Math.min(length,p.s+ds*travel)
    p.x+=dx*travel
    // Landing protection and impact cooldown cannot disable solid walls.
    // Project before sampling the floor or scoring the gate at this step.
    if(explore)p.x=clamp(p.x,-w,w)
    if(obstacles.length&&(explore||abs(u)>w)){
      const collision=solids.sweep(p,oldX,prev,-Math.sign(offset)||1,dx,ds,travel)
      if(collision){
        tricks.hit()
        clearJumpBuffer();p.naturalFlight=false
        if(collision.kind==='net')p.netTouch=collision
        if(p.hit===0){
          p.collision=collision
          p.hit=1;p.impact=collision.strength
          p.speed*=collision.keep;p.airSpeed*=collision.keep
          p.arcMetres=p.carving=0
          safe=1.1
          const object=objectNames[collision.kind]??objectNames.tree
          const loss=Math.round((collision.speed-p.speed)*3.6)
          notice((collision.keep>.45?'擦到':'撞到')+object+(loss?'  -'+loss+' km/h':''))
        }
      }
    }
    // Count each uninterrupted edge separately, with exactly the same
    // contact and skid conditions as the cumulative carving distance.
    const edge=ground&&abs(p.carve)>.36&&abs(p.slip)<.31&&!input.brake?Math.sign(p.carve):0
    if(edge!==p.carving){
      // Signed so even a turn ending between display frames has an
      // unambiguous direction and final distance.
      if(p.carving)p.lastArc=p.carving*p.arcMetres
      p.arcMetres=0
    }
    p.carving=edge
    if(edge){
      p.carveMetres+=travel
      p.arcMetres+=travel
      p.longestArc=Math.max(p.longestArc,p.arcMetres)
    }
    const floor=height(p.x,p.s)
    if(ground)p.y=floor
    else{
      p.y+=dt*(p.vy-.5*9.81*dt);p.vy-=dt*9.81;p.jump=p.vy-gradient*p.airSpeed
      p.flight+=dt
      tricks.airborne(input,dt)
      if(p.y<=floor){
        const strike=clamp(-p.jump/(6*slope))
        const absorbed=tricks.land(strike)
        // Spreading the impulse over the leg stroke lowers peak load
        // without changing the launch, flight time or touchdown point.
        const landing=absorbed ? .68*strike : strike
        p.load=1+landing*1.3
        if(p.flight>.23){
          p.impact=landing;p.speed*=1-.055*p.impact
          // A low landing can follow a strike by a single tick. Keep
          // the impact message readable through the compression.
          if(p.flight>.65&&!p.hit)notice('腾空  '+p.flight.toFixed(2)+' s')
        }
        p.maxAir=Math.max(p.maxAir,p.flight)
        p.flight=0;p.y=floor;ground=true;p.jump=p.vy=p.airSpeed=0;p.naturalFlight=false
        safe=Math.max(safe,.12)
      }
    }
    // A strike can come just before or just after a trick lands. Give
    // the result a short lead, then a full second to read the loss.
    if(p.hit&&p.noticeT>0&&p.trickUntil>p.time){
      p.trickUntil=Math.min(p.trickUntil,p.trickLandedAt+.72)
      p.noticeT=Math.max(p.noticeT,p.trickUntil-p.time+1.1)
    }
    p.air=Math.max(0,p.y-floor)
    p.stalled=forward&&ground&&p.speed<.35&&abs(u)>w?p.stalled+dt:0
    if(safe<=0&&abs(u)>w+23&&abs(p.x-center(p.s))>w)recover('已返回雪道')
    const gate=gates[p.passed]
    if(gate&&p.s>=gate.s){
      const fraction=(gate.s-prev)/(p.s-prev||1)
      const crossing=oldX+(p.x-oldX)*fraction
      // Timing runs across the whole piste, even on a miss. Replace
      // the array so a route forecast or replay cannot edit live times.
      if(world.splits?.[p.splits.length]===gate.s){
        p.splits=[...p.splits,p.time-dt*(1-clamp(fraction))]
      }
      p.passed++
      // Keep the signed miss relative to the nearer inner pole. This
      // feedback is independent of jumps and impacts on the same frame.
      const side=crossing-gate.x
      p.gateAt=p.time
      p.miss=abs(side)<=gate.r?0:side-Math.sign(side)*gate.r
      if(!p.miss){
        p.hits++
        p.bestStreak=Math.max(p.bestStreak,++p.streak)
      }else p.streak=0
    }
    p.bestSpeed=Math.max(p.bestSpeed,p.speed)
    if(explore)world.alertHerd(p)
    if(p.s>=length)p.done=true
  }
  reset()
  return {p,step,reset,recover,clearJumpBuffer}
}
