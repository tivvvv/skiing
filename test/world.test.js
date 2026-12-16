import test from 'node:test'
import assert from 'node:assert/strict'
import { course, createRun, routes } from '../src/world.js'

const dt = 1 / 120
const glide = { tuck:false, brake:false, turn:0, jump:false, assist:false }

function advance(run, seconds, controls = {}) {
  const input = {...glide, ...controls}
  for (let i=0; i<Math.round(seconds/dt); i++) run.step(dt, input)
}

// Isolate steering, contact and speed changes from variations in the downhill grade.
function flatRun(speed, state = {}, center = () => 0) {
  const run = createRun({center, width:()=>20, height:()=>0, gates:[], length:500})
  Object.assign(run.p, {idle:false, speed}, state)
  return run
}

test('idle, launch, brake to rest, release, and reset', () => {
  const run = createRun(course())
  const {p} = run
  advance(run, 1, {tuck:true})
  assert.equal(p.s, 0)
  assert.equal(p.time, 0)
  p.idle = false
  advance(run, 2, {tuck:true})
  assert.ok(p.speed > 1)
  const entry = p.speed
  advance(run, .25, {brake:true})
  assert.ok(p.speed < entry)
  advance(run, 2, {brake:true})
  assert.equal(p.speed, 0)
  const stopped = p.s
  advance(run, 2)
  assert.ok(p.s > stopped)
  run.reset()
  assert.equal(p.s, 0)
  assert.equal(p.speed, 0)
  assert.ok(p.idle)
})

test('carving changes both heading and lateral position', () => {
  for (const turn of [-1, 1]) {
    const run = createRun(course())
    Object.assign(run.p, {idle:false, speed:8})
    advance(run, 1, {turn})
    assert.ok(run.p.yaw * turn > 0)
    assert.ok(run.p.x * turn > 1)
  }
})

test('assisted turns load the correct edge without manual input', () => {
  for (const side of [-1,1]) {
    const run = flatRun(18, {}, s => side*.26*s)
    advance(run, .3, {assist:true})
    assert.equal(run.p.steer, 0)
    assert.ok(run.p.yaw*side > 0 && run.p.carve*side > .2)
  }
})

test('at high speed a tight turn pushes the tail out and limits heading change', () => {
  const slow = flatRun(8), fast = flatRun(30)
  for (const run of [slow,fast]) advance(run, .45, {turn:1})
  assert.ok(fast.p.yaw < slow.p.yaw)
  assert.ok(fast.p.slip > slow.p.slip && slow.p.slip > 0)
  assert.equal(fast.p.boardYaw, fast.p.yaw + fast.p.slip)
  assert.ok(fast.p.carve > .5 && fast.p.carve <= 1)
  advance(fast, 1.5)
  assert.ok(Math.abs(fast.p.slip) < .02 && Math.abs(fast.p.carve) < .1)
})

test('the snowboard turns broadside progressively on the selected braking edge', () => {
  for (const edge of [-1,1]) {
    const run = flatRun(18, {board:true, edge})
    advance(run, .1, {brake:true})
    const beginning = run.p.slip*edge
    advance(run, .4, {brake:true})
    assert.ok(beginning > 0 && beginning < .5)
    assert.ok(run.p.slip*edge > .8 && run.p.speed < 15)
    advance(run, 1)
    assert.ok(Math.abs(run.p.slip) < .02)
  }
})

test('a rider can pivot at rest without gaining speed or turning against the brake', () => {
  for (const board of [false,true]) for (const turn of [-1,1]) {
    const run = flatRun(0, {board})
    const {p} = run
    advance(run, 1, {turn, brake:true, tuck:true})
    assert.equal(p.yaw, 0)
    advance(run, .6, {turn})
    assert.ok(p.yaw*turn > .1 && p.yaw*turn < .4)
    const yaw = p.yaw
    advance(run, 1)
    assert.equal(p.yaw, yaw)
    assert.equal(p.speed, 0)
    assert.equal(p.s, 0)
    assert.equal(p.carveMetres, 0)
  }
})

test('a snowboard can restart under forward or rear pressure after braking across a powder bank', () => {
  for (const index of [0,1]) for (const assist of [false,true]) for (const input of [{tuck:true},{back:true},{tuck:true,back:true}]) {
    const world = course(index)
    const run = createRun(world)
    const {p} = run
    const x = world.width(0)+5
    Object.assign(p, {board:true, idle:false, x, y:world.height(x,0), speed:5, yaw:-.93, boardYaw:-.93})
    advance(run, 1.6, {turn:-1, brake:true, assist})
    assert.equal(p.speed, 0)
    assert.ok(p.yaw < -.8 && p.powder > .9 && p.sink > .15)
    const stopped = p.s
    // A rearward stance leaves the restart to gravity alone.
    advance(run, 6, {...input,assist})
    assert.ok(p.s > stopped+5 && p.speed > 2)
    assert.equal(p.recoveries, 0)
  }
})

