import test from 'node:test'
import assert from 'node:assert/strict'
import {createGamepad} from '../src/gamepad.js'

const neutral={active:true,turn:0,tuck:false,brake:false,back:false,jump:false,action:''}
function pad(keys=[],x=0){
  const buttons=Array.from({length:17},(_,i)=>({pressed:keys.includes(i),value:+keys.includes(i)}))
  return {id:'pad',mapping:'standard',connected:true,index:0,axes:[x,0],buttons}
}

test('only standard gamepads are available, and connect or reset requires neutral controls',()=>{
  const {poll,reset}=createGamepad()
  for(const pads of [undefined,[],[null],[{...pad(),connected:false}],[{...pad([0]),mapping:''}]]){
    assert.deepEqual(poll(pads,'menu'),{...neutral,active:false})
  }
  const read=(keys,x)=>poll([null,pad(keys,x)],'menu')
  assert.deepEqual(read([0],1),neutral)
  assert.deepEqual(read([],1),neutral)
  assert.deepEqual(read([7]),neutral)
  assert.deepEqual(read([],.1),neutral)
  assert.equal(read([0]).action,'start')
  reset()
  assert.deepEqual(read([9]),neutral)
  assert.deepEqual(read([0]),neutral)
  read([])
  assert.equal(read([0]).action,'start')
})

test('menu navigation uses a separate stick threshold and one step per deflection',()=>{
  const {poll}=createGamepad()
  const nav=(x,...keys)=>poll([pad(keys,x)],'menu').action
  nav(0)
  assert.deepEqual([.4,.6,.53,.62,.29,.65,-.8,-1,0].map(x=>nav(x)),
    ['','next','','','','next','prev','',''])
  assert.equal(nav(0,14),'prev')
  assert.equal(nav(0,14),'')
  assert.equal(nav(0,15),'next')
})

test('button actions fire once and are scoped to their screen',()=>{
  const {poll}=createGamepad()
  const bindings={
    menu:{0:'start',2:'equipment',3:'explore'},
    run:{1:'clean',2:'recover',3:'camera',5:'photo',8:'atlas',9:'pause'},
    valley:{0:'summit',1:'home',5:'photo',8:'atlas',9:'atlas'},
    gondola:{0:'arrive',1:'arrive',8:'arrive',9:'arrive'},
    atlas:{0:'confirm',1:'cancel',8:'cancel',9:'cancel',12:'prev',13:'next',14:'left',15:'right'},
    pause:{0:'resume',1:'home',2:'again',5:'photo',9:'resume'},
    photo:{0:'capture',1:'exitPhoto',2:'clean',3:'angle',4:'play',5:'exitPhoto',8:'wildlife',9:'exitPhoto',10:'highlight',11:'rate'},
    settings:{0:'home',1:'home',9:'home'},
    finish:{0:'again',1:'home',3:'saveFinish',5:'photo'}
  }
  for(const [mode,map] of Object.entries(bindings)){
    for(const [button,action] of Object.entries(map)){
      poll([pad()],mode)
      const gamepad=pad([+button])
      const idle=mode==='photo'?{...neutral,tilt:0}:neutral
      assert.deepEqual(poll([gamepad],mode),{...idle,action})
      assert.deepEqual(poll([gamepad],mode),idle)
    }
  }
})

test('photo mode uses both axes and ignores the shoulder held across entry',()=>{
  const {poll}=createGamepad()
  poll([pad()],'run')
  assert.equal(poll([pad([5])],'run').action,'photo')
  const p=pad([5,7],1)
  p.axes[1]=1
  assert.deepEqual(poll([p],'photo'),{...neutral,turn:1,tilt:-1,tuck:true})
  p.axes[2]=-.75
  assert.ok(poll([p],'photo').scrub<-.4)
  assert.deepEqual(poll([pad([6,12,14])],'photo'),{...neutral,turn:-1,tilt:1,brake:true})
  assert.equal(poll([pad([5])],'photo').action,'exitPhoto')
  assert.deepEqual(poll([pad([5])],'run'),neutral)
})

test('start, pause, resume and jump cannot leak into the next screen',()=>{
  const {poll}=createGamepad()
  const read=(mode,...keys)=>poll([pad(keys)],mode)
  read('menu')
  assert.equal(read('menu',0).action,'start')
  assert.deepEqual(read('run',0),neutral)
  assert.equal(read('run',9).action,'pause')
  assert.deepEqual(read('pause',9),neutral)
  assert.equal(read('pause',0).action,'resume')
  assert.deepEqual(read('run',0),neutral)
  read('run')
  assert.equal(read('run',0).jump,true)
  assert.deepEqual(read('run',0),neutral)
  assert.deepEqual(read('finish',0),neutral)
})

test('steering has a dead zone, gentle response, full lock and d-pad override',()=>{
  const {poll}=createGamepad()
  const steer=(x,...keys)=>poll([pad(keys,x)],'run').turn
  steer(0)
  assert.equal(steer(-.16),0)
  assert.ok(steer(.2)>0&&steer(.2)<.05)
  assert.ok(steer(.5)>steer(.2)&&steer(.5)<.4)
  assert.equal(steer(-.5),-steer(.5))
  assert.equal(steer(1),1)
  assert.equal(steer(1,14),-1)
  assert.equal(steer(-1,15),1)
  assert.equal(steer(1,14,15),0)
})

test('triggers and left shoulder remain held, including partial analog travel',()=>{
  const {poll}=createGamepad()
  const p=pad()
  poll([p],'run')
  p.buttons[6].value=.07
  p.buttons[7].value=.38
  p.buttons[4].pressed=true
  const input={...neutral,tuck:true,back:true}
  assert.deepEqual(poll([p],'run'),input)
  assert.deepEqual(poll([p],'run'),input)
  p.buttons[6].value=.6
  p.buttons[7].value=0
  assert.deepEqual(poll([p],'run'),{...neutral,brake:true,back:true})
  assert.deepEqual(poll([pad()],'run'),neutral)
})

test('only losing the pad driving this run emits a single disconnect',()=>{
  const {poll}=createGamepad()
  const primary=pad(),spare={...pad(),index:1}
  poll([primary],'run')
  assert.equal(poll([],'run').action,'')
  poll([primary,spare],'run')
  spare.axes[0]=1
  assert.equal(poll([primary,spare],'run').turn,1)
  assert.equal(poll([null,spare],'run').action,'')
  assert.equal(poll([pad([9]),spare],'run').turn,1)
  assert.deepEqual(poll([primary,null],'run'),{...neutral,action:'disconnected'})
  assert.deepEqual(poll([primary],'run'),neutral)
  assert.equal(poll([pad([0])],'menu').action,'start')
  assert.equal(poll([{...pad([0]),id:'replacement'}],'run').action,'disconnected')
  assert.deepEqual(poll([{...pad([0]),id:'replacement'}],'run'),neutral)
})
