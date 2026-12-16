import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Group,MeshLambertMaterial,Vector4,AdditiveBlending} from 'three'
import {course,createRun} from '../src/world.js'
import {rivalRun} from '../src/rival.js'
import {motionClock} from '../src/motion.js'
import {lampAt} from '../src/lamplight.js'
import {clock,finishGap,finishDigits,finishTiming,liveSplit,timeGap} from '../src/timing.js'

test('the split clock interpolates the gate plane on hits and misses, independent of recovery',()=>{
  const world={center:()=>0,width:()=>20,height:()=>0,length:12,
    gates:[{x:0,r:1,s:2},{x:6,r:1,s:4}],splits:[2,4]}
  const run=createRun(world),{p}=run
  const before={...p}
  function cross(at){
    Object.assign(p,{s:at-.07,idle:false,speed:19})
    const start=p.s,time=p.time
    run.step(1/60,{})
    const exact=time+(at-start)/(p.s-start)/60
    assert.ok(exact<p.time&&exact>time)
    assert.ok(Math.abs(p.splits.at(-1)-exact)<1e-10)
    return exact
  }
  const first=cross(2),saved={...p}
  assert.equal(p.hits,1)
  run.recover()
  const second=cross(4)
  assert.ok(p.miss<0)
  assert.equal(p.hits,1)
  assert.deepEqual(before.splits,[])
  assert.equal(saved.splits.length,1)
  assert.equal(p.splits.length,2)
  assert.ok(Math.abs(saved.splits[0]-first)<1e-10&&second>first)
  assert.equal(saved.splits[0],p.splits[0])
  run.reset()
  assert.deepEqual(p.splits,[])
})

test('the gap matches the race clocks, including a photo finish in the same hundredth',()=>{
  assert.deepEqual(timeGap(26.7896,27.614),{tone:'ahead',label:'领先 0.83 s'})
  assert.deepEqual(timeGap(34.2798,33.7929),{tone:'behind',label:'落后 0.48 s'})
  const a=60,b=a+1/120
  assert.equal(clock(a),clock(b))
  assert.deepEqual(timeGap(a,b),{tone:'',label:'并列'})
  assert.deepEqual(timeGap(a,a,true),{tone:'',label:'并列'})
  assert.deepEqual(timeGap(b,a,true),{tone:'behind',label:'落后 <0.01 s'})
})

test('the finish print and split table use the same gap, even before the opponent arrives',()=>{
  const world=course(0),p={time:65},other={time:65,s:world.length-12.2}
  assert.deepEqual(finishGap(world,p,other),{tone:'ahead',label:'领先 13 m'})
  other.done=true
  assert.deepEqual(finishGap(world,p,other),{tone:'',label:'并列'})
  p.time+=1/120
  assert.equal(finishGap(world,p,other).label,'落后 <0.01 s')
})

test('show a solo crossing, then a fresh comparison after both skiers have arrived',()=>{
  const p={time:4,splits:[]},q={splits:[]}
  assert.equal(liveSplit(p,q),undefined)
  p.splits=[4]
  assert.deepEqual(liveSplit(p,q),{number:'1',label:'00:04.00'})
  p.time=7
  assert.equal(liveSplit(p,q),undefined)
  p.time=10
  q.splits=[10]
  assert.deepEqual(liveSplit(p,q),{number:'1',label:'领先 6.00 s'})
  p.time=24
  q.splits.push(22)
  assert.equal(liveSplit(p,q),undefined)
  p.splits.push(24)
  assert.deepEqual(liveSplit(p,q),{number:'2',label:'落后 2.00 s'})
  p.time+=3
  assert.equal(liveSplit(p,q),undefined)
})

test('both racers time the same stations on slow, fast and uneven displays',()=>{
  for(const index of [0,1]){
    const world=course(index),run=createRun(world),rival=rivalRun(world)
    assert.deepEqual(world.splits,index?[960,1950]:[740,1400])
    assert.ok(world.splits.every(s=>world.gates.some(g=>g.s===s)))
    function race(rate){
      const motion=motionClock(run,rival)
      const p=run.reset()
      rival.reset()
      assert.deepEqual(rival.p.splits,[])
      Object.assign(p,{idle:false,speed:4})
      for(let i=0;!p.done&&p.time<120;i++){
        motion.advance(rate?1/rate:[.075,.02,.004][i%3],{assist:true,tuck:true})
      }
      assert.ok(p.done)
      assert.equal(p.splits.length,2)
      assert.equal(rival.p.splits.length,2)
      assert.ok(p.splits[0]<rival.p.splits[0])
      assert.equal(p.splits[1]>rival.p.splits[1],index===1)
      return [p.splits,rival.p.splits]
    }
    const reference=race(24)
    assert.deepEqual(race(144),reference)
    assert.deepEqual(race(0),reference)
  }
})

test('the two-sided clock matches the HUD on every tick up to three minutes',()=>{
  const digits=new Float32Array(6)
  const player={time:0}
  for(let tick=0;tick<=21600;tick++){
    assert.equal(finishDigits(digits,player),0)
    assert.equal(digits.join(''),clock(player.time).replace(/[:.]/g,''))
    player.time+=1/120
  }
  for(const [time,text] of [[59.999,'005999'],[60,'010000'],[601.1,'100110'],[7000,'995999']]){
    finishDigits(digits,{time})
    assert.equal(digits.join(''),text)
  }
  assert.equal(clock(7000),'116:40.00')
})

test('seeking to either side of the winning tick restores the race time and lights',()=>{
  const digits=new Float32Array(6),opponent=Object.freeze({time:92.41666666666667,done:true})
  const check=(time,done,expected,text)=>{
    assert.equal(finishDigits(digits,{time,done},opponent),expected)
    assert.equal(digits.join(''),text)
  }
  check(93.51,true,2,'013241')
  check(92.4,false,0,'013240')
  check(opponent.time,false,2,'013241')
  check(opponent.time,true,3,'013241')
  check(92.4,true,1,'013240')
  check(0,false,0,'000000')
  assert.equal(finishDigits(digits,{done:true,time:64.55},{time:64.55,done:false}),1)
  assert.equal(digits.join(''),'010455')
})

test('both finish approaches use local spill, follow weather changes and release their texture',()=>{
  for(const index of [0,1]){
    const world=course(index),scene=new Scene(),group=new Group(),frame=new MeshLambertMaterial()
    const focus={value:new Vector4()}
    const draw=finishTiming(scene,world,group,frame,focus)
    const face=group.children.find(m=>m.material.uniforms?.digits)
    const light=group.children.find(m=>m.material.blending===AdditiveBlending)
    assert.equal(face.geometry.index.count,12)
    assert.equal(face.material.uniforms.racer,focus)
    const map=scene.userData.lamplight,x=world.center(world.length)
    assert.ok(lampAt(map,x,world.length)>.18)
    assert.equal(lampAt(map,x,world.length-32),0)
    for(const weather of [0,3,1,3,2]){
      scene.userData.weather=weather
      draw({time:67.567})
      assert.equal(face.material.uniforms.digits.value.join(''),'010756')
      assert.equal(light.visible,weather===3)
      assert.equal(face.material.uniforms.night.value,Number(weather===3))
    }
    let disposed=0
    map.addEventListener('dispose',()=>disposed++)
    frame.dispose()
    assert.equal(disposed,1)
    assert.equal(scene.userData.lamplight,undefined)
  }
})