test('shifting weight back alone cannot pivot, propel or release the brake on flat ground', () => {
  for (const x of [0,26]) {
    const run = flatRun(0, {x,yaw:1})
    const {p} = run
    advance(run, 1, {back:true, brake:true})
    assert.equal(p.yaw, 1)
    advance(run, 1, {back:true, tuck:true})
    assert.equal(p.yaw, 1)
    assert.equal(p.speed, 0)
    assert.equal(p.s, 0)
    assert.equal(p.pole, 0)
    assert.equal(p.carveMetres, 0)
    advance(run, .5)
    assert.equal(p.yaw, 1)
  }
})

test('poles propel skis at low speed and stay stowed when gliding fast', () => {
  const skis = flatRun(0), board = flatRun(0, {board:true}), fast = flatRun(12)
  for (const run of [skis,board,fast]) advance(run, .4, {tuck:true})
  assert.ok(skis.p.pole > 0 && skis.p.pole < 1)
  assert.ok(skis.p.speed > board.p.speed + .4)
  assert.equal(board.p.pole, 0)
  assert.equal(fast.p.pole, 0)
  advance(skis, .5)
  assert.equal(skis.p.pole, 0)
})

test('shifting back lifts the skis in powder and eases the grip on packed snow', () => {
  const forward = flatRun(6, {x:24}), rear = flatRun(6, {x:24})
  advance(forward, .6, {tuck:true})
  advance(rear, .6, {back:true})
  assert.ok(rear.p.back > .9 && forward.p.tuck > .9)
  assert.ok(rear.p.snowDepth > .3 && rear.p.sink > 0)
  assert.ok(rear.p.sink < forward.p.sink && forward.p.sink < forward.p.snowDepth)
  const balanced = flatRun(25), back = flatRun(25)
  advance(balanced, .5, {turn:1})
  advance(back, .5, {turn:1,back:true})
  assert.ok(back.p.yaw < balanced.p.yaw && back.p.slip > balanced.p.slip)
})

test('twisting in the air preserves momentum until the edge is loaded on landing', () => {
  const run = flatRun(12, {board:true})
  run.step(dt, {...glide,jump:true})
  advance(run, .5, {turn:1})
  assert.equal(run.p.load, 0)
  assert.equal(run.p.x, 0)
  assert.ok(run.p.air > 0 && run.p.boardYaw > .15)
  for (let i=0; i<120 && run.p.air>0; i++) run.step(dt, glide)
  assert.equal(run.p.air, 0)
  assert.ok(run.p.load > 1 && run.p.impact > 0)
  advance(run, .6)
  assert.ok(Math.abs(run.p.load-1) < .01)
})

test('jump leaves snow, lands and cannot repeat until the button is released', () => {
  const world = course()
  const run = createRun(world)
  const {p} = run
  Object.assign(p, {idle:false, speed:6})
  advance(run, .4, {jump:true})
  assert.ok(p.air > .5)
  advance(run, 1.1, {jump:true})
  assert.ok(p.maxAir > .4)
  assert.equal(p.air, 0)
  assert.equal(p.y, world.height(p.x,p.s))
  advance(run, .1)
  advance(run, .2, {jump:true})
  assert.ok(p.air > .3)
})

test('just off a natural lip one push is still available without restarting the flight',()=>{
  const world=course(1),line={tuck:true,assist:true},press={...line,jump:true}
  for(const board of [false,true]){
    const natural=createRun(world),late=createRun(world)
    for(const run of [natural,late]){
      Object.assign(run.p,{board,idle:false,speed:4})
      // The shallow first roll can barely lift the board above the snow.
      for(let i=0;i<4200&&run.p.flight<.049;i++)run.step(dt,line)
      assert.ok(run.p.flight>0&&run.p.air<.15)
    }
    const a=natural.p,b=late.p
    for(let i=0;i<12;i++){
      natural.step(dt,i===3?press:line)
      late.step(dt,i===0||i===2?press:line)
      assert.equal(b.flight,a.flight)
      assert.equal(b.speed,a.speed)
      assert.equal(b.x,a.x)
      assert.equal(b.s,a.s)
      // A second press cannot stack impulses. At 75 ms even the
      // natural flight is too far past the lip to push off.
      assert.ok(Math.abs(b.jump-a.jump-4.7)<1e-8)
      assert.ok(Math.abs(b.air-a.air-4.7*dt*(i+1))<1e-8)
    }
  }
})

