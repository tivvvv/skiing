import * as T from 'three'
import {course,createRun,clamp,routes} from './world.js'
import {atmosphere,terrain,loadSkies} from './alpine.js'
import {seracs} from './seracs.js'
import {piste} from './piste.js'
import {createRider,placeRider} from './rider.js'
import {createEffects} from './effects.js'
import {createForest} from './forest.js'
import {createLodges} from './lodges.js'
import {createLift} from './lift.js'
import {icon} from './icons.js'
import {routeMap} from './minimap.js'
import {resolution} from './quality.js'
import {cameraRig} from './camera.js'
import {motionClock} from './motion.js'
import {controls,bindTouch} from './controls.js'
import {createGamepad} from './gamepad.js'
import {sessionSettings} from './session.js'
import {photoStudio} from './photo.js'
import {createReplay} from './replay.js'
import {bindRiderShadow} from './snowprint.js'

const $=s=>document.getElementById(s)
const obj=(k,v)=>{if($(k).textContent!==v)$(k).textContent=v}
const click=(id,f)=>$(id).addEventListener('click',f)
const input=controls(),pad=createGamepad()
// Reuse the static height fields and their baked shadows when previewing
// another route. The live skier, gates and controls reset independently.
const courses=routes.map((_,i)=>course(i))
const paintTouch=bindTouch(document.querySelector('.touch'),input)
let hidden=false,usingPad=false,connected=false
const bests={}
let saved
try{
  saved=JSON.parse(localStorage.getItem('alpenglow-options-v1'))
  Object.assign(bests,JSON.parse(localStorage.getItem('alpenglow-pb-v1')))
}catch{}
const {weather,cfg}=sessionSettings(saved)
$('weather').innerHTML=icon(['sun','dusk','snow','moon'][weather])+['晴空','晚霞','飘雪','极光'][weather]
function save(){
  try{
    localStorage.setItem('alpenglow-options-v1',JSON.stringify(cfg))
    localStorage.setItem('alpenglow-pb-v1',JSON.stringify(bests))
  }catch{}
}
const clock=t=>{
  const c=Math.floor(t*100+.000001),nn=x=>String(Math.floor(x)).padStart(2,'0')
  return nn(c/6000)+':'+nn(c/100%60)+'.'+nn(c%100)
}
let scene,camera,renderer,rider,world,run,p,fx,land,sky,forest,lift,lodges,drawMap,updatePiste,updateIce,mode='menu'
let elapsed=0,transition=0,rig,stale=true
let last=0,motion,driving,quality,nextResize=false
let displayed,previousMode,previousClean,photoTime,rewound
const replay=createReplay()
const studio=photoStudio({
  invalidate:()=>{stale=true},exit:leavePhoto,clean:toggleHud,
  draw(lens,pose){
    land.update(pose.s,lens)
    sky(lens,pose,weather,pose.at,renderer.domElement.height,renderer.domElement.width)
    // Changing the lens (including aperture samples) must never advance
    // a recording. Rebuild moving scenery only when its clock changes.
    if(photoTime!==pose.at){
      pose.weather=weather
      placeRider(rider.root,world.height,pose,pose.transition)
      if(!rider.seek(pose,pose.riderTime))rider.update(pose,0,elapsed)
      lift.update(pose.at,pose,290)
      lodges.update(pose.s,pose.at,290)
      forest.update(pose.s,pose.x,pose.y-pose.sink,290)
      updateIce?.(pose)
      updatePiste?.(pose,pose.at,290,true)
      if(pose.at<replay.end){
        fx.seek(pose,replay.frames)
        rewound=true
      }else if(rewound){
        fx.resume(pose,elapsed)
        rewound=false
      }
      // In Three r180 the previous shadow pass and the next colour
      // pass share a frame ID. After a seek, a flag may have left the
      // shadow frustum and still need its new vertex data uploaded.
      if(renderer.shadowMap.enabled)renderer.info.render.frame++
      photoTime=pose.at
    }
    renderer.render(scene,lens)
  }
})
const map=$('map').getContext('2d'),rail=$('rail').getTotalLength()
$('needle').style.strokeDasharray=rail
function resize(){
  quality=resolution(innerWidth,innerHeight,devicePixelRatio,cfg.q)
  renderer.setDrawingBufferSize(innerWidth,innerHeight,quality.ratio)
  const shadows=cfg.q!==1
  if(renderer.shadowMap.enabled!==shadows){
    renderer.shadowMap.enabled=shadows
    // r180 bakes USE_SHADOWMAP into each material program. A quality
    // switch must not leave a frozen shadow from the last rendered frame.
    const materials=new Set()
    rig?.reveal()
    scene?.traverse(({material})=>{
      if(Array.isArray(material))for(const m of material)materials.add(m)
      else if(material)materials.add(material)
    })
    for(const m of materials)m.needsUpdate=true
  }
  camera.aspect=innerWidth/innerHeight
  camera.updateProjectionMatrix()
  stale=true
}
function release(){
  if(!scene)return
  fx.dispose()
  const released=new Set()
  scene.traverse(m=>{
    m.geometry?.dispose()
    if(m.isInstancedMesh)m.dispose()
    if(m.isLight)m.dispose?.()
    if(!m.material)return
    for(const a of [].concat(m.material)){
      if(released.has(a))continue
      released.add(a)
      if(!a.map?.isRenderTargetTexture)a.map?.dispose()
      a.dispose()
    }
  })
  renderer.renderLists.dispose()
}
function load(i){
  release()
  world=courses[i]
  drawMap=routeMap(world,map)
  scene=new T.Scene()
  sky=atmosphere(scene,world)
  updateIce=world.freeride?seracs(scene,world):null

  updatePiste=world.freeride?null:piste(scene,world)
  if(world.freeride){
    lift=lodges=forest={obstacles:[],update(){}}
  }else{
    lift=createLift(scene,world)
    lodges=createLodges(scene,world)
    forest=createForest(scene,world)
  }
  document.body.classList.toggle('offpiste',!!world.freeride)
  obj('total',String(routes.length).padStart(2,'0'))
  updateHint()
  land=terrain(scene,world,forest.obstacles);land.update(0)
  fx=createEffects(scene,world)
  rider=createRider(scene.userData.lamplight,scene.userData.skyUniforms,land.snowAt)
  scene.add(rider.root)
  bindRiderShadow(scene,rider.root)
  rig=cameraRig(camera,world,rider.root,lodges.obstacles)
  run=createRun(world,[...forest.obstacles,...lift.obstacles,...lodges.obstacles])
  p=run.p
  motion=motionClock(run)
  obj('index','0'+(i+1))
  obj('slug',world.slug);obj('name',world.name);obj('current',world.name)
  obj('length',(world.length/1000).toFixed(2)+' km')
  obj('level',world.freeride?'自由滑行':world.level+'雪道')
  $('level').className=['blue','green','black','basin'][i]
  obj('drop','落差 '+world.drop+' m')
  home()
}
function setMode(next,keepRun=false){
  mode=next;document.body.dataset.mode=next;hidden=false;document.body.classList.remove("clean")
  $('overlay').hidden=next==='menu'||next==='run'||next==='photo'
  $('panel').scrollTop=0
  if(next!=='run')$('edge').className=''
  document.querySelector('.toolbar').inert=!$('overlay').hidden||next==='photo'
  resetInput(keepRun)
  last=performance.now()
  fx.sound(cfg.on&&mode==='run')
  stale=true
}
function recordKey(){return world.seed+(cfg.board?"-board":"-skis")}
function personal(value){return world.freeride?Math.floor(value)+' m':clock(value)}
function resetTrail(){
  fx.reset()
  replay.clear()
  rider.clearHistory()
}
function home(){
  run.reset();resetTrail();p.board=cfg.board
  transition=0
  rig.reset(p)
  setMode('menu')
  const best=bests[recordKey()]
  obj('best',best?(world.freeride?'最佳刻滑 ':'个人最佳 ')+personal(best):world.freeride?'无旗门, 连续压刃过弯可累计刻滑距离':'')
}
function start(){
  run.reset();resetTrail();p.board=cfg.board
  p.idle=false;p.speed=4
  transition=mode==='menu'&&cfg.cam!==2?0:1
  rig.reset(p)
  setMode('run')
}
function show(type){
  const end=type==='finish',settings=type==='settings'
  setMode(type,type==='pause')
  obj('sub',end?'FINISH  /  '+world.slug:settings?'PREFERENCES':'PAUSED  /  '+world.slug)
  obj('modalTitle',end?'抵达终点':settings?'滑行设置':'已暂停')
  obj('continue',end?'再滑一次':settings?'完成':'继续滑行')
  $('options').hidden=end
  $('result').hidden=!end
  document.querySelector('.foot').hidden=settings
  $('again').hidden=end;$('recover').hidden=end
  if(end){
    const best=bests[recordKey()]
    const score=world.freeride?p.carveMetres:p.time
    const record=world.freeride?score>(best||0):!best||score<best
    if(record){bests[recordKey()]=score;save()}
    $('result').innerHTML=[
      ['本次用时',clock(p.time)],world.freeride?['刻滑距离',personal(p.carveMetres)]:['穿过旗门',p.hits+' / '+world.gates.length],
      world.freeride?['最长单弯刻滑',personal(p.longestArc)]:['最多连续穿旗',p.bestStreak+' 道'],
      ['最高速度',Math.round(p.bestSpeed*3.6)+' km/h'],['最长腾空',p.maxAir.toFixed(2)+' s'],
      [record?'新的个人最佳':'个人最佳',personal(bests[recordKey()]||0)]
    ].map(([a,b])=>'<div class="line">'+a+'<strong>'+b+'</strong></div>').join('')
  }
}
function resume(){
  if(mode==='finish')start()
  else if(mode==='settings')home()
  else if(mode==='pause')setMode('run',true)
}
function cycle(dir){
  if(mode==='menu')load((world.index+dir+routes.length)%routes.length)
}
function toggleSound(){
  cfg.on=!cfg.on;sync();save()
  fx.sound(cfg.on&&mode==='run')
}
function sync(){
  $('skis').setAttribute('aria-pressed',!cfg.board)
  $('board').setAttribute('aria-pressed',cfg.board)
  $('audio').innerHTML=icon(cfg.on?'sound':'mute')
  $('audio').setAttribute('aria-pressed',cfg.on)
  $('camSelect').selectedIndex=cfg.cam;$('quality').selectedIndex=cfg.q
  $('soundToggle').checked=cfg.on;$('assist').checked=cfg.assist
}
function cycleCamera(){
  cfg.cam=(cfg.cam+1)%3
  sync();save()
  p.notice=['跟随视角','远景视角','第一人称'][cfg.cam]
  p.noticeT=1
}
function toggleHud(){
  hidden=!hidden
  document.body.classList.toggle('clean',hidden)
}
function takePhoto(){
  if(mode!=='run'&&mode!=='pause'&&mode!=='finish')return
  if(stale&&!replay.frames.length)frame(0)
  const pose=replay.sample(replay.end)??{...displayed,at:elapsed,flow:fx.flow,transition}
  previousMode=mode;previousClean=hidden
  setMode('photo',previousMode!=='finish')
  rig.reveal()
  photoTime=undefined
  rewound=false
  studio.open({...world,lodges:lodges.obstacles},pose,renderer,previousMode,replay)
}
function leavePhoto(){
  if(mode!=='photo')return
  studio.close()
  if(rewound){
    fx.resume(displayed,elapsed)
    if(renderer.shadowMap.enabled)renderer.info.render.frame++
  }
  // Do not call show('finish') here. It would re-enter the scoring path.
  setMode(previousMode,previousMode!=='finish')
  if(previousClean)toggleHud()
}
async function fullscreen(){
  try{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }catch{ $('fullscreen').hidden=true }
}
if(!document.fullscreenEnabled)$('fullscreen').hidden=true
document.addEventListener('fullscreenchange',()=>{$('fullscreen').innerHTML=icon(document.fullscreenElement?'exit':'full')})
click('skis',()=>{cfg.board=false;home();sync();save()})
click('board',()=>{cfg.board=true;home();sync();save()})
function recover(){
  run.recover();resetInput();resetTrail();rig.reset(p)
}
click('recover',()=>{recover();resume()})
click('fullscreen',fullscreen);click('camera',cycleCamera);click('pause',()=>show('pause'))
click('photo',takePhoto);click('pausePhoto',takePhoto)
click('audio',toggleSound);click('settings',()=>show('settings'))
click('next',()=>cycle(1));click('prev',()=>cycle(-1));click('start',start)
click('again',start);click('continue',resume);click('home',home)
$('camSelect').onchange=e=>{cfg.cam=e.target.selectedIndex;save();stale=true}
$('quality').onchange=e=>{cfg.q=e.target.selectedIndex;resize();save()}
$('assist').onchange=e=>{cfg.assist=e.target.checked;save()}
$('soundToggle').onchange=toggleSound
function resetInput(keepRun=false){
  // A pause (including a detour into the photo studio) continues the same
  // run. A restart from the same panel needs fresh keys and fresh timing.
  input.clear(keepRun)
  paintTouch()
  if(keepRun)motion.pause()
  else motion?.reset()
}
function updateHint(){
  const touch=!usingPad&&matchMedia('(pointer:coarse)').matches
  const back=usingPad?'LB':touch?'"后压"':'Shift'
  const guide=world.freeride
    ? '稳定压刃过弯可累计刻滑距离, 按住 '+back+' 后移重心, 帮助雪板浮起.'
    : '从同色双旗之间穿过. 小地图预估松开转向后的路线, 青色表示对准, 黄色表示偏离. 转向辅助会帮你回到雪道中央.'
  obj('hint',(touch?'滑动左侧方向条控制转弯幅度. ':'')+guide)
}
function usePad(value){
  if(usingPad===value)return
  usingPad=value
  document.body.classList.toggle('gamepad',value)
  updateHint()
}
function pollPad(){
  let pads
  if(!document.hidden&&document.hasFocus()){
    try{pads=navigator.getGamepads?.()}catch{}
  }
  const state=pad.poll(pads,mode)
  if(!state.active)usePad(false)
  else if(!connected||state.action||state.turn||state.tilt||state.scrub||state.tuck||state.brake||state.back||state.jump)usePad(true)
  connected=state.active
  switch(state.action){
    case 'next':cycle(1);break
    case 'prev':cycle(-1);break
    case 'equipment':$(cfg.board?'skis':'board').click();break
    case 'start':case 'again':start();break
    case 'camera':cycleCamera();break
    case 'photo':takePhoto();break
    case 'exitPhoto':leavePhoto();break
    case 'capture':studio.capture();break
    case 'angle':studio.cycle();break
    case 'play':studio.play();break
    case 'rate':studio.rate();break
    case 'recover':recover();break
    case 'clean':toggleHud();break
    case 'pause':show('pause');break
    case 'disconnected':show('pause');obj('modalTitle','手柄已断开');break
    case 'resume':resume();break
    case 'home':home();break
  }
  return state
}
window.addEventListener('pointerdown',e=>{
  usePad(false)
  if((e.pointerType==='touch'||mode==='photo')&&hidden)toggleHud()
},true)
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing||e.keyCode===229||!run)return
  usePad(false)
  const k=e.code
  if(mode==='photo'){studio.key(e);return}
  if(k==='Escape'){
    if(e.repeat)return
    if(mode==='run')show('pause')
    else if(mode==='settings'||mode==='pause')resume()
    return
  }
  if(e.target instanceof HTMLSelectElement||e.target instanceof HTMLInputElement){
    // Adjusting a pause option leaves focus on its control. Keep native
    // editing and dropdown navigation, but let P resume and V open replay.
    if(mode!=='pause'||(k!=='KeyP'&&k!=='KeyV'))return
    if(!e.target.matches('#options select, #options input[type="checkbox"]'))return
    if(CSS.supports('selector(:open)')&&e.target.matches(':open'))return
    e.preventDefault()
  }
  if(k==='Enter'&&e.target instanceof HTMLButtonElement)return
  if(['Space','ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Enter'].includes(k))e.preventDefault()
  if(e.repeat)return
  if(k==='KeyV'){takePhoto();return}
  if(mode==='menu'){
    if(['KeyA','ArrowLeft'].includes(k))cycle(-1)
    if(['KeyD','ArrowRight'].includes(k))cycle(1)
    // start() clears the last run. Keep the launch key depressed until
    // its real keyup, without converting Space into a first-frame jump.
    if(k==='KeyW'||k==='ArrowUp'){start();input.down(k)}
    else if(k==='Enter'||k==='Space')start()
  }else if(mode==='run'){
    input.down(k)
    if(k==='KeyH')toggleHud()
    if(k==='KeyC')cycleCamera()
    if(k==='KeyR')recover()
    if(k==='KeyP')show('pause')
  }else if(k==='Enter'||(mode==='pause'&&k==='KeyP'))resume()
  if(k==='KeyF')fullscreen()
  if(k==='KeyM')toggleSound()
})
window.addEventListener('keyup',e=>{input.up(e.code);studio.up(e.code)})
window.addEventListener('resize',()=>{nextResize=true})
function suspend(){
  pad.reset()
  studio.clear()
  // A key released in another window may never send us its keyup.
  resetInput()
  if(mode==='run')show('pause')
}
window.addEventListener('blur',suspend)
document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend()})
function arcLabel(distance){
  obj('turn',(distance>0?'右弯':'左弯')+'  +'+personal(Math.abs(distance)))
}
function drawEdge(){
  const e=$('edge')
  const slip=!p.carving&&Math.abs(p.slip)>.31&&p.speed>4&&p.brake<.15&&p.air<.02
  // Leave the completed arc in place briefly, without awarding extra
  // distance for the flat transition between the two edges.
  if(!slip&&p.arcMetres<1){
    if(e.classList.contains('engaged')&&!e.classList.contains('slipping')&&Math.abs(p.lastArc)>=1)arcLabel(p.lastArc)
    e.classList.remove('engaged')
    return
  }
  e.style.setProperty('--lean',p.carve.toFixed(2))
  e.classList.toggle('slipping',slip)
  e.classList.add('engaged')
  if(slip)obj('turn','侧滑')
  else arcLabel(p.carving*p.arcMetres)
}
function drawCrossing(){
  const split=$('crossing')
  const recent=p.time-p.gateAt<1.5
  split.classList.toggle('recent',recent)
  if(!recent)return
  split.classList.toggle('miss',!!p.miss)
  if(p.miss){
    const distance=Math.abs(p.miss)
    obj('crossing',(p.miss<0?'偏左 ':'偏右 ')+(distance<.1?'< 0.1':distance.toFixed(1))+' m')
  }else obj('crossing',p.streak>1?'连穿 '+p.streak+' 道':'穿旗成功')
}
function hud(){
  obj('time',clock(p.time));obj('toend','距终点 '+Math.ceil(world.length-p.s)+' m')
  obj('gate',world.freeride?'刻滑 '+personal(p.carveMetres):p.hits+' / '+world.gates.length)
  if(world.freeride)drawEdge()
  else drawCrossing()
  $('bar').style.width=(100*p.s/world.length)+'%'
  $('needle').style.strokeDashoffset=rail*(1-clamp(p.speed*3.6/140))
  obj('speed',String(Math.round(p.speed*3.6)))
  obj('snow',p.air>.15?'腾空':p.brake>.4?'制动':p.powder>.5?(p.back>.4?'后压 ':'下陷 ')+Math.round(p.sink*100)+' cm':p.pole?'撑杖':p.tuck>.4?'收身':'压雪道')
  obj('notice',p.noticeT>0?p.notice:'')
  $('help').style.opacity=p.time<7?1:0
  obj('alt',Math.round(world.altitude+p.y)+' m')
  $('impact').style.opacity=p.hit
  drawMap(p,driving)
}
function frame(dt,p=run.p){
  displayed=p
  p.weather=weather
  lift.update(elapsed,p);lodges.update(p.s,elapsed)
  const blend=transition
  placeRider(rider.root,world.height,p,blend)
  p.poleContacts=rider.update(p,dt,elapsed)
  if(mode==='run')rider.record(elapsed)
  if(!p.idle)transition=clamp(transition+dt*1.12)
  rig.update(p,cfg.cam,transition,elapsed,dt,innerWidth,innerHeight)
  land.update(p.s,camera)
  sky(camera,p,weather,elapsed,renderer.domElement.height,renderer.domElement.width)
  forest.update(p.s,p.x,p.y-p.sink,105,!p.idle&&cfg.cam===1)
  updateIce?.(p)
  updatePiste?.(p,elapsed)
  if(dt>0)fx.update(p,dt,elapsed)
  if(mode==='run')replay.record(elapsed,p,blend,fx.flow)
  if(mode==='run'&&!hidden)hud()
  else $('impact').style.opacity=0
  renderer.render(scene,camera)
}
function loop(now){
  requestAnimationFrame(loop)
  if(nextResize){resize();nextResize=false}
  const gamepad=pollPad()
  if(mode==='photo'){
    studio.advance(clamp((now-last)/1000,0,.075),gamepad)
    last=now
    if(stale&&!document.hidden){studio.render();stale=false}
    return
  }
  if(!stale&&(mode!=='run'&&mode!=='menu'||document.hidden))return
  const ms=Math.max(now-last,0)
  if(mode==='menu'&&!stale&&ms<30)return
  const dt=mode==='run'||mode==='menu'?Math.min(.075,ms/1000):0
  last=now;stale=false
  elapsed+=dt
  let pose=mode==='pause'&&replay.frames.length?displayed:p
  if(mode==='run'){
    const recoveries=p.recoveries
    driving=input.sample(cfg.assist,gamepad,world.freeride)
    pose=motion.advance(dt,driving)
    if(p.recoveries!==recoveries){rig.reset(p);resetTrail()}
    if(quality.sample&&p.time>1){
      const scale=quality.sample(ms)
      if(scale!==renderer.getPixelRatio())renderer.setPixelRatio(scale)
    }
  }
  frame(dt,pose)
  if(mode==='run'&&p.done)show('finish')
}
async function init(){
  await loadSkies()
  renderer=new T.WebGLRenderer({canvas:$('view'),antialias:true,powerPreference:'high-performance',alpha:false})
  renderer.shadowMap.type=T.PCFSoftShadowMap
  camera=new T.PerspectiveCamera(48,innerWidth/innerHeight,.16,35000)
  sync();resize();load(0)
  frame(.016)
  $('loading').hidden=true
  requestAnimationFrame(loop)
}
function reportError(e){
  $('status').textContent=/webgl/i.test(e.message)?'无法启用 WebGL 2, 请在支持硬件加速的浏览器中打开.':e.message||'加载失败, 请用浏览器重新打开游戏.'
  $('loading').hidden=false
}
window.addEventListener('error',reportError)
requestAnimationFrame(()=>init().catch(reportError))
