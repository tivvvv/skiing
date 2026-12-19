import {smooth} from './world.js'

// Each glade starts and ends on a real ski line. The approach and return
// can have different lengths to clear a jump, a lift tower or a settlement.
export function habitats(trails){
  const sites=[]
  function site(id,name,kind,s,lane,offset,before,after,description){
    sites.push({id,name,kind,s,lane,offset,side:Math.sign(offset),entry:s-before,exit:s+after,
      x:trails(s)[lane]+offset,radius:kind==='fox'?20:23,description})
  }
  site('cloud','卷云岩羊','ibex',394,1,-49,146,129,'穿过风刻石门后向左离开中线, 追随雪脊上的蹄印.')
  site('crag','石脊岩羊','ibex',1250,2,-58,166,142,'从东峰冰川出发, 越过蓝冰针林, 在左弯前切入粉雪.')
  site('spruce','云杉鹿群','stag',2380,0,58,148,156,'从云桥向西走, 越过跳台后向右进入云杉林.')
  site('hollow','风丘赤狐','fox',2830,1,-55,156,162,'沿云桥谷中线, 找到左侧弧形雪丘上的细小足印.')
  site('grove','林间马鹿','stag',4330,2,-52,140,154,'从松林山腰向东出发, 沿着左侧的林间空地滑行.')
  site('dusk','暮雪赤狐','fox',5380,0,51,155,142,'在镜湖上游向右离开西线, 顺着林缘找一抹橙红.')
  function track(site,s){
    const u=s<site.s?(s-site.entry)/(site.s-site.entry):(site.exit-s)/(site.exit-site.s)
    return trails(s)[site.lane]+site.offset*smooth(u)
  }
  function clearing(x,s){
    for(const site of sites){
      if(s<site.entry||s>site.exit)continue
      if(Math.abs(x-track(site,s))<17)return true
      if(Math.hypot(x-site.x,s-site.s)<44)return true
    }
    return false
  }
  return {habitats:sites,track,clearing,
    followTracks:(p,input,offset,look)=>followTracks(track,p,input,offset,look),
    alertHerd:p=>alertHerd(p,sites)}
}

// Entering a side trail takes a deliberate turn. Navigation alone will
// follow the groomed piste past it. Rejoin even after collecting the pin.
function followTracks(track,p,input,offset,look){
  let site=p.tracking
  const pin=input.pin
  if(site&&(!input.assist||p.s>site.exit||pin&&pin!==site||
      Math.abs(p.x-track(site,p.s))>40)){
    site=p.tracking=null
  }
  if(!site&&pin?.entry!=null&&input.assist&&p.s>=pin.entry-14&&p.s<pin.s-24&&
      offset*pin.side> -10&&p.steer*pin.side>.075&&input.turn*pin.side>.07&&Math.abs(p.x-track(pin,p.s))<31){
    site=p.tracking=pin
    p.joined=p.time
  }
  if(!site)return null
  const ahead=track(site,p.s+look)
  const guide=Math.atan((ahead-p.x)/look)
  // Give the entry turn a moment to settle. Countersteering is immediate.
  if(p.steer*site.side<.07)p.joined=-1
  const turn=p.steer*(.09+.91*smooth((p.time-p.joined-.79)/.65))
  return guide*(1-Math.abs(turn))+turn*1.47
}

function alertHerd(p,sites){
  for(const site of sites){
    const ds=site.s-p.s
    if(ds>52||ds< -42||p.encounter?.id===site.id)continue
    const dx=site.x-p.x
    if(dx*dx+ds*ds<46*46){
      // The encounter is immutable. Replay frames before the first sound
      // of edges in the powder still show the herd grazing undisturbed.
      p.encounter={id:site.id,at:p.time}
      return
    }
  }
}
