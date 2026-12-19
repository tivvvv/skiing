import {icon} from './icons.js'

function highlights(p,{distance,discovered,unlocked,sightings}){
  const seconds=Math.round(p.time)
  const items=[distance<1000?['滑行距离',Math.round(distance),'m']:['滑行距离',(distance/1000).toFixed(2),'km']]
  if(discovered)items.push(['新景点',discovered,'处'])
  if(sightings)items.push(['寻踪发现',sightings,'处'])
  if(unlocked)items.push(['新解锁车站',unlocked,'座'])
  if(p.trickScore)items.push(['特技得分',p.trickScore,'分'])
  else if(p.maxAir>0)items.push(['最长腾空',p.maxAir.toFixed(2),'s'])
  items.push(['滑行用时',Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'),''],
    ['最高速度',Math.round(p.bestSpeed*3.6),'km/h'])
  return items.slice(0,4)
}

export function createArrival({summit,atlas,photo,home}){
  const panel=document.createElement('section')
  panel.id='arrival'
  panel.hidden=true
  panel.setAttribute('aria-labelledby','arrivalTitle')
  const controls=[
    ['summit',summit,'重返峰顶','peak','Enter','A'],
    ['atlas',atlas,'山域地图','route','M','View'],
    ['photo',photo,'回看拍照','camera','V','RB'],
    ['home',home,'选择雪道','left','Esc','B']
  ]
  panel.innerHTML=`
    <header>
      <div class="arrival-from">
        <svg viewBox="0 0 48 24" stroke="currentColor" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M2 18 12 4l9 12m-13-6 4 2 3-3M17 20 30 6l8 9 4-3 4 5M25 12l4 1 4-3M4 21h7m10 0h20"/>
          <circle cx="21" cy="5" r="2.5" fill="currentColor" stroke="none"/>
        </svg>
        千岚山域 <i></i><span></span>
      </div>
      <h2 id="arrivalTitle">抵达山谷</h2>
      <dl></dl>
    </header>
    <footer>
      <p>打开地图, 换个车站出发或参加挑战.</p>
      <div class="arrival-actions">${controls.map(([id,,label,symbol,key,pad])=>
        `<button type="button" data-op="${id}" aria-keyshortcuts="${key==='Esc'?'Escape':key==='Enter'?'Enter Space':key}">
          ${icon(symbol)}${label}
          <kbd class="keyboard-tips">${key}</kbd><kbd class="pad-tips">${pad}</kbd>
        </button>`).join('')}</div>
    </footer>`
  for(const [id,action] of controls)panel.querySelector('[data-op='+id+']').onclick=()=>action()
  document.getElementById('game').append(panel)

  function open(p,stats){
    panel.querySelector('.arrival-from span').textContent=stats.origin+'出发'
    panel.querySelector('dl').innerHTML=highlights(p,stats).map(([label,value,unit])=>
      `<div><dt>${label}</dt><dd>${value} <small>${unit}</small></dd></div>`).join('')
    panel.hidden=false
  }
  return {open,hide(){panel.hidden=true}}
}
