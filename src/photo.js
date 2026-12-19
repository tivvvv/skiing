import {PerspectiveCamera} from 'three'
import {viewpoint,adjustLens,compose,expose,panShot} from './lens.js'
import {savePng,opaque} from './capture.js'
import {frameWidth,frameHeight} from './display.js'
import {icon} from './icons.js'
import {trickHighlights} from './highlights.js'
import {fieldView,frameWildlife} from './fieldlens.js'
import {composition} from './composition.js'
import {thumbnail} from './photobook.js'

const $=id=>document.getElementById(id)
const slideKeys=['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Equal','Minus','NumpadAdd','NumpadSubtract']

// The film clock can move independently of the live run. The shutter
// always takes one still and never advances the simulation.
export function photoStudio({invalidate,exit,clean,draw,track}){
  const camera=new PerspectiveCamera(42,1,.12,35000)
  const keys=new Set(),points=new Map()
  const canvas=$('view'),zoom=$('zoom'),save=$('capture')
  const preview=$('depthPreview'),tracking=$('tracking')
  const film=$('film'),scrub=$('scrub'),toggle=$('playback')
  const marks=$('trickMarks'),pick=$('trickFrame')
  const field=$('fieldShot'),journal=field.parentElement,rating=$('shotRating')
  const angles=Array.from($('angles').children)
  let view,pose,world,renderer,timeout,settle,portrait=false
  let replay,playing=false,scale=.5,panning=false
  let shots=[],selected=-1,shown,encounter,clip
  const watching=()=>view?.index===6
  const follows=()=>panning&&!tracking.hidden
  const composite=()=>portrait||follows()
  const active=()=>document.body.dataset.mode==='photo'
  function clear(){
    points.clear()
    keys.clear()
    pause()
  }
  function presets(i){
    if(i===6&&!encounter)return
    const wild=i===6
    view=wild?{...encounter}:viewpoint(i,pose,replay,world)
    clip=wild?encounter:replay
    field.setAttribute('aria-pressed',wild)
    tracking.hidden=wild||film.hidden
    marks.hidden=wild
    pick.hidden=wild||!shots.length
    if(wild)skip(encounter.at)
    else describe()
    angles.forEach((a,j)=>a.setAttribute('aria-pressed',j===i))
    update(0,0,1)
  }
  function wildlife(){
    if(encounter)presets(watching()?0:6)
  }
  function update(x,y,k){
    adjustLens(view,x,y,k)
    zoom.value=100*Math.log(view.far/view.radius)/Math.log(view.far/view.near)
    zoom.setAttribute('aria-valuetext',view.radius.toFixed(1)+' 米')
    invalidate()
  }
  function open(sceneWorld,frozen,webgl,from,recent){
    clear()
    pose=frozen;world=sceneWorld;renderer=webgl;replay=recent
    tracking.hidden=film.hidden=replay.end-replay.start<.18
    encounter=film.hidden?null:fieldView(world,replay)
    field.hidden=!encounter
    rating.hidden=journal.hidden=true
    markTricks()
    const label=from==='pause'?'返回暂停':from==='finish'?'返回成绩':from==='valley'?'返回山谷':'继续滑行'
    $('leavePhoto').lastElementChild.textContent=label
    $('leavePhoto').setAttribute('aria-label',label)
    $('saved').textContent=''
    presets(0)
  }
  function close(){
    clear()
    clearTimeout(settle)
    preview.hidden=true
    preview.width=preview.height=1
    view=pose=world=renderer=replay=encounter=clip=null
  }
  function markTricks(){
    shots=film.hidden?[]:trickHighlights(replay)
    selected=-1
    shown=undefined
    pick.hidden=!shots.length
    pick.title=shots.length===1?'定格特技 K':'定格特技, 再按查看上一跳 K'
    marks.replaceChildren()
    const span=replay.end-replay.start
    for(const shot of shots){
      const segment=document.createElement('span')
      segment.style.left=100*(shot.start-replay.start)/span+'%'
      segment.style.width=100*(shot.end-shot.start)/span+'%'
      const offset=(shot.at-shot.start)/(shot.end-shot.start||1)
      segment.style.setProperty('--pose',100*offset+'%')
      if(shot.failed)segment.className='missed'
      marks.append(segment)
    }
  }
  function showTrick(){
    const index=shots.findIndex(s=>pose.at>=s.start&&pose.at<=s.end)
    const shot=shots[index]
    if(index!==shown){
      shown=index
      Array.from(marks.children).forEach((mark,i)=>mark.classList.toggle('current',i===index))
      const result=!shot?'':shot.failed?'失衡':shot.score===null?'腾空中':'+'+shot.score
      $('trickLabel').textContent=shot?shot.name:'特技定格'
      $('trickPoints').textContent=result
      $('trickCount').textContent=shots.length===1?'':shot?(index+1)+' / '+shots.length:shots.length+' 跳'
      pick.classList.toggle('missed',!!shot?.failed)
      pick.setAttribute('aria-label',shot?pick.title+', '+shot.name+' '+result:pick.title)
    }
    return shot
  }
  function highlight(){
    if(!shots.length)return
    if(watching())presets(0)
    // Step back through each jump, starting with the one under the
    // cursor or the last one before it. Wrap at the start of the film.
    let index=selected
    if(index<0){
      index=shots.length-1
      while(index>0&&shots[index].start>pose.at)index--
      if(shots[index].start>pose.at)index=shots.length-1
    }else index=(index+shots.length-1)%shots.length
    skip(shots[index].at)
    selected=index
  }
  function describe(){
    const info=watching()?view.site.name:world.name+' '+Math.round(pose.speed*3.6)+' km/h'
    if($('shotInfo').textContent!==info)$('shotInfo').textContent=info
    if(film.hidden)return
    const remaining=clip.end-pose.at
    const label=remaining<.005?'现在':'-'+remaining.toFixed(2)+' s'
    $('offset').textContent=label
    const trick=!watching()&&shots.length&&showTrick()
    scrub.setAttribute('aria-valuetext',trick?label+', '+trick.name:label)
    scrub.value=10000*(1-remaining/(clip.end-clip.start||1))
    scrub.style.setProperty('--played',scrub.value/100+'%')
  }
  function seek(time){
    if(film.hidden)return
    selected=-1
    pose=replay.sample(Math.max(clip.start,Math.min(clip.end,time)))
    describe()
    invalidate()
    if(pose.at>=clip.end)pause()
  }
  function pause(){
    if(!playing)return
    playing=false
    if(composite())invalidate()
    toggle.innerHTML=icon('play')+'回看'
    toggle.title='播放回看 P'
    toggle.setAttribute('aria-pressed','false')
  }
  function play(){
    if(film.hidden)return
    if(playing){pause();return}
    if(pose.at>=clip.end-.001)seek(clip.start)
    playing=true
    toggle.innerHTML=icon('pause')+'暂停'
    toggle.title='暂停回看 P'
    toggle.setAttribute('aria-pressed','true')
  }
  function rate(){
    scale=scale===1?.25:scale*2
    $('playRate').textContent=scale+'×'
  }
  function skip(t){
    pause()
    seek(t)
  }
  function focus(){
    portrait=!portrait
    $('aperture').setAttribute('aria-pressed',portrait)
    status(portrait?'浅景深 对焦'+(watching()?view.site.name:'滑手'):'全景深')
    invalidate()
  }
  function pan(){
    if(tracking.hidden)return
    panning=!panning
    tracking.setAttribute('aria-pressed',panning)
    status(panning?'追拍 定格后显影':'关闭追拍')
    invalidate()
  }
  function frame(){
    const place=watching()?frameWildlife:compose
    return place(camera,world,pose,view,frameWidth,frameHeight)
  }
  function subject(){
    if(!world.explore)return null
    const image=composition(camera,world,pose,watching()?view.site:undefined)
    return world.session&&image?.site.entry!=null?null:image
  }
  function showRating(image){
    rating.hidden=!image
    journal.hidden=!image&&!encounter
    if(!image)return
    const {site,score}=image
    const prior=world.album[site.id]
    const action=!prior?'拍摄收录':prior.score>score?'保留高分':'重拍更新'
    if($('shotPlace').textContent!==site.name)$('shotPlace').textContent=site.name
    const stars='★'.repeat(score)+'☆'.repeat(3-score)
    if($('shotStars').textContent!==stars)$('shotStars').textContent=stars
    if($('shotAction').textContent!==action)$('shotAction').textContent=action
  }
  // Only accumulate after the camera comes to rest. All samples are
  // new 3D renders, including foreground occlusion and transparent snow.
  function exposure(count){
    const distance=frame()
    if(!composite()){
      draw(camera,pose)
      opaque(renderer)
      return canvas
    }
    preview.width=canvas.width
    preview.height=canvas.height
    // Small weights late in the exposure accumulate rounding error in
    // eight-bit channels. Older canvases ignore the precision hint.
    const c=preview.getContext('2d',{alpha:false,colorType:'float16'})
    function accumulate(i,sample=pose){
      draw(camera,sample)
      opaque(renderer)
      c.globalAlpha=1/(i+1)
      c.drawImage(canvas,0,0)
    }
    if(follows()){
      try{
        panShot(camera,distance,count,accumulate,{portrait,pose,replay,track})
      }finally{
        draw(camera,pose)
      }
    }else expose(camera,distance,count,accumulate)
    return preview
  }
  function render(){
    clearTimeout(settle)
    preview.hidden=true
    frame()
    draw(camera,pose)
    if(world.explore)showRating(subject())
    if(composite()&&!playing)settle=setTimeout(()=>{
      if(!active()||document.hidden)return
      exposure(16)
      preview.hidden=false
    },140)
  }
  function status(text){
    clearTimeout(timeout)
    $('saved').textContent=text
    timeout=setTimeout(()=>{$('saved').textContent=''},2800)
  }
  function capture(){
    if(save.disabled||!active())return
    pause()
    clearTimeout(settle)
    save.disabled=true
    const current=world
    let note=''
    const result=savePng(renderer,world.slug,()=>{
      const source=exposure(32)
      const photo=subject()
      if(photo){
        // Copy the exact exposure while the WebGL buffer still contains it.
        // Album storage failure must never prevent the full PNG download.
        try{
          const {site,point,score}=photo
          const outcome=world.photograph(site.id,{image:thumbnail(source),score,weather:pose.weather,
            altitude:Math.round(world.altitude+point.y)})
          note={added:'收录 '+site.name,replaced:'更新 '+site.name,session:'仅本次收录',
            kept:'影集保留高分',invalid:'未能收录'}[outcome]
          showRating(photo)
        }catch{note='未能收录'}
      }
      return source
    })
    if(composite())preview.hidden=false
    else render()
    result.then(size=>{
      if(current===world)status(note?note+'  /  '+size:'已生成照片 '+size)
    },()=>{
      if(current!==world)return
      status('未能生成照片')
      invalidate()
    }).finally(()=>{save.disabled=false})
  }
  function grid(){
    const state=$('grid').classList.toggle('visible')
    $('gridSwitch').setAttribute('aria-pressed',state)
  }
  angles.forEach((button,i)=>button.onclick=()=>presets(i))
  $('leavePhoto').onclick=exit
  $('gridSwitch').onclick=grid
  $('aperture').onclick=focus
  tracking.onclick=pan
  $('hidePhoto').onclick=clean
  $('closer').onclick=()=>update(0,0,1/1.23)
  $('farther').onclick=()=>update(0,0,1.23)
  zoom.oninput=()=>update(0,0,view.far*(view.near/view.far)**(zoom.value/100)/view.radius)
  scrub.onpointerdown=pause
  scrub.oninput=()=>skip(clip.start+scrub.value/10000*(clip.end-clip.start))
  toggle.onclick=play
  pick.onclick=highlight
  field.onclick=wildlife
  $('playRate').onclick=rate
  save.onclick=capture
  const gap=()=>{
    const [a,b]=points.values()
    return Math.max(8,Math.hypot(a.x-b.x,a.y-b.y))
  }
  const set=e=>points.set(e.pointerId,{x:e.clientX,y:e.clientY})
  canvas.addEventListener('pointerdown',e=>{
    if(!active()||e.button!==0||points.size>=2)return
    canvas.setPointerCapture(e.pointerId)
    set(e)
  })
  canvas.addEventListener('pointermove',e=>{
    const last=points.get(e.pointerId)
    if(!active()||!last)return
    const pinch=points.size===2,before=pinch?gap():1
    set(e)
    if(pinch)update(0,0,before/gap())
    else{
      const rad=Math.PI/Math.min(canvas.clientWidth,canvas.clientHeight*1.33)
      update((last.x-e.clientX)*rad,(e.clientY-last.y)*rad*.67,1)
    }
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    canvas.addEventListener(type,e=>points.delete(e.pointerId))
  }
  canvas.addEventListener('wheel',e=>{
    if(!active())return
    e.preventDefault()
    const d=e.deltaY*(e.deltaMode?16:1)
    update(0,0,Math.exp(Math.max(-.35,Math.min(.35,d*.0019))))
  },{passive:false})
  function key(e){
    const k=e.code
    if(k==='Enter'&&e.target instanceof HTMLButtonElement)return
    if((e.target===zoom||e.target===scrub)&&k.startsWith('Arrow'))return
    if(['KeyJ','KeyL','Comma','Period','Home','End'].includes(k)){
      e.preventDefault()
      if(k==='Home'||k==='End')skip(k==='Home'?clip.start:clip.end)
      else skip(pose.at+(k==='KeyJ'?-.25:k==='KeyL'?.25:k==='Comma'?-1/60:1/60))
      return
    }
    if(slideKeys.includes(k)){
      e.preventDefault()
      // A tap can start and end between two animation frames.
      if(e.repeat)return
      if(!keys.has(k)){
        const az=(k==='ArrowRight')-(k==='ArrowLeft'),rise=(k==='ArrowUp')-(k==='ArrowDown')
        const zoomOut=k==='Minus'||k==='NumpadSubtract'
        update(.038*az,.021*rise,az||rise?1:zoomOut?1.035:1/1.035)
      }
      keys.add(k)
      return
    }
    if(k==='Space')e.preventDefault()
    if(e.repeat)return
    if(k==='Escape'||k==='KeyV')exit()
    if(k==='KeyH')clean()
    if(k==='KeyG')grid()
    if(k==='KeyB')focus()
    if(k==='KeyM')pan()
    if(k==='KeyP')play()
    if(k==='KeyK')highlight()
    if(k==='Digit7')wildlife()
    if(k==='KeyT')rate()
    if(k==='Space')capture()
    if(/^Digit[1-6]$/.test(k))presets(+k.slice(-1)-1)
  }
  function advance(dt,pad){
    if(pad.action==='highlight'&&shots.length)return
    if(pad.scrub)skip(pose.at+3*dt*pad.scrub)
    else if(playing&&dt>0)seek(pose.at+dt*scale)
    const az=keys.has('ArrowRight')-keys.has('ArrowLeft')+pad.turn
    const rise=keys.has('ArrowUp')-keys.has('ArrowDown')+(pad.tilt||0)
    const change=keys.has('Minus')+keys.has('NumpadSubtract')-keys.has('Equal')-keys.has('NumpadAdd')+pad.brake-pad.tuck
    if(az||rise||change)update(2.34*dt*az,1.27*dt*rise,Math.exp(change*1.28*dt))
  }
  return {open,clear,close,render,key,capture,advance,play,rate,highlight,wildlife,
    up:k=>keys.delete(k),cycle:()=>presets((view.index+1)%(angles.length+Number(!!encounter)))}
}