test('a steep drop puts the lip out of reach even within the first 50 ms',()=>{
  const world={center:()=>0,width:()=>20,height:(_,s)=>-.08*s*s,gates:[],length:100}
  const control=createRun(world),trial=createRun(world)
  for(const run of [control,trial]){
    Object.assign(run.p,{idle:false,speed:30,time:1,load:.2})
    advance(run,.05)
    assert.ok(run.p.flight>0&&run.p.air>.15)
  }
  control.step(dt,glide)
  trial.step(dt,{...glide,jump:true})
  assert.deepEqual(trial.p,control.p)
})

test('a tap on final descent waits for contact and expires if landing takes too long',()=>{
  for(const lead of [1,11,12]){
    const control=flatRun(12),trial=flatRun(12)
    const press={...glide,jump:true}
    const ticks=Math.ceil(2*4.7/9.81/dt)
    for(let i=0;i<ticks;i++){
      control.step(dt,i===0?press:glide)
      trial.step(dt,i===0||i===ticks-lead?press:glide)
      assert.deepEqual(trial.p,control.p)
    }
    assert.equal(trial.p.flight,0)
    trial.step(dt,glide)
    assert.equal(trial.p.flight,lead<=11?dt:0)
  }
})

test('holding jump from rest or from mid-flight does not launch at the next opportunity',()=>{
  const run=flatRun(0),{p}=run
  advance(run,2,{tuck:true,jump:true})
  assert.ok(p.speed>1.8&&p.flight===0&&p.maxAir===0)
  run.step(dt,glide)
  advance(run,.2,{jump:true})
  assert.ok(p.air>.5)
  run.step(dt,glide)
  advance(run,1,{jump:true})
  assert.ok(p.flight===0&&p.maxAir>.9)
})

test('an impact on final descent cancels an otherwise valid landing tap',()=>{
  const world={center:()=>0,width:()=>1,height:()=>0,length:200,gates:[]}
  const run=createRun(world,[{x:3,s:11.75,r:.3}]),{p}=run
  Object.assign(p,{idle:false,x:3,speed:12})
  run.step(dt,{jump:true})
  advance(run,105*dt)
  assert.ok(p.air>0&&p.jump<0&&p.hit===0)
  run.step(dt,{jump:true})
  advance(run,10*dt)
  assert.ok(p.hit>0&&p.speed>1.8&&p.flight===0)
})

test('each gate counts once, and misses do not score', () => {
  const world = course()
  const run = createRun(world)
  const {p} = run
  for (const [i, gate] of world.gates.slice(0,2).entries()) {
    const x = gate.x + (i ? gate.r+1 : 0)
    const s = gate.s - .03
    Object.assign(p, {idle:false, speed:8, x, s, y:world.height(x,s)})
    advance(run, .2)
    assert.equal(p.passed, i+1)
    assert.equal(p.hits, 1)
  }
})

test('consecutive gates and signed misses use the crossing point and the inner edge of the opening',()=>{
  const gates=Array.from({length:8},(_,i)=>({x:0,s:10*(i+1),r:5}))
  const run=createRun({center:()=>0,width:()=>20,height:()=>0,gates,length:160})
  const {p}=run
  for(const [i,x] of [0,-5,5,-5.7,0,1,5.05,0].entries()){
    Object.assign(p,{idle:false,speed:20,x,y:0,s:gates[i].s-.05,yaw:0})
    run.step(dt,glide)
    assert.equal(p.passed,i+1)
    assert.equal(p.gateAt,p.time)
    assert.equal(p.streak,[1,2,3,0,1,2,0,1][i])
    assert.ok(Math.abs(p.miss-(i===3?-.7:i===6?.05:0))<.0001)
  }
  assert.equal(p.bestStreak,3)
  assert.equal(p.hits,6)
  run.recover()
  assert.ok(p.gateAt<p.time-1.5)
  assert.equal(p.bestStreak,3)
  run.reset()
  assert.equal(p.streak,0)
  assert.equal(p.bestStreak,0)
  assert.equal(p.miss,0)
})

test('the two menu slots select the matching mountain, line and gate widths', () => {
  assert.deepEqual(routes.map(r=>r.level), ['中级','高级'])
  for (const [index,slug,seed,drop,centre,count,radius] of [
    [0,'CLOUD RIDGE',31,648,-12.235682472,19,7],
    [1,'ICEFALL',129,1123,-4.313371043,25,5]
  ]) {
    const w = course(index)
    assert.equal(w.index, index)
    assert.equal(w.slug, slug)
    assert.equal(w.seed, seed)
    assert.equal(w.drop, drop)
    assert.ok(Math.abs(w.center(500)-centre)<1e-8)
    assert.equal(w.gates.length, count)
    assert.ok(w.gates.every(g=>g.r===radius))
  }
})

