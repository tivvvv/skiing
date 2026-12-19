import * as T from 'three'
import {course,createRun,clamp,routes,smooth} from './world.js'
import {prepareCourses} from './prepare.js'
import {skiSound} from './powder.js'
import {atmosphere,terrain,loadSkies} from './alpine.js'
import {createRival} from './rival.js'
import {clock,liveSplit,timeGap,finishGap} from './timing.js'
import {piste} from './piste.js'
import {netObstacle} from './netline.js'
import {createRider,placeRider} from './rider.js'
import {createEffects} from './effects.js'
import {createForest,prepareForest} from './forest.js'
import {createLodges} from './lodges.js'
import {createLift,mountainLifts} from './lift.js'
import {mountain} from './range.js'
import {expedition,routeWindow} from './expedition.js'
import {landmarks} from './landmarks.js'
import {windgates} from './windgates.js'
import {activityLabel} from './activity.js'
import {wayfinding} from './wayfinding.js'
import {wildlife} from './wildlife.js'
import {panorama} from './valley.js'
import {createArrival} from './arrival.js'
import {createAtlas} from './atlas.js'
import {icon} from './icons.js'
import {routeMap} from './minimap.js'
import {firstJump} from './guide.js'
import {cameraRig} from './camera.js'
import {finishCamera,frameFinish} from './finish.js'
import {finishCard} from './postcard.js'
import {savePng,opaque} from './capture.js'
import {frameWidth,frameHeight,configureDisplay,checkFrame,panelEdge} from './display.js'
import {motionClock} from './motion.js'
import {controls,bindTouch} from './controls.js'
import {BACKFLIP,FRONTFLIP,LEFT_SPIN,RIGHT_SPIN,GRAB,braceWindow} from './stunts.js'
import {createGamepad} from './gamepad.js'
import {sessionSettings,nextWeather} from './session.js'
import {photoStudio} from './photo.js'
import {createReplay} from './replay.js'
import {bindPoleBaskets} from './snowprint.js'
import {aimBeam,beamHaze} from './headlamp.js'

