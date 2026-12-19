// Set the start back from the first target to leave room for push-off.
// Offsets are measured perpendicular to the trail, in metres.
const routes=[
  {id:'wind',name:'风刻回旋',kind:'slalom',station:'风刻石门',start:287,lane:1,r:4.3,
    description:'在山脊两侧交替穿过风环. 提前换刃, 在穿环前松开方向.',
    goal:'铜 4 圈 / 银 6 圈 / 金 8 圈',levels:[4,6,8],
    marks:[[373,0],[467,7],[640,-7],[725,6],[801,-7],[898,7],[988,-7],[1087,7]]},
  {id:'flight',name:'凌空飞线',kind:'trick',station:'云桥谷',start:2130,lane:1,r:7,
    description:'在光环前起跳并做特技, 穿过光环后稳落得分. 每环只计一次.',
    goal:'铜 900 / 银 1800 / 金 3000 分',levels:[900,1800,3000],
    marks:[[2320,0],[2510,0],[2695,0],[2900,0],[3090,0]]},
  {id:'pines',name:'松林竞速',kind:'sprint',station:'听雪林东坡',start:4030,lane:2,r:6,
    description:'越过首道旗门开始计时, 穿过最后一道结束. 每漏一门加罚 3 s.',
    goal:'铜 41 s / 银 36 s / 金 32 s',levels:[41,36,32],
    marks:[[4210,0],[4330,5],[4450,-7],[4570,7],[4700,-5],[4810,0],[4940,6],[5060,-7],[5190,0]]}
]

function grade(activity,value){
  const sprint=activity.kind==='sprint'
  return activity.levels.filter(n=>sprint?value<=n:value>=n).length
}
export function formatScore(activity,value){
  if(activity.kind==='slalom')return value+' / '+activity.points.length+' 圈'
  if(activity.kind==='trick')return value+' 分'
  return value.toFixed(2)+' s'
}

function remember(activity,value){
  activity.best=value
  activity.level=value?grade(activity,value):0
  activity.record=value?formatScore(activity,value):'暂无纪录'
}

export function activities(world,personal={}){
  return routes.map(route=>{
    const {lane,r,start,marks,id}=route
    const path=s=>world.trails(s)[lane]
    const points=marks.map(([s,d])=>{
      const angle=Math.atan((path(s+3)-path(s-3))/6)
      return {x:path(s)+d*Math.cos(angle),s:s-d*Math.sin(angle),r,angle}
    })
    const activity={...route,points,s:start,x:path(start)}
    const value=personal?.[id]
    const valid=Number.isFinite(value)&&value>0&&value<1e6&&
      (route.kind!=='slalom'||Number.isInteger(value)&&value<=points.length)&&
      (route.kind!=='sprint'||value>=(points.at(-1).s-points[0].s-2*r)/43)
    remember(activity,valid?value:0)
    return activity
  })
}

// Test the swept path against the gate's own plane, not a constant
// downhill coordinate. A fast traverse can cross one tip well before
// the other and a low frame rate must not reduce the scoring window.
export function attempt(activity,p){
  const {kind,points}=activity
  const trick=kind==='trick',sprint=kind==='sprint'
  const events=[]
  let prevX=p.x,prevS=p.s,prevTime=p.time
  let started=null,pending=null,hits=0,score=0,penalty=0,result=null
  function value(time){
    if(!sprint)return trick?score:hits
    return started===null?0:Math.round((time-started+penalty)*100)/100
  }
  function finish(time){
    const total=value(time)
    const record=total>0&&(!activity.best||(sprint?total<activity.best:total>activity.best))
    if(record)remember(activity,total)
    result={at:time,total,level:grade(activity,total),record}
  }
  function tick(p){
    if(result)return
    const mark=points[events.length]
    if(mark){
      const a=Math.sin(mark.angle),b=Math.cos(mark.angle)
      const d0=(prevX-mark.x)*a+(prevS-mark.s)*b
      const d1=(p.x-mark.x)*a+(p.s-mark.s)*b
      // Crossing the infinite plane hundreds of metres from an outside
      // gate cannot start or stop the race timer early.
      const crosses=d0<0&&d1>=0&&p.s>=mark.s-mark.r-1
      if(crosses||p.s>mark.s+mark.r+1){
        const f=crosses?-d0/(d1-d0):1
        const at=prevTime+(p.time-prevTime)*f
        const x=prevX-mark.x+(p.x-prevX)*f,s=prevS-mark.s+(p.s-prevS)*f
        const within=crosses&&Math.abs(x*b-s*a)<=mark.r
        const hit=within&&(trick?p.flight>0&&!!p.trickName:sprint||p.air<4)
        const event={at,hit}
        events.push(event)
        if(sprint&&started===null)started=at
        if(hit&&trick)pending={event,before:p.trickScore}
        else if(hit)hits++
        else if(sprint)penalty+=3
        if(!pending&&events.length===points.length)finish(at)
      }
    }
    if(pending&&(!p.flight||p.hit||p.time-pending.event.at>4)){
      const pointsGained=p.trickScore-pending.before
      pending.event.hit=pointsGained>0
      pending.event.score=pointsGained
      pending.event.landed=p.time
      if(pointsGained>0){score+=pointsGained;hits++}
      pending=null
      if(events.length===points.length)finish(p.time)
    }
    prevX=p.x;prevS=p.s;prevTime=p.time
    return result
  }
  return {activity,events,tick,value,get penalty(){return penalty},get hits(){return hits},
    get airborne(){return !!pending},get result(){return result}}
}

const medals=['挑战完成','铜章','银章','金章']
export function activityLabel(session,p,action){
  const {activity,events,airborne,penalty,result}=session
  const {kind,points}=activity
  if(result){
    const medal=medals[result.level]
    const score=formatScore(activity,result.total)
    return {title:medal+'  '+score,detail:(result.record?'新纪录 / ':'')+action.retry}
  }
  const current=events.length,mark=points[current]
  const last=events.at(-1)
  const score=formatScore(activity,session.value(p.time))
  const title=activity.name+'   '+score
  const recent=last&&p.time-(last.landed??last.at)<.78
  if(airborne)return {title,detail:'顺坡稳落后计分'}
  if(recent){
    const win=last.score?'稳落 +'+last.score:'穿越成功'
    const miss=kind==='sprint'?'漏门 +3 s':kind==='trick'?'未完成特技':'错过风环'
    return {title,detail:last.hit?win:miss}
  }
  const left=Math.max(0,Math.ceil(mark.s-p.s))
  if(kind==='trick'){
    const ready=p.speed>12&&left>2&&left<Math.max(16,p.speed*.54)
    return {title,detail:ready?action.trick:'光环前起跳  /  '+left+' m',ready}
  }
  const suffix=penalty?'  +'+penalty+' s':kind==='sprint'&&current===0?'  开始计时':''
  // Steering is relative to the local trail. The x-coordinate of a gate
  // past a bend can be on the opposite side from the required input.
  const offset=activity.marks[current][1]
  const sign=offset-(action.offset||0)
  const direction=Math.abs(sign)<mark.r*.65?'':sign<0?'↖  ':'↗  '
  return {title,detail:direction+(kind==='sprint'?'旗门 ':'风环 ')+left+' m'+suffix}
}
