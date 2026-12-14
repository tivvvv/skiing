import {bowl} from './basin.js'
import {flanks} from './foothills.js'
import {obstacleField} from './obstacles.js'
// Metres, seconds, +Y up. Distance s is measured along world -Z.
export const routes = [
  {name:'云海之脊', slug:'CLOUD RIDGE',length:2160,grade:.299, seed:31, width:21, bend:1, level:'中级', altitude:3260, sky:.592},
  {name:'松影谷', slug:'PINE VALLEY',length:1440,grade:.225,seed:72,width:28,bend:.74,level:'初级',altitude:2675,sky:.365},
  {name:'冰瀑之巅',slug:'ICEFALL',length:2880,grade:.388,seed:129,width:16,bend:1.23,level:'高级',altitude:3798,sky:.665},
  {name:'霜河雪谷',slug:'FROST BASIN',length:2700,seed:245,level:'野雪',altitude:2670,sky:.43,freeride:true},
]
export const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v))
export const smooth=v=>{v=clamp(v);return v*v*(3-2*v)}
export const ease=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt))
export function random(seed){
  return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296}
}
const {sin,cos,abs}=Math
export function course(index=0){
  const route=routes[index]
  if(route.freeride)return bowl(route,index)
  const {seed,bend,grade,length}=route
  function center(s){
    const f=s*0.0145+index
    return smooth((s-15)/135)*bend*(21*sin(f-1.15)+16*sin(f*.52)+6*sin(f*1.87+1)+5*cos(f*.37))
  }
  function width(s){return route.width+2.3*sin(s*.015)+1.5*sin(s*.04)+smooth((s-length+120)/90)*10}
  function base(s){
    return -grade*s-5.8*Math.tanh(s/20)+3.45*sin(s*.024)+1.05*sin(s*.051)+2.1*sin(s*.013)
      + (index===2?(.55*sin(.13*s)+.3*sin(.19*s))*smooth((s-50)/65):0)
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
      const d=(s+45)%270-220
      if(d>-18 && d<13){
        const jumpX=Math.sin(Math.floor((s+45)/270)*7.53)*7
        h+= (index===1?1:1.8)*smooth((d+18)/18)*smooth((13-d)/13)*smooth((8-abs(u-jumpX))/5)
      }
    }
    return carved?h+flanks(index,x,s,u,a-w,sample):h
  }
  const pisteBed=(x,s)=>bed(x,s,false)
  const height=index===1?pisteBed:(x,s,sample)=>bed(x,s,true,sample)
  const gates=[]
  for(let s=80,i=0;s<length-60;s+=110,i++){
    const x=center(s)+sin(i*2.56+.42)*width(s)*.39
    gates.push({x,s,r:index===1?9:index===2?5:7})
  }
  const drop=Math.round(height(0,0)-height(center(length),length))
  return {...route,center,width,base,height,pisteBed,drop,gates,index}
}
// Local unconsolidated snow, before the skier's load and planing lift.
// The same depth colours the wind crust and sets the sinking resistance.
function blanket(x,s){return .79+.12*sin(s*.021+x*.015)+.09*cos(x*.05)}
function loose(x,s,coverage){return coverage*(.63+.16*sin(s*.123+x*.18)+.095*cos(x*.32))}
export function driftDepth(x,s){return loose(x,s,blanket(x,s))}

