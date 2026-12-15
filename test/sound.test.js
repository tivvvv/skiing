import test from 'node:test'
import assert from 'node:assert/strict'
import {skiSound} from '../src/powder.js'

// Trace the native graph without opening an output device.
function setup(t){
  const previous=globalThis.window,contexts=[],loops=[],events=[]
  t.after(()=>{
    if(previous===undefined)delete globalThis.window
    else globalThis.window=previous
  })
  const node=props=>({...props,connect(to){this.out=to;return to}})
  const param=()=>({value:0,setTargetAtTime(value,time,tau){
    assert.ok(Number.isFinite(value)&&time>=0&&tau>0)
    this.target={from:this.value,value,time}
    this.value=value
  }})
  globalThis.window={AudioContext:class{
    constructor(){this.currentTime=0;this.state='running';this.destination={};contexts.push(this)}
    createBuffer(channels,n,rate){
      const data=Array.from({length:channels},()=>new Float32Array(n))
      return {getChannelData:i=>data[i],duration:n/rate}
    }
    createBufferSource(){return node({playbackRate:param(),start(time){
      this.time=time
      if(this.loop)loops.push(this)
      else events.push(this)
    }})}
    createBiquadFilter(){return node({Q:param(),frequency:param()})}
    createGain(){return node({gain:param()})}
    async close(){this.state='closed'}
  }}
  const audio=skiSound()
  const frame=(patch={},hit=0)=>audio.update({speed:12,s:10,x:0,load:1,air:0,slip:0,
    snowDepth:.04,sink:0,brake:0,carve:0,pole:0,hits:0,...patch},hit,1)
  return {audio,frame,contexts,loops,events}
}

test('sound is opt-in and reuses the same voices across mute and resume',t=>{
  const {audio,frame,contexts,loops,events}=setup(t)
  audio.sound(false)
  frame({},1)
  assert.equal(contexts.length,0)
  audio.sound(true)
  frame()
  const master=loops[0].out.out.out.gain
  assert.ok(master.value>0&&master.value<1)
  const count=loops.length
  audio.sound(false)
  assert.equal(master.value,0)
  frame({pole:.5,hits:2},1)
  audio.sound(true)
  frame({pole:.5,hits:2})
  assert.equal(events.length,0)
  assert.equal(loops.length,count)
  assert.equal(contexts.length,1)
  audio.dispose()
  assert.equal(contexts[0].state,'closed')
})

test('audible taps follow actual impacts and a double plant triggers one stereo attack',t=>{
  const {audio,frame,events}=setup(t)
  audio.sound(true)
  const pair=[-1,1].map(side=>({side,hit:true,strength:.95}))
  for(const pole of [0,.3,.53,.78,0])frame({pole})
  for(const overrides of [{board:true},{air:1},{idle:true},{load:0}]){
    frame({...overrides,poleContacts:pair})
  }
  assert.equal(events.length,0)
  frame({speed:0,poleContacts:pair})
  frame({poleContacts:pair.map(tip=>({...tip,hit:false}))})
  assert.equal(events.length,1)
  const pole=events[0].buffer
  assert.ok(pole.duration<.3)
  frame({poleContacts:[{side:-1,hit:true,strength:.42}]})
  assert.equal(events[1].buffer,pole)
  assert.ok(events[1].out.gain.value<events[0].out.gain.value)
  frame({},1)
  frame()
  frame({snowDepth:.64,board:true},.7)
  assert.equal(events.length,4)
  const [hard,soft]=events.slice(2)
  assert.ok(hard.buffer.duration>pole.duration)
  assert.equal(events[0].playbackRate.target,undefined)
  const tail=hard.playbackRate.target
  assert.ok(tail.time>hard.time&&tail.value<tail.from)
  assert.ok(soft.playbackRate.value<hard.playbackRate.value)
  assert.ok(soft.out.gain.value<hard.out.gain.value)
  for(const buf of [pole,hard.buffer])for(const ch of [0,1]){
    const data=buf.getChannelData(ch)
    assert.ok(data.every(Number.isFinite)&&data.some(x=>Math.abs(x)>.01))
    assert.ok(data[0]===0&&data.at(-1)===0)
  }
})