for (const [i, route] of routes.entries()) {
  const world = course(i)
  test(route.slug+' has valid snow heights, vertical drop and gate locations', () => {
    const {height,center,width,length,drop,gates} = world
    assert.ok(drop > 0)
    assert.equal(drop, Math.round(height(0,0)-height(center(length),length)))
    for (let s=0; s<=length; s+=5) {
      assert.ok(width(s)>0)
      for (const off of [-1,0,1]) assert.ok(Number.isFinite(height(center(s)+off*width(s),s)))
    }
    let previous = 0
    for (const {x,s,r} of gates) {
      assert.ok(s>previous && s<length)
      assert.ok(r>0 && Math.abs(x-center(s))+r <= width(s))
      previous = s
    }
  })

  for (const tuck of [false, true]) {
    test(route.slug+' finishes with assist and no steering, tuck='+tuck, () => {
      const {p,step} = createRun(world)
      p.idle = false
      const input = {...glide, tuck, assist:true}
      for (let n=0; n<180/dt && !p.done; n++) {
        const s = p.s
        step(dt, input)
        assert.ok(p.s >= s && Math.abs(p.x-world.center(p.s)) < world.width(p.s))
        assert.ok(p.y >= world.height(p.x,p.s)-1e-6 && Number.isFinite(p.speed))
        assert.ok(p.air > 0 ? p.load === 0 : p.load > 0)
        assert.ok(Math.abs(p.carve) <= 1 && p.boardYaw === p.yaw + p.slip)
      }
      assert.ok(p.done)
      assert.equal(p.s, world.length)
      assert.equal(p.passed, world.gates.length)
      assert.ok(p.hits > 0 && p.hits <= p.passed)
      const finishTime = p.time
      step(dt, input)
      assert.equal(p.time, finishTime)
    })
  }
}

test('snowboard planes more readily in deep snow, braking makes it skid',()=>{
  const world=course()
  function reachPowder(board){
    const run=createRun(world)
    const x=world.width(0)+4
    Object.assign(run.p,{x,board,idle:false,speed:6,y:world.height(x,0)})
    advance(run,.28,{brake:true})
    return run.p
  }
  const skis=reachPowder(false),board=reachPowder(true)
  assert.ok(skis.sink>board.sink && board.sink>0)
  assert.ok(board.boardYaw>.25)
  assert.equal(skis.boardYaw,skis.yaw)
})

test('impact slows the skier and recovery puts them back on the same section',()=>{
  const world=course()
  const x=world.width(0)+4
  const run=createRun(world,[{x,s:.15,r:.35}])
  Object.assign(run.p,{x,idle:false,speed:15,y:world.height(x,0)})
  advance(run,.08)
  assert.ok(run.p.hit>.4 && run.p.speed<6)
  const {s,time}=run.p
  run.recover()
  assert.equal(run.p.x,world.center(s))
  assert.equal(run.p.s,s)
  assert.equal(run.p.time,time)
  assert.equal(run.p.air,0)
  assert.equal(run.p.sink,0)
  assert.equal(run.p.snowDepth,0)
  assert.equal(run.p.carve,0)
  assert.equal(run.p.slip,0)
  assert.equal(run.p.load,1)
  assert.equal(run.p.boardYaw,run.p.yaw)
})

for(const [i,route] of routes.entries()){
  test(route.slug+' snowboard reaches the finish under assist',()=>{
    const run=createRun(course(i))
    Object.assign(run.p,{board:true,idle:false,speed:4})
    advance(run,160,{assist:true,tuck:true})
    assert.ok(run.p.done && run.p.passed===course(i).gates.length)
    assert.ok(Number.isFinite(run.p.boardYaw))
    assert.ok(run.p.hits>0)
  })
}

test('the edge distance counts only sustained turns on the powder bank before the first gate',()=>{
  const w=course(0),x=-w.width(0)-7
  const run=createRun(w)
  Object.assign(run.p,{idle:false,speed:18,x,y:w.height(x,0)})
  advance(run,.6)
  assert.equal(run.p.carveMetres,0)
  assert.ok(run.p.sink>0 && run.p.powder>.5)
  advance(run,.68,{turn:1})
  const score=run.p.carveMetres
  assert.ok(score>0 && run.p.passed===0)
  advance(run,.45,{brake:true})
  assert.equal(run.p.carveMetres,score)
  run.reset()
  assert.equal(run.p.carveMetres,0)
})

