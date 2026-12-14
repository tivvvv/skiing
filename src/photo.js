import {PerspectiveCamera} from 'three'
import {viewpoint,adjustLens,compose,exportRatio,expose} from './lens.js'
import {icon} from './icons.js'

const $=id=>document.getElementById(id)
const slideKeys=['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Equal','Minus','NumpadAdd','NumpadSubtract']

// The film clock can move independently of the live run. The shutter
// always takes one still and never advances the simulation.
export function photoStudio({invalidate,exit,clean,draw}){
  const camera=new PerspectiveCamera(42,1,.12,35000)
  const keys=new Set(),points=new Map()
  const canvas=$('view'),zoom=$('zoom'),save=$('capture')
  const preview=$('depthPreview')
  const film=$('film'),scrub=$('scrub'),toggle=$('playback')
  const angles=Array.from($('angles').children)
  let view,pose,world,renderer,timeout,settle,portrait=false
  let replay,playing=false,scale=.5
  const active=()=>document.body.dataset.mode==='photo'
  function clear(){
    points.clear()
    keys.clear()
    pause()
  }
  function presets(i){
    view=viewpoint(i,pose,replay,world)
    angles.forEach((a,j)=>a.setAttribute('aria-pressed',j===i))
    update(0,0,1)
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
    film.hidden=replay.end-replay.start<.18
    describe()
    const label=from==='pause'?'返回暂停':from==='finish'?'返回成绩':'继续滑行'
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
    view=pose=world=renderer=replay=null
  }
  function describe(){
    const info=world.name+' '+Math.round(pose.speed*3.6)+' km/h'
    if($('shotInfo').textContent!==info)$('shotInfo').textContent=info
    if(film.hidden)return
    const remaining=replay.end-pose.at
    const label=remaining<.005?'现在':'-'+remaining.toFixed(2)+' s'
    $('offset').textContent=label
    scrub.setAttribute('aria-valuetext',label)
    scrub.value=10000*(1-remaining/(replay.end-replay.start))
    scrub.style.setProperty('--played',scrub.value/100+'%')
  }
  function seek(time){
    if(film.hidden)return
    pose=replay.sample(time)
    describe()
    invalidate()
    if(pose.at>=replay.end)pause()
  }
  function pause(){
    if(!playing)return
    playing=false
    if(portrait)invalidate()
    toggle.innerHTML=icon('play')+'回看'
    toggle.title='播放回看 P'
    toggle.setAttribute('aria-pressed','false')
  }
  function play(){
    if(film.hidden)return
    if(playing){pause();return}
    if(pose.at>=replay.end-.001)seek(replay.start)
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
    status(portrait?'浅景深 对焦滑手':'全景深')
    invalidate()
  }
  // Only accumulate after the camera comes to rest. All samples are
  // new 3D renders, including foreground occlusion and transparent snow.
  function exposure(count){
    const distance=compose(camera,world,pose,view,innerWidth,innerHeight)
    if(!portrait){
      draw(camera,pose)
      // Alpha-to-coverage can leave partial alpha in tree silhouettes
      // even though the displayed scene already contains the background.
      // Keep its resolved colour and make the downloaded photo opaque.
      const gl=renderer.getContext()
      const mask=gl.getParameter(gl.COLOR_WRITEMASK)
      try{
        gl.colorMask(false,false,false,true)
        gl.clearBufferfv(gl.COLOR,0,[0,0,0,1])
      }finally{
        gl.colorMask(...mask)
      }
      return canvas
    }
    preview.width=canvas.width
    preview.height=canvas.height
    const c=preview.getContext('2d',{alpha:false})
    expose(camera,distance,count,i=>{
      draw(camera,pose)
      c.globalAlpha=1/(i+1)
      c.drawImage(canvas,0,0)
    })
    return preview
  }
  function render(){
    clearTimeout(settle)
    preview.hidden=true
    compose(camera,world,pose,view,innerWidth,innerHeight)
    draw(camera,pose)
    if(portrait&&!playing)settle=setTimeout(()=>{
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
    let keepPreview=false
    const gl=renderer.getContext()
    const ratio=renderer.getPixelRatio()
    const mobile=matchMedia('(pointer:coarse)').matches
    const exportScale=exportRatio(innerWidth,innerHeight,mobile,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
    const file='Alpenglow-'+world.slug.replaceAll(' ','-')+'-'+Date.now()+'.png'
    try{
      // Render at the target resolution, even when the game has reduced
      // its resolution. Grab the drawing buffer before the frame presents.
      renderer.setDrawingBufferSize(innerWidth,innerHeight,exportScale)
      const image=exposure(32)
      const {width,height}=canvas
      if(gl.isContextLost())throw new Error('No drawing buffer')
      image.toBlob(blob=>{
        save.disabled=false
        if(!blob){status('未能生成照片');return}
        const link=document.createElement('a')
        link.href=URL.createObjectURL(blob)
        link.download=file
        document.body.append(link)
        link.click()
        link.remove()
        setTimeout(()=>URL.revokeObjectURL(link.href),60000)
        status('已生成照片 '+width+' × '+height)
      },'image/png')
      keepPreview=portrait
    }catch{
      save.disabled=false
      status('未能生成照片')
    }finally{
      renderer.setDrawingBufferSize(innerWidth,innerHeight,ratio)
      if(keepPreview)preview.hidden=false
      else render()
    }
  }
  function grid(){
    const state=$('grid').classList.toggle('visible')
    $('gridSwitch').setAttribute('aria-pressed',state)
  }
  angles.forEach((button,i)=>button.onclick=()=>presets(i))
  $('leavePhoto').onclick=exit
  $('gridSwitch').onclick=grid
  $('aperture').onclick=focus
  $('hidePhoto').onclick=clean
  $('closer').onclick=()=>update(0,0,1/1.23)
  $('farther').onclick=()=>update(0,0,1.23)
  zoom.oninput=()=>update(0,0,view.far*(view.near/view.far)**(zoom.value/100)/view.radius)
  scrub.onpointerdown=pause
  scrub.oninput=()=>skip(replay.start+scrub.value/10000*(replay.end-replay.start))
  toggle.onclick=play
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
      const rad=Math.PI/Math.min(innerWidth,innerHeight*1.33)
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
      if(k==='Home'||k==='End')skip(k==='Home'?replay.start:replay.end)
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
    if(k==='KeyP')play()
    if(k==='KeyT')rate()
    if(k==='Space')capture()
    if(/^Digit[1-6]$/.test(k))presets(+k.slice(-1)-1)
  }
  function advance(dt,pad){
    if(pad.scrub)skip(pose.at+3*dt*pad.scrub)
    else if(playing&&dt>0)seek(pose.at+dt*scale)
    const az=keys.has('ArrowRight')-keys.has('ArrowLeft')+pad.turn
    const rise=keys.has('ArrowUp')-keys.has('ArrowDown')+(pad.tilt||0)
    const change=keys.has('Minus')+keys.has('NumpadSubtract')-keys.has('Equal')-keys.has('NumpadAdd')+pad.brake-pad.tuck
    if(az||rise||change)update(2.34*dt*az,1.27*dt*rise,Math.exp(change*1.28*dt))
  }
  return {open,clear,close,render,key,capture,advance,play,rate,up:k=>keys.delete(k),cycle:()=>presets((view.index+1)%angles.length)}
}
