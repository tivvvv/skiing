import test from 'node:test'
import assert from 'node:assert/strict'
import {controls,steerAxis} from '../src/controls.js'
import {BACKFLIP} from '../src/stunts.js'

const idle={turn:0,tuck:false,sprint:false,brake:false,back:false,jump:false}

test('thumb position scales with rail width, with neutral play and full lock at each arrow',()=>{
  for(const radius of [30,45,60,120]){
    const centre=178
    assert.equal(steerAxis(centre-2,centre,radius),0)
    assert.equal(steerAxis(centre+2,centre,radius),0)
    assert.equal(steerAxis(centre-radius,centre,radius),-1)
    assert.equal(steerAxis(centre+radius*2,centre,radius),1)
    const half=steerAxis(centre+radius*.5,centre,radius)
    assert.ok(half>.35&&half<.5)
    let prev=0
    for(let x=1;x<=radius;x++){
      const v=steerAxis(centre+x,centre,radius)
      assert.equal(v+steerAxis(centre-x,centre,radius),0)
      assert.ok(v>=prev&&v<=1)
      prev=v
    }
  }
})

test('a steering thumb can cross centre with the other thumb still accelerating',()=>{
  const input=controls()
  input.press(8,'KeyW')
  input.press(1,'steer',-1)
  for(const turn of [-1,-.4,0,.3,1]){
    input.move(1,turn)
    input.move(8,0)
    assert.deepEqual(input.sample(true,idle),{...idle,turn,tuck:true,assist:true})
  }
  input.lift(1)
  assert.equal(input.turn,null)
  assert.ok(input.sample(false,idle).tuck)
  input.lift(8)
  assert.deepEqual(input.sample(false,idle),{...idle,assist:false})
})

test('one sliding thumb releases the tuck, flips once and returns to brace while the other steers',()=>{
  const input=controls(),sample=()=>input.sample(true,idle)
  input.press(1,'steer',.26)
  input.press(2,'KeyW')
  assert.equal(sample().tuck,true)
  assert.ok(input.slide(2,'KeyX'))
  assert.equal(input.held('KeyW'),false)
  assert.deepEqual(sample(),{...idle,turn:.26,assist:true,tricks:BACKFLIP})
  assert.equal(input.slide(2,'KeyX'),false)
  assert.equal(sample().tricks,undefined)
  assert.ok(input.slide(2,'KeyW'))
  assert.equal(input.held('KeyX'),false)
  input.lift(2)
  assert.deepEqual(sample(),{...idle,turn:.26,assist:true,pressTuck:true})
  assert.deepEqual(sample(),{...idle,turn:.26,assist:true})
})

test('sliding cannot change other controls, take a held key or resume a cancelled contact',()=>{
  const input=controls()
  input.press(1,'steer',-.2)
  input.press(2,'KeyW')
  input.press(3,'KeyX')
  assert.equal(input.slide(1,'KeyW'),false)
  assert.equal(input.slide(2,'KeyX'),false)
  assert.equal(input.slide(3,'KeyW'),false)
  input.lift(3)
  for(const code of ['Space','KeyC','KeyS','KeyE','KeyG','steer']){
    assert.equal(input.slide(2,code),false)
  }
  assert.equal(input.turn,-.2)
  assert.equal(input.held('KeyW'),true)
  input.clear()
  assert.equal(input.slide(2,'KeyX'),false)
  assert.deepEqual(input.sample(false,idle),{...idle,assist:false})
})

test('shared keys survive other fingers, keyboard up and cancelled touches',()=>{
  const input=controls()
  input.down('KeyS')
  input.press(4,'KeyS')
  input.press(9,'KeyS')
  input.press(7,'steer',-.4)
  input.press(6,'steer',.8)
  assert.equal(input.turn,.8)
  input.lift(4)
  input.lift(6)
  input.up('KeyS')
  assert.deepEqual(input.sample(true,idle),{...idle,turn:-.4,brake:true,assist:true})
  input.down('ArrowDown')
  input.lift(9)
  assert.equal(input.held('KeyS'),false)
  assert.equal(input.sample(true,idle).brake,true)
  input.clear()
  input.move(7,.9)
  assert.deepEqual(input.sample(false,idle),{...idle,assist:false})
})