test('the edge gauge uses actual loaded arcs, separating turns on release, braking and takeoff',()=>{
  for(const board of [false,true]){
    const run=createRun(course(0)),{p}=run
    Object.assign(p,{idle:false,board,speed:24})
    advance(run,80*dt,{turn:.35})
    assert.ok(p.carving===1 && p.arcMetres>8)
    assert.equal(p.carveMetres,p.arcMetres)
    advance(run,75*dt,{turn:-.35})
    assert.equal(p.carving,-1)
    assert.ok(p.arcMetres>4 && p.arcMetres<p.lastArc)
    assert.ok(Math.abs(p.arcMetres+p.lastArc-p.carveMetres)<1e-8)
    const total=p.carveMetres,best=p.lastArc,left=p.arcMetres
    assert.equal(p.longestArc,best)
    advance(run,11*dt,{brake:true,turn:-.35})
    assert.equal(p.carving,0)
    assert.equal(p.lastArc,-left)
    assert.equal(p.carveMetres,total)
    advance(run,74*dt,{turn:.35})
    const takeoff=p.arcMetres,score=p.carveMetres
    assert.ok(takeoff>0)
    advance(run,12*dt,{turn:.35,jump:true})
    assert.ok(p.air>0)
    assert.equal(p.carving,0)
    assert.equal(p.lastArc,takeoff)
    assert.equal(p.carveMetres,score)
    run.recover()
    assert.equal(p.lastArc,0)
    assert.equal(p.longestArc,best)
    assert.equal(p.carveMetres,score)
    run.reset()
    assert.equal(p.longestArc,0)
    assert.equal(p.arcMetres,0)
  }
})

test('with the same snow depth, a wider board and more speed reduce immersion',()=>{
  const world={height:()=>0,center:()=>0,width:()=>10,gates:[],length:800}
  function sink(board,speed){
    const run=createRun(world)
    Object.assign(run.p,{x:12,idle:false,board,powder:1,load:1})
    for(let i=0;i<180;i++){
      Object.assign(run.p,{s:0,speed})
      run.step(dt,glide)
    }
    return run.p.sink/run.p.snowDepth
  }
  for(const board of [true,false])assert.ok(sink(board,5)>sink(board,20)*2)
  for(const speed of [5,20])assert.ok(sink(true,speed)<sink(false,speed))
})

test('sprint accelerates both kits smoothly without stacking with tuck or losing speed on release',()=>{
  for(const board of [false,true])for(const speed of [4,20,36]){
    const solo=flatRun(speed,{board}),both=flatRun(speed,{board}),tuck=flatRun(speed,{board})
    const p=solo.p
    solo.step(dt,{sprint:true})
    assert.ok(p.sprint>0&&p.sprint<.1)
    advance(solo,1-dt,{sprint:true})
    advance(both,1,{sprint:true,tuck:true})
    advance(tuck,1,{tuck:true})
    assert.ok(p.tuck>.99&&p.sprint>.99)
    assert.equal(p.speed,both.p.speed)
    assert.ok(p.speed>tuck.p.speed+.1)
    const peak=p.speed
    solo.step(dt,{})
    assert.ok(Math.abs(p.speed-peak)<.05&&p.sprint>.9)
    advance(solo,.6)
    assert.ok(p.sprint<.01)
    solo.recover()
    assert.equal(p.sprint,0)
  }
})

test('braking, leaning back and impact recovery cannot generate sprint thrust',()=>{
  for(const input of [{back:true},{brake:true},{tuck:true}]){
    const hit=input.tuck?1:0
    const a=flatRun(20,{hit}),b=flatRun(20,{hit})
    advance(a,.35,{...input,sprint:true})
    advance(b,.35,input)
    assert.equal(a.p.sprint,0)
    assert.equal(a.p.speed,b.p.speed)
  }
})

test('each course retains its named opponent and a controllable sprint line',()=>{
  for(const [i,name] of ['王宇轩','高润丁'].entries()){
    const w=course(i)
    assert.equal(w.opponent,name)
    for(const board of [false,true]){
      const a=createRun(w),b=createRun(w)
      for(const run of [a,b])Object.assign(run.p,{idle:false,board,speed:4})
      advance(a,110,{sprint:true,assist:true})
      advance(b,110,{tuck:true,assist:true})
      assert.ok(a.p.done&&b.p.done&&a.p.time+1<b.p.time)
      assert.ok(!a.p.recoveries&&a.p.bestSpeed<=43&&a.p.hits>=b.p.hits-1)
    }
  }
})
