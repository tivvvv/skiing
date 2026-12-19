import {activities,attempt} from './activity.js'
import {photobook} from './photobook.js'

const file='alpenglow-range-v1'
const distance=(p,q)=>Math.hypot(q.x-p.x,q.s-p.s)

function read(storage){
  try{return JSON.parse((storage??localStorage).getItem(file))??{}}catch{return {}}
}

// Only discoveries, never a partially simulated run, survive a reload.
// Separating progress from settings also lets a race start with a clean HUD.
export function expedition(world,storage){
  const saved=read(storage)
  const {places,stops,habitats}=world
  const restore=(items,ids)=>new Set(items.filter(item=>Array.isArray(ids)&&ids.includes(item.id)).map(item=>item.id))
  const found=restore(places,saved.found),unlocked=restore(stops,saved.unlocked)
  const sightings=restore(habitats,saved.sightings)
  const book=photobook(world,storage)
  unlocked.add(stops[0].id)
  const challenges=[
    {id:'launch',name:'初试身手',goal:'在山域稳落一次特技',test:p=>p.trickScore>0},
    {id:'carve',name:'刻雪成弧',goal:'连续刻滑 25 m',test:p=>p.longestArc>=25},
    {id:'air',name:'凌空一跃',goal:'一次腾空 2 s',test:p=>p.maxAir>=2},
    {id:'woods',name:'林海寻踪',goal:'累计穿越 500 m 粉雪',test:()=>powder>=500},
    {id:'link',name:'山脊接力',goal:'完成一次 3 连特技',test:p=>p.chain>=3},
    {id:'lift',name:'空中漫游',goal:'解锁全部缆车站',test:()=>unlocked.size===stops.length},
    {id:'summits',name:'全境足迹',goal:'发现全部景点',test:()=>found.size===places.length},
    {id:'wild',name:'雪原访客',goal:'找到全部 6 处动物栖息地',test:()=>sightings.size===habitats.length},
    {id:'album',name:'山野摄影师',goal:'拍下全部景点和栖息地',test:book.complete}
  ]
  const medals=restore(challenges,saved.medals)
  if(book.complete())medals.add('album')
  const state={found,unlocked,medals,habitats,sightings,album:book.album,
    target:null,trace:[],challenges,activities:activities(world,saved.records),activity:null}
  let session=null,prevY=0,recoveries=0
  const stats={origin:'',distance:0,discovered:0,unlocked:0,sightings:0}
  let powder=Number.isFinite(saved.powder)?Math.max(0,saved.powder):0
  const queue=[]
  let until=0,prevS=0,prevX=0,alert=null
  let pin=null
  function save(){
    try{
      const store=storage??localStorage
      const records=Object.fromEntries(state.activities.map(item=>[item.id,item.best]))
      store.setItem(file,JSON.stringify({records,sightings:[...sightings],
        found:[...found],unlocked:[...unlocked],medals:[...medals],powder:Math.floor(powder)
      }))
    }catch{}
  }
  function select(id){
    pin=places.find(site=>site.id===id)??habitats.find(site=>site.id===id)??null
    state.target=pin?.id??null
  }
  function photograph(id,photo){
    const result=book.keep(id,photo)
    if(!medals.has('album')&&book.complete()){
      medals.add('album')
      queue.push(['获得徽章','山野摄影师'])
      save()
    }
    return result
  }
  function station(id){
    return unlocked.has(id)?stops.find(site=>site.id===id):null
  }
  function cancel(){
    session=null
    state.activity=null
  }
  function tick(p){
    if(!session)return
    if(session.result){
      if(p.time-session.result.at>8)cancel()
      return
    }
    if(session.tick(p)?.record)save()
  }
  function start(p,stop=stops[0],id=null){
    const activity=state.activities.find(item=>item.id===id)
    if(!activity&&!unlocked.has(stop.id))return
    cancel()
    if(activity){stop=activity;select(null)}
    p.s=stop.s;p.x=stop.x;p.y=world.height(p.x,p.s)
    p.boardYaw=p.yaw=Math.atan((world.trails(p.s+10)[stop.lane]-p.x)/10)
    if(activity){
      session=attempt(activity,p)
      state.activity=activity.id
    }
    prevS=p.s;prevX=p.x;prevY=p.y;recoveries=p.recoveries
    Object.assign(stats,{origin:stop.name,distance:0,discovered:0,unlocked:0,sightings:0})
    state.trace=[{x:p.x,s:p.s}]
    queue.length=0
    until=0;alert=null
  }
  function visit(p){
    let dirty=false
    const moving=p.recoveries===recoveries?Math.hypot(p.x-prevX,p.s-prevS):0
    if(moving>0)stats.distance+=Math.hypot(moving,p.y-prevY)
    recoveries=p.recoveries;prevY=p.y
    if(p.powder>.5&&!p.flight&&moving<6){
      const before=Math.floor(powder/50)
      powder+=moving
      if(Math.floor(powder/50)>before)dirty=true
    }
    prevS=p.s;prevX=p.x
    const trail=state.trace
    if(!trail.length||distance(p,trail.at(-1))>=10)trail.push({x:p.x,s:p.s})
    for(const site of places){
      if(Math.abs(site.s-p.s)>site.radius||distance(p,site)>site.radius)continue
      const marked=site===pin
      if(marked)select(null)
      if(!found.has(site.id)){
        found.add(site.id)
        stats.discovered++
        queue.push(['发现景点',site.name])
        dirty=true
      }else if(marked)queue.push(['抵达目标',site.name])
    }
    for(const stop of stops){
      if(unlocked.has(stop.id)||Math.abs(stop.s-p.s)>70||distance(p,stop)>70)continue
      unlocked.add(stop.id)
      stats.unlocked++
      queue.push(['解锁缆车站',stop.name])
      dirty=true
    }
    for(const site of habitats){
      if(Math.abs(site.s-p.s)>site.radius||distance(p,site)>site.radius)continue
      const marked=site===pin
      if(marked)select(null)
      if(!sightings.has(site.id)){
        sightings.add(site.id)
        stats.sightings++
        queue.push(['寻踪  '+sightings.size+' / '+habitats.length,site.name])
        dirty=true
      }else if(marked)queue.push(['重访栖息地',site.name])
    }
    for(const item of challenges){
      if(medals.has(item.id)||!item.test(p))continue
      medals.add(item.id)
      queue.push(['获得徽章',item.name])
      dirty=true
    }
    if(dirty)save()
    if(p.time>=until){
      alert=queue.shift()??null
      if(alert)until=p.time+2.7
    }
  }
  function returnPoint(site){
    let best=stops[0]
    for(const stop of stops){
      if(!unlocked.has(stop.id)||stop.s>=site.s-35)continue
      if(stop.lane!==1&&stop.lane!==site.lane)continue
      if(stop.s>best.s)best=stop
    }
    return best
  }
  function approach(p){
    if(session||pin)return null
    for(const site of habitats){
      if(p.s<site.entry-60||p.s>site.entry+52||sightings.has(site.id))continue
      if(Math.abs(p.x-world.trails(p.s)[site.lane])<26)return site
    }
    return null
  }
  function nearby(p){
    if(pin)return pin
    let best=Infinity,goal=null
    const lane=world.lane(p.x,p.s)
    for(const site of places){
      if(site.s<p.s||found.has(site.id))continue
      // Beyond a fork, favour reachable places downhill. Otherwise the
      // nearest icon can keep pointing across an intervening ridge.
      const remote=site.lane!==lane&&world.district(site.s)===world.district(p.s)&&
        Math.abs(p.x-world.trails(p.s)[site.lane])>65
      const cost=distance(p,site)+Math.abs(site.x-p.x)*.65+(remote?1200:0)
      if(cost<best){best=cost;goal=site}
    }
    return goal
  }
  return {state,stats,select,start,station,visit,tick,cancel,save,nearby,approach,returnPoint,photograph,
    get session(){return session},get pin(){return pin},get alert(){return alert}}
}