test('digital steering overrides a deflected pad and a centred thumb takes over until lifted',()=>{
  const input=controls(),pad={...idle,turn:-.687,tuck:true}
  const read=()=>input.sample(true,pad)
  assert.equal(read().turn,-.687)
  input.press(0,'steer',0)
  assert.equal(read().turn,0)
  input.down('ArrowRight')
  assert.equal(read().turn,1)
  input.down('KeyA')
  assert.equal(read().turn,0)
  input.up('ArrowRight')
  assert.equal(read().turn,-1)
  input.up('KeyA')
  assert.equal(read().turn,0)
  input.lift(0)
  assert.deepEqual(read(),{...pad,assist:true})
})

test('only unbraked, assisted keys request progressive steering',()=>{
  const input=controls(),pad={...idle,turn:-1}
  const read=()=>input.sample(true,pad)
  assert.deepEqual(read(),{...pad,assist:true})
  input.press(1,'steer',1)
  assert.deepEqual(read(),{...pad,turn:1,assist:true})
  input.down('KeyA')
  assert.equal(read().progressiveTurn,true)
  assert.deepEqual(input.sample(false,pad),{...pad,assist:false})
  input.down('ArrowRight')
  assert.deepEqual(read(),{...pad,turn:0,assist:true,cancelTurn:true})
  input.up('KeyA')
  assert.equal(read().progressiveTurn,true)
  input.down('ArrowDown')
  assert.deepEqual(read(),{...pad,turn:1,assist:true,brake:true})
})

test('a tap survives one sample, while a pause flushes pending jumps',()=>{
  const input=controls()
  const read=()=>input.sample(false,idle).jump
  input.press(4,'Space')
  input.lift(4)
  assert.ok(read())
  assert.equal(read(),false)
  input.down('Space')
  input.up('Space')
  assert.ok(read())
  assert.equal(read(),false)
  input.down('Space')
  input.clear()
  assert.equal(read(),false)
})

test('returning from a photo preserves held keys but not a released edge, jump or hidden touch',()=>{
  const input=controls()
  for(const code of ['ArrowRight','KeyW','Space'])input.down(code)
  input.press(4,'KeyS')
  input.clear(true)
  assert.deepEqual(input.sample(true,idle),{...idle,tuck:true,turn:1,assist:true,progressiveTurn:true})
  input.up('ArrowRight')
  input.clear(true)
  assert.deepEqual(input.sample(true,idle),{...idle,tuck:true,assist:true})
  input.clear()
  assert.deepEqual(input.sample(true,idle),{...idle,assist:true})
})

test('pause and photo can nest without losing a brake or reviving released keys',()=>{
  for(const [brake,tuck,direction,back] of [
    ['KeyS','KeyW','KeyA','KeyB'],['ArrowDown','ArrowUp','ArrowLeft','KeyB']
  ]){
    const input=controls()
    for(const code of [brake,tuck,direction,back,'Space'])input.down(code)
    input.press(1,'steer',1)
    input.press(2,'Space')
    input.clear(true) // pause
    assert.equal(input.turn,null)
    input.up(tuck)
    input.clear(true) // photo
    input.up(back)
    input.clear(true) // back to pause
    input.clear(true) // resume
    assert.deepEqual(input.sample(true,idle),{...idle,assist:true,brake:true,turn:-1})
    input.up(brake)
    assert.deepEqual(input.sample(true,idle),{...idle,assist:true,turn:-1,progressiveTurn:true})
    input.clear() // focus loss or restart
    input.clear(true)
    assert.deepEqual(input.sample(true,idle),{...idle,assist:true})
  }
})

test('either Shift holds sprint independently of the tuck, landing tap and rear pressure',()=>{
  const input=controls(),read=()=>input.sample(true,idle)
  for(const key of ['ShiftLeft','ShiftRight']){
    input.down(key)
    assert.deepEqual(read(),{...idle,sprint:true,assist:true})
    input.down(key==='ShiftLeft'?'ShiftRight':'ShiftLeft')
    input.up(key)
    input.clear(true)
    assert.equal(read().sprint,true)
    input.down('KeyW')
    assert.equal(read().tuck,true)
    input.up('KeyW')
    assert.deepEqual(read(),{...idle,sprint:true,assist:true})
    input.down('KeyB')
    assert.equal(read().back,true)
    input.clear()
    assert.deepEqual(read(),{...idle,assist:true})
  }
  assert.equal(input.sample(true,{...idle,back:true}).back,true)
})