const $=s=>document.getElementById(s)
const obj=(k,v)=>{if($(k).textContent!==v)$(k).textContent=v}
const click=(id,f)=>$(id).addEventListener('click',f)
const input=controls(),pad=createGamepad()
// Reuse the static height fields and their baked shadows when previewing
// another route. The live skier, gates and controls reset independently.
const courses=routes.map((_,i)=>course(i))
const sound=skiSound(),stages=[],scenes=[]
const launchShifts=new Set()
const paintTouch=bindTouch(document.querySelector('.touch'),input)
const coarse=matchMedia('(pointer:coarse)')
const extensions=[
  [BACKFLIP,'X','↓'],[FRONTFLIP,'C','↑'],[LEFT_SPIN,'Q','←'],[RIGHT_SPIN,'E','→'],[GRAB,'G','R3']
].map(([bit,key,stick])=>({bit,key,stick,button:document.querySelector('.tricks [data-key=Key'+key+']')}))
let hidden=false,usingPad=false,connected=false
const bests={}
let saved
try{
  saved=JSON.parse(localStorage.getItem('alpenglow-options-v1'))
  Object.assign(bests,JSON.parse(localStorage.getItem('alpenglow-pb-v1')))
}catch{}
let {weather,cfg}=sessionSettings(saved)
const weatherNames=['晴空','晚霞','飘雪','极光']
function showWeather(){
  $('weather').innerHTML=icon(['sun','dusk','snow','moon'][weather])+weatherNames[weather]
}
showWeather()
function save(){
  try{
    localStorage.setItem('alpenglow-options-v1',JSON.stringify(cfg))
    localStorage.setItem('alpenglow-pb-v1',JSON.stringify(bests))
  }catch{}
}
let scene,camera,renderer,rider,world,run,p,fx,land,sky,forest,lift,lodges,drawMap,updatePiste,rival,mode='menu'
let atlas,trip,ride,rideAge,vista,vistaAge,returnCourse=0
let elapsed=0,transition=0,rig,lamp,stale=true
let last=0,motion,driving
let displayed,previousMode,previousClean,photoTime,modelTime,rewound
const replay=createReplay()
// A tracking shutter needs the actual collar position before calculating
// the lens, including rotations around the rider's centre of mass.
function poseRider(pose,point){
  if(modelTime!==pose.at){
    pose.weather=weather
    placeRider(rider.root,world.height,pose,pose.transition)
    if(!rider.seek(pose,pose.riderTime))rider.update(pose,0,elapsed)
    modelTime=pose.at
  }
  if(point)rider.root.getObjectByName('helmet').getWorldPosition(point)
}
function drawStill(lens,pose){
  land.update(pose.s,lens,pose.x)
  sky(lens,pose,weather,pose.at,renderer.domElement.height,renderer.domElement.width)
  // Changing the lens (including aperture samples) must never advance
  // a recording. Rebuild moving scenery only when its clock changes.
  if(photoTime!==pose.at){
    poseRider(pose)
    aimBeam(scene.userData.beam,lamp,world,pose,rider.root)
    lift.update(pose.at,pose,290)
    if(world.explore)lodges.update(pose,pose.at,weather)
    else lodges.update(pose.s,pose.at,290)
    forest.update(pose.s,pose.x,pose.y-pose.sink,290,'photo')
    fx.boughs.show(pose.at,pose)
    rival?.seek(pose,pose.at)
    updatePiste?.(pose,pose.at,290,true,rival.pose,rival.p)
    if(pose.at<replay.end||previousMode==='valley'){
      fx.seek(pose,replay.frames,rival?.pose)
      rewound=true
    }else if(rewound){
      fx.resume(pose,elapsed)
      rewound=false
    }
    // In Three r180 the previous shadow pass and the next colour
    // pass share a frame ID. After a seek, a flag may have left the
    // shadow frustum and still need its new vertex data uploaded.
    renderer.info.render.frame++
    photoTime=pose.at
  }
  renderer.render(scene,lens)
}
const arrival=createArrival({summit,atlas:openAtlas,photo:takePhoto,home})
const finishLens=finishCamera()
function drawFinish(print=false){
  rig.reveal()
  const pose=replay.sample(replay.end)
  const panel=print?{left:frameWidth,top:0}:panelEdge($('view').getBoundingClientRect(),$('panel').getBoundingClientRect())
  frameFinish(finishLens,world,pose,rival.race.pose,frameWidth,frameHeight,panel)
  drawStill(finishLens,pose)
  stale=false
}
const printButton=$('saveFinish'),printLabel=printButton.querySelector('span')
let printTimeout
function saveFinish(){
  if(mode!=='finish'||printButton.hasAttribute('aria-disabled'))return
  clearTimeout(printTimeout)
  printButton.setAttribute('aria-disabled','true')
  printLabel.textContent='正在生成'
  function complete(message){
    printButton.removeAttribute('aria-disabled')
    printLabel.textContent=message
    printTimeout=setTimeout(()=>{printLabel.textContent='保存冲线照'},2600)
  }
  savePng(renderer,world.slug+'-Finish',()=>{
    drawFinish(true)
    opaque(renderer)
    return finishCard(renderer.domElement,world,p,finishGap(world,p,rival.p).label,weatherNames[weather])
  }).then(()=>complete('已生成'),()=>complete('生成失败'))
  drawFinish()
}
const studio=photoStudio({
  track:poseRider,
  invalidate:()=>{stale=true},exit:leavePhoto,clean:toggleHud,
  draw:drawStill
})
const map=$('map').getContext('2d'),rail=$('rail').getTotalLength()
$('needle').style.strokeDasharray=rail
// Build each course once. Separate the expensive steps so the second
// course can be made ready between menu frames. Its callbacks close over
// its own riders and effects, even after the active scene changes.
function* assemble(world,opening,trees){
  const drawMap=world.explore?routeWindow(world,map,trip):routeMap(world,map)
  const scene=new T.Scene()
  scene.userData.antialias=renderer.getContext().getContextAttributes()?.antialias
  const sky=atmosphere(scene,world)
  yield
  const updatePiste=world.explore?null:piste(scene,world,(event,p)=>fx.flag(event,p))
  const lift=world.explore?mountainLifts(scene,world):createLift(scene,world)
  yield
  const lodges=world.explore?landmarks(scene,world):createLodges(scene,world)
  if(world.explore){
    const signs=wayfinding(scene,world),gates=windgates(scene,world)
    const wild=wildlife(scene,world)
    const update=lodges.update
    lodges.update=(p,t,weather)=>{
      update(p,t,weather)
      signs.update(p.s)
      gates.update(p,t,weather,trip.session?.activity,trip.session?.events)
      wild.update(p,t,weather,trip.session)
    }
    lodges.obstacles.push(...signs.obstacles)
  }
  lodges.houses=lodges.obstacles.filter(o=>o.halfWidth)
  yield
  const forest=createForest(scene,world,trees)
  yield
  const land=terrain(scene,world,forest.obstacles,opening)
  land.update(0)
  const fx=createEffects(scene,world,forest,sound)
  yield
  const rider=createRider(scene.userData.lamplight,scene.userData.skyUniforms,land.snowAt,{beam:scene.userData.beam})
  const lamp=rider.root.getObjectByName('headlamp')
  scene.add(beamHaze(scene.userData.beam))
  scene.add(rider.root)
  bindPoleBaskets(scene,rider.root)
  const rig=cameraRig(camera,world,rider.root,lodges.houses)
  const obstacles=[...forest.obstacles,...lift.obstacles,...lodges.obstacles]
  const net=!world.explore&&netObstacle(world)
  if(net)obstacles.push(net)
  yield
  const run=createRun(world,obstacles)
  const rival=world.explore?null:createRival(scene,world,land.snowAt,obstacles,rider.root)
  // Score rings on the fixed physics tick, before visual interpolation.
  const skier=world.explore?{...run,step(dt,input){
    run.step(dt,input)
    trip.tick(run.p)
  }}:run
  const motion=motionClock(skier,rival?.race)
  return {scene,world,drawMap,sky,updatePiste,lift,lodges,forest,land,fx,rider,lamp,rig,run,rival,motion}
}
function advanceScene(i){
  const step=stages[i].next()
  if(step.done){
    scenes[i]=step.value
    stages[i]=null
  }
  return step.done
}
let warming=false
function warmMenu(){
  warming=false
  if(mode!=='menu'||document.hidden)return
  const i=stages.findIndex(Boolean)
  if(i===-1)return
  if(advanceScene(i))renderer.compile(scenes[i].scene,camera)
  else prepareNext()
}
function prepareNext(){
  if(warming||!stages.some(Boolean))return
  warming=true
  if(window.requestIdleCallback)window.requestIdleCallback(warmMenu,{timeout:80})
  else setTimeout(warmMenu,8)
}
function bindScene(i){
  while(stages[i])advanceScene(i)
  ;({scene,world,drawMap,sky,updatePiste,lift,lodges,forest,land,fx,rider,lamp,rig,run,rival,motion}=scenes[i])
  p=run.p
  document.body.classList.toggle('exploring',!!world.explore)
  displayTrial(null)
  $('audio').title=world.explore?'声音':'声音 M'
  $('home').textContent=world.explore?'返回选道':'选择雪道'
  updateHint()
}
function load(i){
  bindScene(i)
  obj('total',String(routes.length).padStart(2,'0'))
  $('splitMarks').replaceChildren(...world.splits.map(s=>{
    const tick=document.createElement('i')
    tick.style.left=100*s/world.length+'%'
    return tick
  }))
  obj('index','0'+(i+1))
  obj('slug',world.slug);obj('name',world.name);obj('current',world.name)
  obj('length',(world.length/1000).toFixed(2)+' km')
  obj('level',world.level+'雪道')
  $('level').className=['blue','black'][i]
  obj('opponent','AI 对手  '+world.opponent+'  /  '+(i?'高手':'进阶'))
  obj('rivalName',world.opponent)
  $('race').title=world.opponent
  obj('drop','落差 '+world.drop+' m')
  home()
}
// A third large scene is only allocated on first entry. Keep it out of
// the race preview queue, including when both workers are still active.
async function explore(){
  if(mode!=='menu')return
  returnCourse=world.index
  setMode('loading')
  if(!scenes[2]){
    $('game').inert=true
    $('status').textContent='正在准备千岚山域...'
    $('loading').hidden=false
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    const range=mountain()
    trip=expedition(range)
    atlas=createAtlas(range,{close:closeAtlas,challenge(id){
      if(id){
        atlas.hide()
        depart(undefined,id)
      }else{
        trip.cancel()
        closeAtlas()
      }
    },select(id){
      trip.cancel()
      p.tracking=null
      trip.select(id)
      closeAtlas(true)
    },travel(id){
      const stop=trip.station(id)
      if(!stop)return
      atlas.hide()
      boardLift(stop)
    }})
    stages[2]=assemble(range)
    while(!advanceScene(2))await new Promise(resolve=>setTimeout(resolve,0))
    await renderer.compileAsync(scenes[2].scene,camera)
  }
  bindScene(2)
  $('splitMarks').replaceChildren()
  delete $('race').dataset.split
  $('race').title='缆车站'
  $('game').inert=false
  $('loading').hidden=true
  depart()
  if(document.hidden)show('pause')
}
function depart(stop,activity=null){
  run.reset();resetTrail();p.board=cfg.board
  trip.start(p,stop,activity)
  p.idle=false;p.speed=4
  transition=1
  rig.reset(p)
  setMode('run')
}
function boardLift(stop){
  trip.cancel()
  if(Math.hypot(stop.x-p.x,stop.s-p.s)<85){depart(stop);return}
  resetTrail()
  ride=lift.ride(stop)
  rideAge=0
  rider.root.visible=false
  scene.userData.beam.lampAxis.value.w=0
  obj('destination',stop.name)
  setMode('gondola')
  $('gondola').style.setProperty('--ride',ride.duration+'s')
}
function arrive(){
  if(mode!=='gondola')return
  rider.root.visible=true
  depart(ride.stop)
  ride=null
  if(document.hidden)show('pause')
}
function drawLift(dt){
  rideAge+=dt
  if(rideAge>=ride.duration){arrive();return}
  elapsed+=dt
  const pose=ride.sample(rideAge),lens=ride.camera
  land.update(pose.s,lens,pose.x)
  sky(lens,pose,weather,elapsed,frameHeight,frameWidth)
  lodges.update(pose,elapsed,weather)
  forest.update(pose.s,pose.x,pose.y,140)
  renderer.render(scene,lens)
}
function summit(){
  if(mode!=='valley')return
  trip.select(null)
  boardLift(world.stops[0])
}
function enterValley(){
  trip.save()
  vista=panorama(world,p,camera,rig.firstPerson)
  vistaAge=0
  rig.reveal()
  setMode('valley',true)
  arrival.open(p,trip.stats)
}
function drawValley(dt){
  vistaAge+=dt
  elapsed+=dt
  const pose=vista.sample(vistaAge),lens=vista.camera
  placeRider(rider.root,world.height,pose)
  rider.update(pose,dt,elapsed)
  aimBeam(scene.userData.beam,lamp,world,pose,rider.root)
  land.update(p.s,lens,p.x)
  sky(lens,pose,weather,elapsed,frameHeight,frameWidth)
  lift.update(elapsed,pose)
  lodges.update(pose,elapsed,weather)
  forest.update(p.s,p.x,p.y,160)
  fx.boughs.show(elapsed,pose)
  fx.update(pose,dt,elapsed,null,0)
  renderer.render(scene,lens)
}
function openAtlas(){
  if(!world.explore||(mode!=='run'&&mode!=='valley'))return
  trip.save()
  setMode('atlas',true)
  trip.state.suggested=trip.nearby(p)?.id
  atlas.open(p,trip.state)
}
function closeAtlas(navigate=false){
  atlas.hide()
  if(navigate&&trip.pin&&(p.done||missedGlade()))boardLift(trip.returnPoint(trip.pin))
  else if(p.done)setMode('valley',true)
  else setMode('run',true)
}
function setMode(next,keepRun=false){
  if(vista&&!['valley','atlas','photo'].includes(next)){
    arrival.hide()
    vista=null
  }
  if(next==='finish')modelTime=photoTime=undefined
  mode=next;document.body.dataset.mode=next;hidden=false;document.body.classList.remove("clean")
  $('overlay').hidden=next!=='settings'&&next!=='pause'&&next!=='finish'
  if(!$('overlay').hidden)$('panel').scrollTop=0
  document.querySelector('.toolbar').inert=next!=='run'&&next!=='menu'
  resetInput(keepRun)
  last=performance.now()
  fx.sound(cfg.on&&mode==='run')
  stale=true
}
function recordKey(){return world.seed+(cfg.board?"-board":"-skis")}
function resetTrail(){
  fx.reset()
  replay.clear()
  rider.clearHistory()
}
function home(){
  if(world.explore){
    trip.save()
    trip.cancel()
    trip.select(null)
    load(returnCourse)
    return
  }
  run.reset();rival.reset();resetTrail();p.board=cfg.board
  transition=0
  rig.reset(p)
  setMode('menu')
  const best=bests[recordKey()]
  const style=bests[recordKey()+'-style']
  obj('best',best?'个人最佳 '+clock(best)+(style?'  /  特技 '+style:''):'')
}
function start(){
  if(world.explore){
    weather=nextWeather(weather)
    showWeather()
    depart()
    p.notice=weatherNames[weather]
    p.noticeT=1.35
    return
  }
  const launching=mode==='menu'
  run.reset();rival.reset();resetTrail();p.board=cfg.board
  if(mode==='pause'||mode==='finish'){
    weather=nextWeather(weather)
    showWeather()
    p.notice=weatherNames[weather]
    p.noticeT=1.35
  }
  p.idle=false;p.speed=4
  transition=mode==='menu'&&cfg.cam!==2?0:1
  rig.reset(p)
  setMode('run')
  if(launching)for(const key of launchShifts)input.down(key)
}
function showSplits(other){
  const table=$('splits')
  table.replaceChildren()
  function addRow(station,a,b,finish=false){
    const row=table.insertRow(),head=document.createElement('th')
    head.scope='row'
    head.textContent=station
    row.append(head)
    row.insertCell().textContent=clock(a)
    row.insertCell().textContent=b==null?'在途':clock(b)
    const gap=row.insertCell()
    const {tone,label}=finish?finishGap(world,p,other):
      b==null?{tone:'ahead',label:'领先'}:timeGap(a,b)
    gap.className=tone
    gap.textContent=label
  }
  world.splits.forEach((s,i)=>addRow(s+' m',p.splits[i],other.splits[i]))
  addRow('终点',p.time,other.done?other.time:null,true)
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
  obj('recover',world.explore&&trip.session?'重试挑战':missedGlade()?'重新寻踪':'回到雪道')
  $('again').hidden=end;$('recover').hidden=end
  if(end){
    const best=bests[recordKey()]
    const record=!best||p.time<best
    if(record)bests[recordKey()]=p.time
    const styleKey=recordKey()+'-style'
    const bestStyle=p.trickScore>(bests[styleKey]||0)
    if(bestStyle)bests[styleKey]=p.trickScore
    if(record||bestStyle)save()
    const other=rival.p
    obj('modalTitle',!other.done||p.time<other.time?'率先冲线':p.time===other.time?'同时冲线':'抵达终点')
    showSplits(other)
    obj('finishTime',clock(p.time))
    obj('finishCourse',world.name+'  /  '+(world.length/1000).toFixed(2)+' km')
    $('stats').innerHTML=[
      [record?'新的个人最佳':'个人最佳',clock(bests[recordKey()])],
      ['穿过旗门',p.hits+' / '+world.gates.length],
      ['最多连续穿旗',p.bestStreak+' 道'],
      [bestStyle?'特技新纪录':'特技总分',p.trickScore+' 分'],
      ['最高单次特技',p.bestTrick+' 分'],
      ['最高速度',Math.round(p.bestSpeed*3.6)+' km/h'],
      ['最长腾空',p.maxAir.toFixed(2)+' s']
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
  $('camSelect').selectedIndex=cfg.cam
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
  if(mode!=='run'&&mode!=='pause'&&mode!=='finish'&&mode!=='valley')return
  if(stale&&!replay.frames.length)frame(0)
  const pose=replay.sample(replay.end)??{...displayed,at:elapsed,flow:fx.flow,transition}
  previousMode=mode;previousClean=hidden
  setMode('photo',previousMode!=='finish')
  rig.reveal()
  modelTime=photoTime=undefined
  rewound=false
  const journal=world.explore?{session:trip.session,album:trip.state.album,photograph:trip.photograph}:null
  studio.open({...world,...journal,lodges:lodges.houses},pose,renderer,previousMode,replay)
}
function leavePhoto(){
  if(mode!=='photo')return
  studio.close()
  if(rewound){
    fx.resume(displayed,elapsed)
    renderer.info.render.frame++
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
function missedGlade(){
  return world.explore&&trip.pin?.entry!=null&&p.s>trip.pin.s+trip.pin.radius
}
function recover(){
  if(world.explore&&trip.session){depart(undefined,trip.state.activity);return}
  if(missedGlade()){boardLift(trip.returnPoint(trip.pin));return}
  run.recover();resetInput();resetTrail();rig.reset(p)
}
click('explore',()=>explore().catch(reportError))
click('atlasButton',openAtlas)
click('arrive',arrive)
click('recover',()=>{recover();resume()})
click('fullscreen',fullscreen);click('camera',cycleCamera);click('pause',()=>show('pause'))
click('photo',takePhoto);click('pausePhoto',takePhoto);click('saveFinish',saveFinish)
click('audio',toggleSound);click('settings',()=>show('settings'))
click('next',()=>cycle(1));click('prev',()=>cycle(-1));click('start',start)
click('again',start);click('continue',resume);click('home',home)
$('camSelect').onchange=e=>{cfg.cam=e.target.selectedIndex;save();stale=true}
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
  const touch=!usingPad&&coarse.matches
  const trick=usingPad?'右摇杆下拨后空翻, 上拨前空翻, 左右拨转体, 按下抓板.':touch?
    '左侧滑动转向, 从加速滑到后翻可起跳.':'按住 Shift 冲刺, B 后压. X 后空翻, C 前空翻, Q / E 转体, G 抓板.'
  const key=usingPad?'RT':touch?'加速':'W'
  if(world?.explore){
    const mapKey=usingPad?'按 View':touch?'点地图':'按 M'
    obj('hint',mapKey+' 查看景点, 缆车站, 徽章, 挑战和寻踪. 开启转向辅助后, 在岔口松开方向即可跟随路线. '+trick)
    return
  }
  obj('hint','先冲线获胜, 穿旗和特技单独计分. 橙色折线处可借坡起跳. '+trick+' 空中松开 '+key+', 亮框时再按可缓冲落地. 松开方向和刹车, 5 秒内再稳落可连招.')
}
function usePad(value){
  if(usingPad===value)return
  usingPad=value
  document.body.classList.toggle('gamepad',value)
  if(mode==='finish')stale=true
  updateHint()
}
function pollPad(){
  let pads
  if(!document.hidden&&document.hasFocus()){
    try{pads=navigator.getGamepads?.()}catch{}
  }
  const state=pad.poll(pads,mode)
  if(!state.active)usePad(false)
  else if(!connected||state.action||state.turn||state.tilt||state.scrub||state.tuck||state.brake||state.back||state.jump||state.tricks)usePad(true)
  connected=state.active
  if(mode==='atlas'){
    if(state.action)atlas.navigate(state.action)
    return state
  }
  switch(state.action){
    case 'explore':explore().catch(reportError);break
    case 'atlas':openAtlas();break
    case 'arrive':arrive();break
    case 'summit':summit();break
    case 'next':cycle(1);break
    case 'prev':cycle(-1);break
    case 'equipment':$(cfg.board?'skis':'board').click();break
    case 'start':case 'again':start();break
    case 'camera':cycleCamera();break
    case 'photo':takePhoto();break
    case 'exitPhoto':leavePhoto();break
    case 'capture':studio.capture();break
    case 'saveFinish':saveFinish();break
    case 'angle':studio.cycle();break
    case 'play':studio.play();break
    case 'rate':studio.rate();break
    case 'highlight':studio.highlight();break
    case 'wildlife':studio.wildlife();break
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
  if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing||e.keyCode===229||!run||mode==='loading'||mode==='atlas')return
  usePad(false)
  const k=e.code
  if(mode==='valley'){
    if(e.repeat)return
    if(k==='Escape')home()
    if(k==='KeyV')takePhoto()
    if(k==='KeyM')openAtlas()
    if(k==='KeyF')fullscreen()
    if((k==='Space'||k==='Enter')&&!(e.target instanceof HTMLButtonElement)){
      e.preventDefault()
      summit()
    }
    return
  }
  if(mode==='gondola'){
    if(['Space','Escape','KeyM','Enter','KeyW'].includes(k)){
      e.preventDefault()
      if(!e.repeat)arrive()
    }
    return
  }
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
  if(e.target instanceof HTMLButtonElement&&(k==='Enter'||mode==='finish'&&k==='Space'))return
  if(['Space','ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Enter'].includes(k))e.preventDefault()
  if(e.repeat)return
  if(k==='KeyV'){takePhoto();return}
  if(mode==='menu'){
    if(k==='KeyN'){explore().catch(reportError);return}
    if(k==='ShiftLeft'||k==='ShiftRight')launchShifts.add(k)
    if(['KeyA','ArrowLeft'].includes(k))cycle(-1)
    if(['KeyD','ArrowRight'].includes(k))cycle(1)
    // start() clears the last run. Keep the launch key depressed until
    // its real keyup, without converting Space into a first-frame jump.
    if(k==='KeyW'||k==='ArrowUp'){
      start()
      input.down(k,e.timeStamp)
    }
    else if(k==='Enter'||k==='Space')start()
  }else if(mode==='run'){
    input.down(k,e.timeStamp)
    if(k==='KeyH')toggleHud()
    if(k==='KeyZ')cycleCamera()
    if(k==='KeyR')recover()
    if(k==='KeyP')show('pause')
  }else if(k==='Enter'||(mode==='pause'&&k==='KeyP'))resume()
  if(k==='KeyF')fullscreen()
  if(k==='KeyM'){
    if(world.explore&&mode==='run')openAtlas()
    else toggleSound()
  }
})
window.addEventListener('keyup',e=>{launchShifts.delete(e.code);input.up(e.code,e.timeStamp);studio.up(e.code)})
window.addEventListener('resize',()=>{stale=true})
coarse.addEventListener('change',updateHint)
function suspend(){
  launchShifts.clear()
  pad.reset()
  studio.clear()
  // A key released in another window may never send us its keyup.
  resetInput()
  if(mode==='run')show('pause')
}
window.addEventListener('blur',suspend)
document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend()})
function drawRace(){
  const other=rival.p
  const split=liveSplit(p,other),race=$('race')
  if(split){
    if(race.dataset.split!==split.number)race.dataset.split=split.number
    obj('race',split.label)
  }else{
    if(race.dataset.split)delete race.dataset.split
    const delta=p.s-other.s
    const gap=Math.abs(delta)
    const side=gap<.5?'并行 ':delta>0?'领先 ':'落后 '
    obj('race',other.done?'对手已冲线':side+gap.toFixed(gap<10?1:0)+' m')
  }
  obj('style','特技 '+p.trickScore)
  $('style').classList.toggle('chain',p.chain>0)
  if(p.chain)$('style').style.setProperty('--left',clamp(1-(p.time-p.trickLandedAt)/5))
  $('rivalMark').style.left=100*other.s/world.length+'%'
}
const corrections={brake:'松开刹车',forward:'重心前移',center:'松开方向',settle:'等待回稳'}
function drawExtensions(notice){
  const cue=p.absorbCue
  if(!p.linkable&&!cue&&!notice.hasAttribute('data-again'))return
  // Several moves can be extended at once. Keep every available key
  // visible, even as another rotation enters its own timing window.
  let keys='',stick='',touch=''
  for(const ext of extensions){
    const ready=!!(ext.bit&p.linkable)
    ext.button.classList.toggle('ready',ready)
    if(!ready)continue
    keys+=(keys?' / ':'')+ext.key
    if(ext.bit!==GRAB)stick+=(stick?' / ':'')+ext.stick
    touch=touch?'亮起的键':ext.button.textContent
  }
  let hint=''
  if(keys){
    hint='再按 '+(coarse.matches?touch:keys)
    if(usingPad){
      const grab=!!(p.linkable&GRAB)
      hint=stick?'再拨 '+stick+(grab?' 或按 R3':''):'再按 R3'
    }
  }
  // Keep the timing cue visible while a second rotation is still
  // available. Two successive prompts used to leave just 0.5 s for both.
  if(cue){
    const key=usingPad?'RT':coarse.matches?'加速':'W'
    const slide=coarse.matches&&!usingPad&&input.held('KeyX')
    const brace=slide?'下滑到加速':'按 '+key+' 缓冲'
    const ready=slide?'绿框时下滑':'准备缓冲'
    const action=corrections[cue]||(cue==='release'?'松开 '+key:cue==='press'?brace:
      cue==='set'?'准备落地':ready)
    hint=hint?hint+'\n'+action:action
    if(notice.dataset.absorb!==cue)notice.dataset.absorb=cue
  }else if(notice.dataset.absorb)delete notice.dataset.absorb
  if(!hint)delete notice.dataset.again
  else if(notice.dataset.again!==hint)notice.dataset.again=hint
}
const approachMeter={}
function drawNotice(){
  const landed=!p.trickName&&p.trickUntil>p.time
  const chain=p.chain>1?'  '+p.chain+' 连':''
  const bonus=landed&&p.lastTrick?'  +'+p.lastTrick+chain:''
  const notice=$('notice')
  const guide=world.takeoff&&cfg.assist&&p.s<world.takeoff.first&&!landed&&!p.trickName&&p.noticeT<=0&&
    !bests[recordKey()+'-style']&&firstJump(world,p,approachMeter)
  notice.classList.toggle('approach',!!guide&&!p.pendingTricks)
  notice.classList.toggle('launch',guide==='launch'&&!p.pendingTricks)
  notice.classList.toggle('award',landed&&p.lastTrick>0)
  notice.classList.toggle('failed',p.unbalanced||!!corrections[p.absorbCue]||landed&&!p.lastTrick)
  notice.classList.toggle('airborne',!!p.trickName)
  drawExtensions(notice)
  if(p.trickName){
    const remaining=p.touchdown-p.time,duration=p.touchdown-p.trickAt
    notice.style.setProperty('--flight',100*clamp(remaining/duration)+'%')
    notice.style.setProperty('--brace',100*clamp(braceWindow/duration)+'%')
  }
  if(guide){
    notice.style.setProperty('--flight',100*approachMeter.left+'%')
    notice.style.setProperty('--brace',100*approachMeter.target+'%')
    const slide=input.held('KeyW')
    const wait=usingPad?'绿框时下拨右摇杆':coarse.matches?
      (slide?'绿框时上滑后翻':'绿框时点后翻'):'绿框时按 X 后翻'
    const press=usingPad?'右摇杆 ↓ 后空翻':coarse.matches?
      (slide?'上滑到后翻':'轻点后翻键'):'按 X 后空翻'
    obj('notice',p.pendingTricks?'蓄力起跳':guide==='approach'?wait:press)
  }else if(p.stalled>2.2&&!landed&&p.noticeT<=0){
    obj('notice',usingPad?'按 X 回到雪道':coarse.matches?'暂停后可回到雪道':'按 R 回到雪道')
  }else obj('notice',p.trickName||(landed?p.trickResult+bonus:p.noticeT>0?p.notice:''))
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
const trialClock=document.querySelector('.clock')
const dots=$('ringMarks')
let shownSession
function displayTrial(session){
  if(shownSession!==session){
    shownSession=session
    trialClock.classList.toggle('trial',!!session)
    trialClock.classList.remove('complete','ready')
    dots.replaceChildren(...(session?.activity.points??[]).map(()=>document.createElement('i')))
  }
  if(!session)return
  const touch=coarse.matches&&!usingPad
  const retry=usingPad?'X 重试':touch?'暂停可重试':'R 重试'
  const trick=usingPad?'下拨右摇杆':touch?'点后翻':'按 X 后空翻'
  const info=activityLabel(session,p,{retry,trick,offset:world.trail(p.x,p.s)})
  obj('time',info.title)
  obj('toend',info.detail)
  trialClock.classList.toggle('ready',!!info.ready)
  trialClock.classList.toggle('complete',!!session.result)
  for(let i=0;i<dots.children.length;i++){
    const event=session.events[i]
    const state=event?(event.hit?'passed':'missed'):i===session.events.length?'next':''
    if(dots.children[i].className!==state)dots.children[i].className=state
  }
}
function drawRange(){
  const {found,unlocked}=trip.state
  const target=trip.approach(p)??trip.nearby(p)
  obj('current',p.s<1910?'千岚峰':p.s<3890?'云桥谷':p.s<5550?'听雪林':'镜湖')
  obj('gate',found.size+' / '+world.places.length)
  obj('race','缆车站 '+unlocked.size+' / '+world.stops.length)
  obj('style','特技 '+p.trickScore)
  $('style').classList.remove('chain')
  const message=trip.alert
  if(message&&$('discovery').dataset.type!==message[0])$('discovery').dataset.type=message[0]
  obj('discovery',message?.[1]??'')
  displayTrial(trip.session)
  if(trip.session)return
  const habitat=p.tracking??(target?.entry!=null?target:null)
  trialClock.classList.toggle('spotting',!!habitat)
  if(habitat){
    const {side,name,entry}=habitat
    const sign=side<0?'左':'右',before=entry-p.s
    const turn=usingPad||coarse.matches?'转向'+sign+'侧':'按 '+(side<0?'A':'D')+' 向'+sign+'转'
    const retry=usingPad?'按 X ':coarse.matches?'暂停后':'按 R '
    const gap=Math.ceil(Math.hypot(habitat.x-p.x,habitat.s-p.s))
    let title=name,hint=''
    if(missedGlade()){
      title='已错过兽迹'
      hint=retry+'重新寻踪'
    }else if(p.tracking){
      if(p.s>habitat.s+10)hint='正在返回雪道'
      else if(gap<45)hint=(usingPad?'按 RB':coarse.matches?'点相机':'按 V')+' 回看拍照'
      else hint='松开转向  /  跟随足迹'
    }else if(before>0){
      hint='前方 '+Math.ceil(before)+' m  /  '+sign+'侧兽迹'
    }else{
      title=(side<0?'↖ ':'↗ ')+name
      hint=(p.s>entry+62?'沿足迹滑行':turn)+'  /  '+gap+' m'
    }
    obj('time',title)
    obj('toend',hint)
    return
  }
  if(target){
    const dx=target.x-p.x,ds=target.s-p.s
    const direction=ds<0?'↶ ':Math.abs(dx)<Math.max(25,ds*.24)?'':dx<0?'↖ ':'↗ '
    const d=Math.hypot(dx,ds)
    obj('time',direction+target.name)
    const type=ds<0?'返回'+trip.returnPoint(target).name:trip.pin?'导航目标':'附近景点'
    obj('toend',type+'  /  '+(d>=1000?(d/1000).toFixed(2)+' km':Math.ceil(d)+' m'))
  }else{
    obj('time',found.size===world.places.length?'全境足迹':'山谷尽头')
    obj('toend','地图内可返回车站')
  }
}
function hud(){
  if(world.explore)drawRange()
  else{
    obj('time',clock(p.time));obj('toend','距终点 '+Math.ceil(world.length-p.s)+' m')
    obj('gate',p.hits+' / '+world.gates.length)
    drawRace()
    drawCrossing()
  }
  $('bar').style.width=(100*p.s/world.length)+'%'
  $('needle').style.strokeDashoffset=rail*(1-clamp(p.speed*3.6/140))
  obj('speed',String(Math.round(p.speed*3.6)))
  const sprint=driving?.sprint&&p.sprint>.12&&!driving.brake&&!driving.back&&!p.flight&&!p.hit&&!p.stumble&&!p.pendingTricks
  $('snow').classList.toggle('sprinting',!!sprint)
  const lake=p.ice>.5
  obj('snow',p.runout>.3&&!driving?.brake?'进站减速':sprint?(lake?'冰面冲刺':'冲刺'):p.pendingTricks?'蓄力':p.air>.15?'腾空':p.brake>.4?'制动':lake?'冰面':p.powder>.5?(p.back>.4?'后压 ':'下陷 ')+Math.round(p.sink*100)+' cm':p.pole?'撑杖':p.tuck>.4?'收身':'压雪道')
  drawNotice()
  $('help').style.opacity=p.time<7&&(!world.explore||!trip.session)?1:0
  obj('alt',Math.round(world.altitude+p.y)+' m')
  const flash=$('impact')
  if(p.collision){
    const side=p.collision.side>0?'right':'left'
    if(flash.dataset.side!==side)flash.dataset.side=side
    flash.style.opacity=p.hit*p.collision.strength*(.18+.82*smooth((p.time-p.collision.at+.01)/.052))
  }else flash.style.opacity=0
  drawMap(p,driving,rival?.p)
}
function frame(dt,p=run.p){
  displayed=p
  p.weather=weather
  // Sample both racers before posing either rider. On slow frames the
  // swept crossing may already be partway through the arm response.
  updatePiste?.(p,elapsed,undefined,false,rival.race.pose,rival.p)
  p.flagTouch=fx.flagTouch(elapsed)
  lift.update(elapsed,p)
  const blend=transition
  placeRider(rider.root,world.height,p,blend)
  p.poleContacts=rider.update(p,dt,elapsed)
  if(mode==='run'&&dt>0)fx.boughs.sample(p,rider.root,elapsed)
  aimBeam(scene.userData.beam,lamp,world,p,rider.root)
  if(mode==='run')rider.record(elapsed)
  if(!p.idle)transition=clamp(transition+dt*1.12)
  rig.update(p,cfg.cam,transition,elapsed,dt,frameWidth,frameHeight)
  land.update(p.s,camera,p.x)
  sky(camera,p,weather,elapsed,renderer.domElement.height,renderer.domElement.width)
  if(world.explore)lodges.update(p,elapsed,weather)
  else lodges.update(p.s,elapsed)
  forest.update(p.s,p.x,p.y-p.sink,105,!p.idle&&!rig.firstPerson)
  rival?.update(p,dt,elapsed,fx.flagTouch(elapsed,true))
  if(rival&&mode==='run'&&dt>0)fx.boughs.sample(rival.pose,rival.root,elapsed,1)
  fx.boughs.show(elapsed,p)
  if(dt>0)fx.update(p,dt,elapsed,rival?.pose,cfg.on&&mode==='run'&&rival?rival.wash():0)
  if(mode==='run')replay.record(elapsed,p,blend,fx.flow)
  if(mode==='run'&&!hidden)hud()
  else $('impact').style.opacity=0
  renderer.render(scene,camera)
}
function loop(now){
  requestAnimationFrame(loop)
  const gamepad=pollPad()
  if(mode==='loading'||mode==='atlas')return
  if(mode==='valley'){
    if(document.hidden){last=now;return}
    if(!stale&&vistaAge>6&&now-last<32)return
    drawValley(clamp((now-last)/1000,0,.075))
    last=now;stale=false
    return
  }
  if(mode==='gondola'){
    if(!document.hidden)drawLift(clamp((now-last)/1000,0,.075))
    last=now
    return
  }
  if(mode==='photo'){
    studio.advance(clamp((now-last)/1000,0,.075),gamepad)
    last=now
    if(stale&&!document.hidden){studio.render();stale=false}
    return
  }
  if(!stale&&(mode!=='run'&&mode!=='menu'||document.hidden))return
  const ms=Math.max(now-last,0)
  if(mode==='finish'){drawFinish();return}
  if(mode==='menu'){
    prepareNext()
    if(!stale&&ms<30)return
  }
  const dt=mode==='run'||mode==='menu'?Math.min(.075,ms/1000):0
  last=now;stale=false
  elapsed+=dt
  let pose=mode==='pause'&&replay.frames.length?displayed:p
  if(mode==='run'){
    const recoveries=p.recoveries
    driving=input.sample(cfg.assist,gamepad)
    if(world.explore)driving.pin=trip.pin??(driving.turn?trip.approach(p):null)
    pose=motion.advance(dt,driving)
    if(world.explore)trip.visit(p)
    if(p.recoveries!==recoveries){rig.reset(p);resetTrail()}
  }
  frame(dt,pose)
  if(mode==='run'&&p.done){
    if(world.explore)enterValley()
    else{show('finish');drawFinish()}
  }
}
async function init(){
  const assets=prepareCourses(courses)
  await loadSkies()
  renderer=new T.WebGLRenderer({canvas:$('view'),antialias:true,powerPreference:'high-performance',alpha:false})
  configureDisplay(renderer)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  camera=new T.PerspectiveCamera(48,frameWidth/frameHeight,.16,35000)
  sync()
  // Yield after starting the workers so they can begin while the main
  // thread paints the branch atlas and lays out the starting forest.
  await new Promise(resolve=>setTimeout(resolve,0))
  const trees=prepareForest(courses[0])
  stages[0]=assemble(courses[0],await assets[0],trees)
  // Yield to the compositor between groups of models. The first frame
  // includes the materials that will appear when the opponent sets off.
  while(!advanceScene(0))await new Promise(resolve=>setTimeout(resolve,0))
  const shaders=renderer.compileAsync(scenes[0].scene,camera)
  // Let the browser start submitting shader work before the audio
  // device is opened. No sound source runs before the start gesture.
  await new Promise(resolve=>setTimeout(resolve,0))
  sound.prepare(cfg.on)
  stages[1]=assemble(courses[1],await assets[1])
  await shaders
  checkFrame(renderer.getContext())
  load(0)
  frame(.016)
  $('game').inert=false
  $('loading').hidden=true
  requestAnimationFrame(loop)
}
function reportError(e){
  $('game').inert=true
  $('status').textContent=/webgl/i.test(e.message)?'无法启用 WebGL 2, 请在支持硬件加速的浏览器中打开.':e.message||'加载失败, 请用浏览器重新打开游戏.'
  $('loading').hidden=false
}
window.addEventListener('error',reportError)
init().catch(reportError)