// On the HUD the fall line points up. Show more of the approaching
// junction than the part of the trail behind the skier.
export function routeWindow(world,ctx,trip){
  const {found,unlocked,sightings}=trip.state
  const {width:w,height:h}=ctx.canvas
  let last=-1
  return function draw(p){
    if(p.time>last&&p.time-last<.05)return
    last=p.time
    ctx.clearRect(0,0,w,h)
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(8,8,w-16,h-16,54)
    ctx.clip()
    ctx.fillStyle='rgba(9,39,63,.42)'
    ctx.fillRect(0,0,w,h)
    ctx.lineJoin=ctx.lineCap='round'
    const scale=.53,x0=w/2-p.x*scale,y0=h*.76+p.s*scale
    const x=value=>x0+value*scale,y=value=>y0-value*scale
    for(const {upper:a,lower:b} of world.lifts){
      ctx.strokeStyle='#c8e0f373';ctx.lineWidth=3;ctx.setLineDash([8,9])
      ctx.beginPath();ctx.moveTo(x(a.x),y(a.s));ctx.lineTo(x(b.x),y(b.s));ctx.stroke()
    }
    ctx.setLineDash([])
    for(let i=0;i<3;i++){
      ctx.beginPath()
      for(let s=Math.max(0,p.s-260);s<=Math.min(p.s+775,world.length);s+=10){
        ctx.lineTo(x(world.trails(s)[i]),y(s))
      }
      ctx.lineWidth=13;ctx.strokeStyle='#16324780';ctx.stroke()
      ctx.lineWidth=6;ctx.strokeStyle='#f3faff';ctx.stroke()
    }
    if(trip.pin&&trip.pin.s>p.s){
      ctx.beginPath()
      for(let s=p.s;s<Math.min(p.s+775,trip.pin.s);s+=10){
        const line=s>trip.pin.entry?world.track(trip.pin,s):world.trails(s)[world.route(s,trip.pin)]
        ctx.lineTo(x(line),y(s))
      }
      ctx.lineWidth=7;ctx.strokeStyle='#ffca65';ctx.stroke()
    }
    const lake=world.lake
    ctx.fillStyle='#78def198'
    ctx.beginPath();ctx.ellipse(x(lake.x),y(lake.s),lake.rx*scale,lake.rs*scale,0,0,Math.PI*2);ctx.fill()
    for(const item of [...world.places,...world.stops]){
      const u=x(item.x),v=y(item.s),target=item===trip.pin
      if(v<0||v>h||u<0||u>w)continue
      const active=(item.kind?found:unlocked).has(item.id)
      ctx.beginPath()
      if(item.kind)ctx.arc(u,v,target?16:10,0,Math.PI*2)
      else ctx.rect(u-10,v-10,20,20)
      ctx.fillStyle=target?'#ff7328':active?'#4affd7':'#224360'
      ctx.fill();ctx.strokeStyle=target?'#ffda82':'#fff';ctx.lineWidth=4;ctx.stroke()
    }
    const session=trip.session
    if(!session)for(const site of world.habitats){
      if(site.entry>p.s+775||site.exit<p.s-260)continue
      const active=site===trip.pin||site===p.tracking
      ctx.beginPath()
      for(let s=site.entry;s<=site.exit;s+=6)ctx.lineTo(x(world.track(site,s)),y(s))
      ctx.setLineDash([6,9])
      ctx.strokeStyle=active?'#ffca65':'#83f2c5'
      ctx.lineWidth=5;ctx.stroke()
      ctx.setLineDash([])
      const u=x(site.x),v=y(site.s),r=active?17:11
      ctx.beginPath();ctx.moveTo(u-r,v);ctx.lineTo(u,v-r);ctx.lineTo(u+r,v);ctx.lineTo(u,v+r);ctx.closePath()
      ctx.fillStyle=active?'#ff7328':sightings.has(site.id)?'#4affd7':'#11644f'
      ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.stroke()
    }
    if(session){
      for(const [i,q] of session.activity.points.entries()){
        const next=i===session.events.length
        if(i<session.events.length)continue
        ctx.beginPath();ctx.arc(x(q.x),y(q.s),next?13:8,0,Math.PI*2)
        ctx.fillStyle=next?'#ffb13d':'#154062'
        ctx.fill();ctx.strokeStyle='#fff3c2';ctx.lineWidth=4;ctx.stroke()
      }
    }
    ctx.translate(w/2,h*.76);ctx.rotate(p.yaw)
    ctx.beginPath();ctx.moveTo(0,-24);ctx.lineTo(17,16);ctx.lineTo(0,10);ctx.lineTo(-17,16);ctx.closePath()
    ctx.fillStyle='#ff5525';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=5;ctx.stroke()
    ctx.restore()
  }
}