test('wind responds to the last ten metres per second and shelter in a tuck',t=>{
  const {audio,frame,loops,events}=setup(t)
  audio.sound(true)
  const fly=patch=>frame({air:2,load:0,speed:43,...patch})
  fly({speed:33})
  const wind=loops.filter(src=>src.out.out.gain.value>0)
  const bright=wind.reduce((a,b)=>a.out.frequency.value>b.out.frequency.value?a:b)
  const gain=()=>bright.out.out.gain.value
  const steady=gain()
  fly()
  const fast=gain(),open=bright.out.frequency.value
  assert.ok(fast>steady)
  fly({tuck:1})
  assert.ok(gain()<fast&&bright.out.frequency.value<open)
  const rates=wind.map(src=>src.playbackRate.value)
  fly({tuck:1,s:42})
  assert.ok(wind.some((src,i)=>src.playbackRate.value!==rates[i]))
  assert.equal(events.length,0)
})

test('edge bite briefly peaks on loading and the wash trails the release',t=>{
  const {audio,frame,loops,contexts}=setup(t)
  audio.sound(true)
  function press(time,carve){
    contexts[0].currentTime=time
    frame({carve,speed:22})
  }
  press(0,0)
  const flat=loops.map(src=>src.out.out.gain.value)
  press(1/60,.94)
  const edge=loops.reduce((a,b)=>a.out.frequency.value>b.out.frequency.value?a:b)
  const peak=edge.out.out.gain.value
  for(let i=2;i<=48;i++)press(i/60,.94)
  const held=edge.out.out.gain.value
  assert.ok(peak>1.12*held)
  press(49/60,0)
  assert.ok(loops.some((src,i)=>src.out.out.gain.value>flat[i]*1.5))
  // Resuming an already loaded turn must not trigger a fresh attack.
  audio.sound(false)
  audio.sound(true)
  press(50/60,.94)
  assert.ok(Math.abs(edge.out.out.gain.value-held)<held*.01)
})

test('the cutting edge is brighter on skis and gives way to drag and soft snow',t=>{
  const {audio,frame,loops}=setup(t)
  audio.sound(true)
  frame({carve:.9})
  const edge=loops.reduce((a,b)=>a.out.frequency.value>b.out.frequency.value?a:b)
  const pitch=edge.out.frequency.value,cut=edge.out.out.gain.value
  const levels=loops.map(src=>src.out.out.gain.value)
  frame({carve:.9,board:true})
  assert.ok(edge.out.frequency.value<pitch)
  frame({carve:.9,slip:.75})
  assert.ok(edge.out.out.gain.value<cut)
  assert.ok(loops.some((src,i)=>src.out.out.gain.value>levels[i]*2))
  frame({carve:.9,snowDepth:.65,sink:.15})
  assert.ok(edge.out.frequency.value<pitch&&edge.out.out.gain.value<cut*.5)
})

test('contact falls away in flight and only successful gates disturb the wind',t=>{
  const {audio,frame,contexts,loops}=setup(t)
  audio.sound(true)
  const gains=()=>loops.map(src=>src.out.out.gain.value)
  frame({carve:.8})
  const loaded=gains()
  const fly=patch=>frame({air:1,load:0,...patch})
  fly()
  const free=gains()
  assert.ok(free.some(v=>v>0))
  assert.ok(free.filter(v=>v===0).length>=2)
  assert.ok(loaded.every(v=>v>0))
  fly({passed:1})
  assert.deepEqual(gains(),free)
  fly({passed:2,hits:1})
  assert.ok(gains().some((v,i)=>v>free[i]))
  contexts[0].currentTime+=.5
  fly({passed:2,hits:1})
  assert.deepEqual(gains(),free)
})