export function createRun(world,obstacles=[]){
  const {center,height,width,length,gates}=world
  const p={}
  const jumpImpulse=4.7,minJumpSpeed=1.8
  let safe=0,vy=0,airSpeed=0,ground=true
  let jumpHeld=false,naturalFlight=false,jumpUntil=0
  const solids=obstacleField(obstacles)
  function clearJumpBuffer(){jumpUntil=0}
  function reset(){
    Object.assign(p,{x:0,s:0,y:height(0,0),yaw:0,speed:0,jump:0,air:0,steer:0,tuck:0,back:0,brake:0,pole:0,
      edge:1,turn:0,carve:0,slip:0,boardYaw:0,load:1,powder:0,snowDepth:0,sink:0,
      idle:true,time:0,impact:0,hit:0,passed:0,hits:0,bestSpeed:0,flight:0,maxAir:0,
      streak:0,bestStreak:0,gateAt:-2,miss:0,
      carveMetres:0,carving:0,arcMetres:0,lastArc:0,longestArc:0,recoveries:0,done:false,notice:'',noticeT:0})
    safe=vy=airSpeed=0;ground=true;solids.reset()
    jumpHeld=naturalFlight=false;clearJumpBuffer()
    return p
  }
  function notice(msg){p.notice=msg;p.noticeT=1.35}
  function recover(msg='已回到雪道'){
    p.recoveries++
    p.gateAt=-2
    p.x=center(p.s);p.y=height(p.x,p.s)
    p.yaw=Math.atan((center(p.s+4)-p.x)/4)
    p.boardYaw=p.yaw;p.speed=4;p.load=1;p.edge=1
    p.powder=p.snowDepth=p.sink=p.slip=p.carve=p.pole=0
    p.carving=p.arcMetres=p.lastArc=0
    p.air=p.jump=p.steer=p.turn=vy=airSpeed=p.flight=0;ground=true
    solids.reset();clearJumpBuffer();safe=1;notice(msg)
  }
  function step(dt,input){
    if(p.done||p.idle||dt<=0)return
    p.time+=dt;p.noticeT-=dt;safe-=dt
    p.hit=Math.max(0,p.hit-dt*1.9); p.impact=Math.max(0,p.impact-dt*3.2)
    const u=p.x-center(p.s),w=width(p.s)
    const snow=world.freeride?blanket(p.x,p.s):smooth((abs(u)-w*.76)/(w*.38))
    p.powder=ease(p.powder,snow,9,dt)
    const forward=input.tuck&&!input.brake&&!input.back
    p.brake=ease(p.brake,input.brake?1:0,8,dt)
    p.tuck=ease(p.tuck,forward?1:0,6,dt)
    p.back=ease(p.back,input.back?1:0,6,dt)
    // Finish each pole stroke as the skis accelerate out of push-off speed.
    if(!p.board&&ground&&!input.brake&&!input.back&&(p.pole>0||(forward&&p.speed<7))){
      p.pole+=dt/.8
      if(p.pole>=1)p.pole=0
    }else p.pole=0
    // Rearward pressure and a wider board keep the nose up in soft snow.
    p.snowDepth=loose(p.x,p.s,p.powder)
    const planing=1/(1+.045*p.speed+.0041*p.speed*p.speed)
    const support=p.board?.32+.18/(1+.006*p.speed*p.speed):.85
    const pressure=clamp(1+.13*(p.load-1)+.12*p.tuck-.32*p.back,.58,1.27)
    const sink=p.snowDepth*planing*support*pressure
    p.sink=Math.min(p.snowDepth,ease(p.sink,ground?sink:0,ground?7:22,dt))
    const turn=clamp(input.turn||0,-1,1)
    p.steer=ease(p.steer,turn,7.3,dt)
    // Assistance and manual input share the same grip limit.
    const look=clamp(12+p.speed*.88,13,37)
    const line=Math.atan((center(p.s+look)-center(p.s))/look)
    const assist=clamp((abs(u)/w-.35)*.9)*.56*(input.assist?1:0)
    const follow=input.assist ? line*.94-clamp(u/look,-.8,.8)*(world.freeride?.18:.62):0
    const desired=clamp(follow*(1-.7*abs(p.steer))+p.steer*1.17-assist*Math.sign(u),-1.31,1.31)
    const demand=clamp((desired-p.yaw)*(p.board?2.55:2.8),-1.9,1.9)
    const grip=(1-.23*p.powder-.21*p.brake+.08*p.tuck-.17*p.back)*(.72+.28*p.load)
    const limit=Math.min(p.board?1.89:1.62,(p.board?17:19)*grip/Math.max(1,p.speed))
    const rate=clamp(demand,-limit,limit)
    p.turn=ease(p.turn,rate,9,dt)
    const oldYaw=p.yaw
    // In powder a sustained rearward shift frees a buried nose. Wait for
    // 90% of the weight transfer and fade out by .25 m/s. This lets the
    // existing turn pivot the board without adding any forward push.
    const unweight=world.freeride&&input.back?smooth((p.back-.9)*10-p.speed*4):0
    const pivot=input.brake?0:.33*(1-p.brake)*(forward?1:Math.max(abs(turn),unweight))
    if(ground)p.yaw=clamp(p.yaw+p.turn*dt*clamp(p.speed*.22,pivot),-1.32,1.32)
    // Lean into realised lateral acceleration. Excess turn demand washes the tail out.
    const lateral=p.speed*(p.yaw-oldYaw)/dt
    p.carve=ease(p.carve,clamp(Math.atan(lateral/9.81),-1,1),10,dt)
    if(abs(p.steer)>.14)p.edge=Math.sign(p.steer)
    const brakeAngle=p.brake*(p.board?p.edge*1.08:p.steer*.34)
    const drift=(rate*(p.board?.095:.055)+(demand-rate)*.29)*clamp(p.speed/7)
    p.slip=ease(p.slip,ground?clamp(brakeAngle+drift,-1.25,1.25):p.steer*.36,9,dt)
    p.boardYaw=p.yaw+p.slip
    const dx=sin(p.yaw),ds=cos(p.yaw),g=height(p.x,p.s)
    // Sample across the running length to suppress tiny variations in the snow.
    const span=1.1
    const front=height(p.x+dx*span,p.s+ds*span),rear=height(p.x-dx*span,p.s-ds*span)
    const gradient=(front-rear)/(2*span),slope=Math.hypot(gradient,1)
    // A press is spent even if it came too early. Holding the button
    // through a long flight or a standing start must not queue a jump.
    const pressed=input.jump&&!jumpHeld
    jumpHeld=!!input.jump
    if(ground){
      const grav=-9.81*gradient/slope
      const skid=abs(sin(p.slip))
      const brake=p.brake*(.84+abs(p.yaw)*.5)*(p.board?6+7*skid:10.4)
      const resistance=.28+p.powder*(.54+p.speed*.05)*(p.board?.62:1)+.00295*p.speed*p.speed*(1-.46*p.tuck)
        +p.sink*1.4+abs(lateral)*.044+skid*p.speed*(.09+.08*p.powder)+brake
      const push=3.2*sin(Math.PI*p.pole)**2
      p.speed=clamp(p.speed+(grav-resistance+push+p.tuck*(p.board?.47:.65))*dt,0,43)
      // The normal force falls away over convex rolls and rises in hollows.
      const curvature=(front+rear-2*g)/(span*span)
      const support=(1+curvature*(p.speed/slope)**2/9.81)/slope
      p.load=ease(p.load,clamp(support,0,2.4),13,dt)
      const jump=(pressed||p.time<jumpUntil)&&p.speed>minJumpSpeed
      clearJumpBuffer()
      // Legs absorb short ripples. Launch only after unloading over a crest.
      const crest=support<-.8&&p.load<.25&&p.speed>10&&p.time>.5&&safe<=0
      if(jump||crest){
        const tangent=(height(p.x+dx*.025,p.s+ds*.025)-g)/.025
        ground=false;airSpeed=p.speed/Math.hypot(1,tangent);vy=tangent*airSpeed+(jump?jumpImpulse:0)
        naturalFlight=!jump
        p.load=p.pole=0
      }
    }else if(pressed&&p.speed>minJumpSpeed){
      // Just off a natural lip, finish the same push. Keep the original
      // tangent, elapsed flight and gravity already spent on the way up.
      if(naturalFlight&&p.flight<.07&&p.air<.15){
        vy+=jumpImpulse
        naturalFlight=false
      }else jumpUntil=p.time+.095
    }
    const travel=(ground?p.speed/slope:airSpeed)*dt
    const prev=p.s,oldX=p.x
    p.s=Math.min(length,p.s+ds*travel)
    p.x+=dx*travel
    // Landing protection and impact cooldown cannot disable solid walls.
    // Project before sampling the floor or scoring the gate at this step.
    if(obstacles.length&&abs(u)>w){
      const keep=solids.sweep(p,oldX,prev,-Math.sign(u),dx,ds,travel)
      if(keep){
        clearJumpBuffer();naturalFlight=false
        if(p.hit===0){
          p.hit=1;p.impact=1;p.speed*=keep;airSpeed*=keep
          p.arcMetres=p.carving=0
          safe=1.1;notice('碰撞, 速度降低')
        }
      }
    }
    // Count each uninterrupted edge separately, with exactly the same
    // contact and skid conditions as the cumulative freeride score.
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
      p.y+=dt*(vy-.5*9.81*dt);vy-=dt*9.81;p.jump=vy-gradient*airSpeed
      p.flight+=dt
      if(p.y<=floor){
        const landing=clamp(-p.jump/(6*slope))
        p.load=1+landing*1.3
        if(p.flight>.23){
          p.impact=landing;p.speed*=1-.055*p.impact
          if(p.flight>.65)notice('腾空  '+p.flight.toFixed(2)+' s')
        }
        p.maxAir=Math.max(p.maxAir,p.flight)
        p.flight=0;p.y=floor;ground=true;p.jump=0
        safe=Math.max(safe,.12)
      }
    }
    p.air=Math.max(0,p.y-floor)
    if(safe<=0&&abs(u)>w+23&&abs(p.x-center(p.s))>w)recover('已返回雪道')
    const gate=gates[p.passed]
    if(gate&&p.s>=gate.s){
      const crossing=oldX+(p.x-oldX)*(gate.s-prev)/(p.s-prev||1)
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
    if(p.s>=length)p.done=true
  }
  reset()
  return {p,step,reset,recover,clearJumpBuffer}
}
