import test from 'node:test'
import assert from 'node:assert/strict'
import {skiSound} from '../src/powder.js'

// Trace the native graph without opening an output device.
function setup(t,stereo=false){
  const previous=globalThis.window,contexts=[],loops=[],events=[],pans=[]
  t.after(()=>{
    if(previous===undefined)delete globalThis.window
    else globalThis.window=previous
  })
  const node=props=>({...props,connect(to){this.out=to;return to}})
  const param=()=>({value:0,setTargetAtTime(value,time,tau){
    assert.ok(Number.isFinite(value)&&time>=0&&tau>0)
    this.target={from:this.value,value,time,tau}
    this.value=value
  }})
  globalThis.window={AudioContext:class{
    constructor(){
      this.currentTime=0;this.state='running';this.destination={};contexts.push(this)
      this.buffers=0;this.resumes=0
      if(stereo)this.createStereoPanner=()=>{
        const pan=node({pan:param()})
        pans.push(pan)
        return pan
      }
    }
    createBuffer(channels,n,rate){
      this.buffers++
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
    async suspend(){this.state='suspended'}
    async resume(){this.resumes++;this.state='running'}
    async close(){this.state='closed'}
  }}
  const audio=skiSound()
  const frame=(patch={},hit=0,opponent,wash)=>audio.update({speed:12,s:10,x:0,load:1,air:0,slip:0,
    snowDepth:.04,sink:0,brake:0,carve:0,pole:0,hits:0,...patch},hit,1,opponent,wash)
  return {audio,frame,contexts,loops,events,pans}
}

test('preparing enabled audio warms one suspended output without starting any voices',t=>{
  const {audio,contexts,loops,events,frame}=setup(t)
  audio.prepare(false)
  assert.equal(contexts.length,0)
  audio.prepare(true)
  audio.prepare(true)
  audio.sound(false)
  frame({},.8)
  const [ctx]=contexts,count=ctx.buffers
  assert.ok(count>0)
  assert.equal(contexts.length,1)
  assert.equal(ctx.state,'suspended')
  assert.equal(loops.length+events.length,0)
  audio.sound(true)
  assert.equal(ctx.state,'running')
  assert.equal(ctx.resumes,1)
  assert.equal(ctx.buffers,count)
  const voices=loops.length
  assert.ok(voices>0)
  audio.sound(false)
  audio.prepare(true)
  audio.sound(true)
  assert.equal(loops.length,voices)
  assert.equal(contexts.length,1)
  assert.equal(ctx.resumes,1)
})

test('a gesture queues resume even if the preparation suspend is still pending',t=>{
  const {audio,contexts,loops}=setup(t)
  window.AudioContext.prototype.suspend=async()=>{}
  audio.prepare(true)
  assert.equal(contexts[0].state,'running')
  audio.sound(true)
  assert.equal(contexts[0].resumes,1)
  assert.ok(loops.length>0)
})

test('a browser-suspended output stays silent until the first gesture',t=>{
  const {audio,contexts,loops}=setup(t)
  const Audio=window.AudioContext
  window.AudioContext=class extends Audio{
    constructor(){super();this.state='suspended'}
    suspend(){assert.fail('context is already suspended')}
  }
  audio.prepare(true)
  audio.sound(false)
  assert.equal(contexts[0].resumes,0)
  assert.equal(loops.length,0)
  audio.sound(true)
  assert.equal(contexts[0].resumes,1)
  assert.ok(loops.length>0)
})

test('a rejected early construction retries only when the player enables sound',t=>{
  const {audio,contexts,loops}=setup(t)
  const Audio=window.AudioContext
  window.AudioContext=class{constructor(){throw new Error('activation required')}}
  audio.prepare(true)
  audio.sound(false)
  assert.equal(contexts.length,0)
  window.AudioContext=Audio
  audio.sound(true)
  assert.equal(contexts.length,1)
  assert.ok(loops.length>0)
})

test('a suspended context can be disposed without ever connecting an output',t=>{
  const {audio,contexts,loops}=setup(t)
  audio.prepare(true)
  audio.dispose()
  assert.equal(contexts[0].state,'closed')
  assert.equal(loops.length,0)
})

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

test('finish banks swell for each racer and fade after the rival passes the line',t=>{
  const {audio,loops,contexts,events}=setup(t,true)
  const world={length:2880,center:s=>{assert.equal(s,2880);return 65}}
  const p={speed:30,x:65,s:2860,yaw:0}
  audio.crowd(p,null,world)
  assert.equal(contexts.length,0)
  audio.sound(true)
  const count=loops.length
  const rival={...p,s:2870}
  audio.crowd({...p,s:2780},rival,world)
  audio.crowd({...p,idle:true},rival,world)
  assert.equal(loops.length,count)
  audio.crowd({...p,s:2800},null,world)
  const [left,right]=loops.slice(count)
  const level=src=>src.out.out.gain.value
  const bearing=src=>src.out.out.out.pan.value
  const distant=level(left),narrow=bearing(right)
  assert.ok(distant>0&&narrow>0)
  audio.crowd(p,null,world)
  const solo=level(left)
  assert.ok(solo>distant*3&&level(right)===solo)
  assert.ok(bearing(right)>narrow&&bearing(left)===-bearing(right))
  audio.crowd(p,rival,world)
  assert.ok(level(left)>solo)
  audio.crowd(p,{...rival,s:2915},world)
  assert.equal(level(left),solo)
  audio.crowd({...p,speed:0},rival,world)
  assert.ok(level(left)>0&&level(left)<solo)
  audio.crowd({...p,x:52},null,world)
  assert.ok(level(left)>level(right))
  audio.crowd({...p,yaw:.8},null,world)
  assert.ok(bearing(left)<0&&bearing(right)<0)
  assert.equal(events.length,0)
  assert.equal(loops.length,count+2)
})

test('cheers share one loop, work without panning and mute on pause or reset',t=>{
  const {audio,loops,events}=setup(t)
  const world={length:2160,center:()=>0}
  const p={x:0,s:2156,speed:28}
  audio.sound(true)
  const count=loops.length
  audio.crowd(p,null,world)
  const [left,right]=loops.slice(count)
  assert.equal(left.buffer,right.buffer)
  assert.notEqual(left.playbackRate.value,right.playbackRate.value)
  assert.equal(left.out.out.out,loops[0].out.out.out)
  const clip=left.buffer.getChannelData(0)
  let energy=0,peak=0
  for(const sample of clip){
    energy+=sample*sample
    peak=Math.max(peak,Math.abs(sample))
  }
  assert.ok(peak<1&&energy/clip.length>.001)
  const audible=()=>left.out.out.gain.value>0&&right.out.out.gain.value>0
  assert.ok(audible())
  audio.sound(false)
  audio.crowd(p,null,world)
  audio.sound(true)
  assert.equal(audible(),false)
  for(const stop of [{done:true},{idle:true},{s:2160},{s:0}]){
    audio.crowd(p,null,world)
    assert.ok(audible())
    audio.crowd({...p,...stop},null,world)
    assert.equal(left.out.out.gain.value,0)
    assert.equal(right.out.out.gain.value,0)
  }
  assert.equal(loops.length,count+2)
  assert.equal(events.length,0)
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

test('a hinge tap and the cloth follow contact independently of a clean crossing',t=>{
  const {audio,frame,events,contexts,loops}=setup(t,true)
  const pose={x:1,s:40,yaw:0}
  const brush={kind:'gate',x:.5,s:40,time:3,side:-1,strength:.8,speed:29,seed:13,rival:false,cloth:1}
  audio.flag(brush,pose)
  assert.equal(contexts.length,0)
  audio.sound(true)
  const initial=loops.length
  frame()
  frame({hits:1})
  audio.flag(brush,{...pose,idle:true})
  audio.flag({...brush,strength:0},pose)
  assert.equal(events.length,0)
  audio.flag(brush,pose)
  assert.equal(events.length,2)
  const [rod,cloth]=events
  assert.ok(rod.buffer.duration<cloth.buffer.duration)
  assert.equal(rod.time,cloth.time)
  assert.ok(rod.out.out.pan.value<cloth.out.out.pan.value&&cloth.out.out.pan.value<-.3)
  for(const src of events){
    const data=src.buffer.getChannelData(0)
    assert.ok(data[0]===0&&data.at(-1)===0)
    assert.ok(data.every(x=>Number.isFinite(x)&&Math.abs(x)<.5))
    assert.ok(data.some(x=>Math.abs(x)>.08))
  }
  audio.flag({...brush,kind:'marker',cloth:0},pose)
  audio.flag({...brush,kind:'sign',cloth:0},pose)
  assert.equal(events.length,4)
  const [marker,sign]=events.slice(2)
  assert.equal(marker.buffer,rod.buffer)
  assert.equal(sign.buffer,rod.buffer)
  assert.ok(marker.playbackRate.value>rod.playbackRate.value)
  assert.ok(sign.playbackRate.value<rod.playbackRate.value)
  audio.sound(false)
  audio.flag(brush,pose)
  audio.sound(true)
  assert.equal(events.length,4)
  assert.equal(loops.length,initial)
})

test('nearby flag sounds use the listener heading and fade for a remote opponent',t=>{
  const {audio,events}=setup(t,true)
  audio.sound(true)
  const listener={x:0,s:20,yaw:Math.PI/2}
  const pass=patch=>{
    audio.flag({kind:'flag',x:0,s:22,time:1,side:1,strength:1,speed:32,
      seed:3,rival:true,cloth:1,...patch},listener)
    return events.slice(-2)
  }
  const [near,ripple]=pass({})
  assert.ok(near.out.out.pan.value<-.6&&ripple.out.out.pan.value<-.4)
  const [far]=pass({s:9})
  assert.ok(far.out.out.pan.value>.6)
  assert.ok(far.out.gain.value<near.out.gain.value*.13)
  const [direct,light]=pass({s:20,rival:false,cloth:.3})
  assert.ok(direct.out.out.pan.value>.35)
  assert.ok(direct.out.gain.value>near.out.gain.value)
  assert.ok(light.out.gain.value<ripple.out.gain.value)
  const [slow]=pass({speed:5})
  const [glance]=pass({strength:.06})
  assert.ok(slow.out.gain.value<near.out.gain.value)
  assert.ok(slow.playbackRate.value<near.playbackRate.value)
  assert.ok(glance.out.gain.value<slow.out.gain.value)
  const count=events.length
  pass({x:16})
  assert.equal(events.length,count)
})

test('flag taps keep headroom for a landing even with no stereo panner',t=>{
  const {audio,events,loops}=setup(t)
  const brush={kind:'gate',x:4,s:16,time:2,side:-1,strength:.85,speed:21,seed:88,rival:false,cloth:.8}
  audio.sound(true)
  for(const impact of [0,1])audio.flag(brush,{x:4.5,s:16,yaw:0,impact})
  assert.equal(events.length,4)
  for(const source of events)assert.equal(source.out.out,loops[0].out.out.out)
  assert.ok(events[2].out.gain.value<events[0].out.gain.value)
  assert.ok(events[3].out.gain.value<events[1].out.gain.value)
})

test('an airborne turn sweeps wind across the ears without firing an impact or starting another loop',t=>{
  const {audio,frame,loops,events,pans}=setup(t,true)
  audio.sound(true)
  const initial=loops.length
  const airborne=patch=>frame({air:1.2,speed:28,load:0,fold:1,...patch})
  const volume=src=>src.out.out.gain.value
  airborne({spin:Math.PI/2})
  const whoosh=loops.find(src=>src.out.out.out===pans[0]&&volume(src)>0)
  const bright=whoosh.out.frequency.value
  const cross=volume(whoosh)
  assert.ok(pans[0].pan.value>.25)
  airborne({spin:-Math.PI/2})
  assert.ok(pans[0].pan.value<-.25)
  assert.equal(volume(whoosh),cross)
  airborne({spin:Math.PI})
  assert.ok(volume(whoosh)<cross*.05)
  assert.ok(whoosh.out.frequency.value<bright)
  airborne({flip:Math.PI/2})
  assert.ok(volume(whoosh)>0&&pans[0].pan.value===0)
  airborne({grab:1})
  const regular=volume(whoosh)
  for(const board of [false,true]){
    airborne({board,grab:1,tweak:1})
    const side=pans[0].pan.value
    assert.ok(board?side>.2:side<-.2)
    assert.ok(volume(whoosh)>regular)
    airborne({board,grab:1,tweak:1,spin:Math.PI})
    assert.ok(Math.abs(pans[0].pan.value+side)<1e-6)
  }
  audio.sound(false)
  assert.equal(volume(whoosh),0)
  audio.sound(true)
  airborne({fold:0})
  assert.equal(volume(whoosh),0)
  assert.equal(loops.length,initial)
  assert.equal(events.length,0)
})

test('nearby skis have their own bearing, range, edge pressure and approach pitch',t=>{
  const {audio,frame,loops,pans,events}=setup(t,true)
  audio.sound(true)
  const initial=loops.length
  const pose={x:0,s:0,y:0,speed:16,yaw:0,carve:.68}
  const other={x:2,s:0,y:0,speed:31,yaw:0,load:1,carve:.52}
  const pass=(patch,player)=>frame({...pose,...player},0,{...other,...patch})
  pass({s:-45})
  assert.equal(loops.length,initial)
  pass({})
  const [rail,wake]=loops.slice(initial)
  const volume=src=>src.out.out.gain.value
  for(const src of [rail,wake]){
    assert.equal(src.out.channelCount,1)
    assert.equal(src.out.out.out,pans[1])
    assert.ok(volume(src)>0)
  }
  assert.ok(pans[0].pan.value<0&&pans[1].pan.value>.6)
  const near=volume(rail)
  pass({x:-2})
  assert.ok(pans[1].pan.value<-.6)
  pass({x:0,s:2},{yaw:Math.PI/2})
  assert.ok(pans[1].pan.value<-.6)
  pass({x:14})
  assert.ok(volume(rail)<near*.16)
  pass({snowDepth:.64})
  assert.ok(volume(rail)<near*.45)
  pass({s:-4})
  const approaching=rail.playbackRate.value
  pass({s:4})
  assert.ok(approaching>rail.playbackRate.value)
  pass({air:1.2,flight:.44})
  assert.equal(volume(rail),0)
  assert.ok(volume(wake)>0)
  pass({y:30})
  assert.equal(volume(wake),0)
  pass({})
  frame(pose,0,null)
  assert.ok(!volume(rail)&&!volume(wake))
  pass({})
  audio.sound(false)
  audio.sound(true)
  assert.ok(!volume(rail)&&!volume(wake))
  pass({})
  assert.equal(loops.length,initial+2)
  assert.equal(events.length,0)
})

test('a close pass still reaches the master on devices without a stereo panner',t=>{
  const {frame,audio,loops}=setup(t)
  audio.sound(true)
  const initial=loops.length
  frame({},0,{s:10,x:1.3,speed:24,load:1,carve:.2})
  assert.ok(loops.length>initial)
  for(const source of loops.slice(initial)){
    assert.equal(source.out.out.out,loops[0].out.out.out)
    assert.ok(source.out.out.gain.value>0)
  }
})

test('powder brushing the shins lifts only the short edge hiss and grains, even at a gate',t=>{
  const {audio,frame,loops,events,contexts}=setup(t)
  audio.sound(true)
  const count=loops.length
  const glide=(wash,patch)=>{
    frame({speed:27,...patch},0,null,wash)
    return loops.map(src=>({gain:src.out.out.gain.value,hz:src.out.frequency.value,
      rate:src.playbackRate.value,tau:src.out.out.gain.target.tau}))
  }
  for(const board of [false,true]){
    const pose={board}
    const clean=glide(0,pose),light=glide(.1,pose),spray=glide(.45,pose),heavy=glide(1,pose)
    assert.deepEqual(glide(2,pose),heavy)
    assert.deepEqual(glide(undefined,pose),clean)
    for(const i of [2,4]){
      assert.ok(clean[i].gain<light[i].gain&&light[i].gain<spray[i].gain&&spray[i].gain<heavy[i].gain)
      assert.ok(spray[i].hz>clean[i].hz&&spray[i].rate===clean[i].rate)
      assert.ok(spray[i].tau<clean[i].tau&&spray[i].tau<.02)
    }
    for(const i of [0,1,3,5])assert.deepEqual(heavy[i],clean[i])
    const gate=glide(0,{board,hits:1}),both=glide(.45,{board,hits:1})
    assert.ok(gate[1].gain>clean[1].gain)
    assert.deepEqual(both[1],gate[1])
    assert.deepEqual(both[2],spray[2])
    contexts[0].currentTime+=.5
  }
  assert.equal(events.length,0)
  assert.equal(loops.length,count)
})

test('a drifting cloud stays audible after a pass but cannot leak through idle or pause',t=>{
  const {audio,frame,loops,pans,events}=setup(t,true)
  const rival={x:-2,s:11,speed:32,carve:.6,load:1}
  audio.sound(true)
  const run=(wash,other,pose)=>{
    frame(pose,0,other,wash)
    return loops.map(src=>src.out.out.gain.value)
  }
  const flat=run(0,rival),pan=pans[1].pan.value
  const near=run(.75,rival)
  assert.equal(pans[1].pan.value,pan)
  assert.deepEqual(near.slice(6),flat.slice(6))
  const distant=run(.75,{...rival,s:50})
  assert.equal(distant[6]+distant[7],0)
  assert.deepEqual(distant,run(.75,null))
  for(const i of [2,4])assert.ok(distant[i]===near[i]&&near[i]>flat[i])
  for(const pose of [{idle:true},{speed:0}])assert.deepEqual(run(1,null,pose),run(0,null,pose))
  run(1,null)
  audio.sound(false)
  run(1,null)
  audio.sound(true)
  for(const i of [2,4])assert.equal(loops[i].out.out.gain.value,0)
  assert.deepEqual(run(0,null).slice(0,6),flat.slice(0,6))
  assert.equal(events.length,0)
})

test('snow on branches sounds only on nearby contact and pans from the impact point',t=>{
  const {audio,events,contexts}=setup(t,true)
  const skier={x:5,y:0,s:32,yaw:0}
  const pocket={x:4,y:1,z:-32,seed:47,strength:.5,hit:false}
  audio.rustle(pocket,skier)
  assert.equal(contexts.length,0)
  audio.sound(true)
  audio.rustle({...pocket,x:25},skier)
  assert.equal(events.length,0)
  audio.rustle(pocket,skier)
  audio.rustle({...pocket,x:6,hit:true,strength:.94},skier)
  const [brush,collision]=events
  assert.ok(brush.out.out.pan.value<-.5&&collision.out.out.pan.value>.5)
  assert.equal(brush.buffer,collision.buffer)
  assert.ok(collision.out.gain.value>brush.out.gain.value)
  assert.ok(brush.playbackRate.value>collision.playbackRate.value)
  const samples=brush.buffer.getChannelData(0)
  assert.ok(samples.every(Number.isFinite)&&samples.some(v=>Math.abs(v)>.1))
  assert.equal(Math.abs(samples.at(-1)),0)
  audio.sound(false)
  audio.rustle(pocket,skier)
  assert.equal(events.length,2)
})

test('solid contacts replace the landing with one directional strike per material',t=>{
  const {audio,frame,events,loops}=setup(t,true)
  audio.sound(true)
  const voices=loops.length
  frame({},.8)
  const landing=events[0].buffer
  for(const [i,kind] of ['tree','lift','lodge','net'].entries()){
    const at=3+i,side=i===1?-1:1
    const collision={kind,at,side,strength:.81,speed:27}
    // The turn has already deflected away from the original approach.
    frame({collision,time:at+.065,hit:.88,speed:6,yaw:-side},.6)
    frame({collision:{...collision},time:at+.08,hit:.85},.6)
    frame({collision,time:at+.4,hit:.24})
    assert.equal(events.length,2+i)
    const source=events.at(-1)
    assert.ok(source.out.out.pan.value*side>.3)
    assert.notEqual(source.buffer,landing)
    const samples=source.buffer.getChannelData(0)
    assert.ok(samples.every(x=>Number.isFinite(x)&&Math.abs(x)<.65))
    assert.ok(samples.some(x=>Math.abs(x)>.05))
    assert.ok(samples[0]===0&&samples.at(-1)===0)
  }
  assert.equal(new Set(events.map(src=>src.buffer)).size,5)
  frame({time:7,collision:null},.5)
  assert.equal(events.at(-1).buffer,landing)
  assert.equal(loops.length,voices)
})

test('a glancing blow is audible without an impact rise and uses pre-contact speed',t=>{
  const {audio,frame,events,loops}=setup(t)
  audio.sound(true)
  const strike=(at,speed,strength)=>{
    const collision={kind:'tree',at,side:-1,speed,strength}
    frame({time:at,collision,speed:1,hit:1},0)
  }
  strike(1,3,.09)
  strike(2,24,.09)
  strike(3,24,.79)
  assert.equal(events.length,3)
  const [soft,quick,heavy]=events.map(src=>src.out.gain.value)
  assert.ok(soft>0&&soft<quick&&quick<heavy&&heavy<=1)
  const master=loops[0].out.out.out
  for(const event of events){
    assert.equal(event.out.out,master)
    assert.equal(event.buffer,events[0].buffer)
  }
})

test('pause, muted contact and stale poses cannot retrigger a solid impact',t=>{
  const {audio,frame,events}=setup(t)
  const hit=(at,age=.015)=>{
    const collision={kind:'lift',at,side:1,speed:21,strength:.62}
    frame({time:at+age,collision,hit:1-age*1.9},.4)
  }
  audio.sound(true)
  hit(2)
  audio.sound(false)
  audio.sound(true)
  hit(2)
  audio.sound(false)
  hit(4)
  audio.sound(true)
  hit(4,.035)
  hit(6,.3)
  assert.equal(events.length,1)
  frame({time:0,idle:true,collision:null})
  hit(2)
  assert.equal(events.length,2)
})

test('falling branches share the approaching side only for the struck tree',t=>{
  const {audio,frame,events}=setup(t,true)
  audio.sound(true)
  const tree={x:5,s:41},collision={...tree,kind:'tree',at:3,side:-1,speed:26,strength:.91}
  const skier={x:4,y:0,s:41,yaw:0,collision,time:3.01,hit:.98}
  const branch={tree,x:5,y:1,z:-41,seed:91,hit:true,strength:.98}
  audio.rustle({...branch,tree:{x:6,s:41}},skier)
  audio.rustle(branch,skier)
  frame(skier,.91)
  const [neighbour,needles,trunk]=events
  assert.equal(neighbour.buffer,needles.buffer)
  assert.notEqual(needles.buffer,trunk.buffer)
  assert.ok(needles.out.gain.value<neighbour.out.gain.value)
  assert.ok(neighbour.out.out.pan.value>0)
  assert.ok(needles.out.out.pan.value<0&&trunk.out.out.pan.value<0)
})

test('a separate touchdown after a midair contact can still sound during cooldown',t=>{
  const {audio,frame,events}=setup(t)
  audio.sound(true)
  const collision={kind:'tree',at:2,side:1,speed:19,strength:.54}
  frame({time:2,hit:1,collision,flight:.48,air:.8},.54)
  frame({time:2.2,hit:.62,collision,flight:.68,air:.08})
  frame({time:2.22,hit:.58,collision,flight:0},.43)
  assert.equal(events.length,2)
  assert.notEqual(events[0].buffer,events[1].buffer)
  assert.ok(events[1].playbackRate.target)
})

test('a timed landing softens one strike and shifts deck pressure into edge lift',t=>{
  const {audio,frame,loops,events,contexts}=setup(t,true)
  audio.sound(true)
  const [,,edge,,grains,deck]=loops,count=loops.length
  const volume=src=>src.out.out.gain.value
  const tone=src=>src.out.frequency.value
  const targets=()=>loops.map(src=>[volume(src),tone(src),src.playbackRate.value])
  const play=(time,pose,hit)=>{
    contexts[0].currentTime=time
    frame({speed:25,...pose},hit)
    return targets()
  }
  const flight={flight:.6,air:.4,load:0}
  const before=play(0,flight)
  assert.deepEqual(play(.05,{...flight,absorb:.42}),before)
  play(.1,{flight:0,air:.018,load:0},.7)
  const ordinary=loops.map(volume)
  // The simulation has landed but the interpolated board is still aloft.
  const landing={absorbed:true,flight:0}
  play(.2,{...landing,air:.018,load:0,absorb:.42},.7)
  assert.deepEqual(loops.map(volume),ordinary)
  assert.equal(events.length,2)
  assert.equal(events[0].buffer,events[1].buffer)
  assert.ok(events[1].out.gain.value<events[0].out.gain.value)
  assert.ok(events[1].playbackRate.value<events[0].playbackRate.value)
  const flat=play(.21,{})
  const low=volume(deck),body=tone(deck),high=volume(edge),cut=tone(edge),rough=volume(grains)
  play(.31,{...landing,absorb:1})
  assert.ok(volume(deck)>2*low&&tone(deck)<body)
  assert.ok(volume(edge)<high)
  play(.56,{...landing,rebound:1})
  assert.equal(volume(deck),low)
  assert.equal(volume(grains),rough)
  assert.ok(volume(edge)>2*high&&tone(edge)>cut)
  assert.deepEqual(play(.9,{}),flat)
  assert.equal(events.length,2)
  assert.equal(loops.length,count)
})

test('press and lift require an aligned landing, while a stumble rasps on the slipping side',t=>{
  const {audio,frame,loops,events,pans}=setup(t,true)
  audio.sound(true)
  const [,,edge,wash,grains]=loops
  const volume=src=>src.out.out.gain.value
  const mix=()=>loops.map(src=>[volume(src),src.out.frequency.value])
  for(const board of [true,false]){
    const play=patch=>{frame({board,...patch});return mix()}
    const flat=play({})
    const cut=volume(edge),rasp=volume(grains),rush=volume(wash)
    assert.deepEqual(play({absorb:.42,rebound:1}),flat)
    assert.deepEqual(play({hit:1,absorbed:true,absorb:1,rebound:1}),flat)
    play({stumble:1})
    assert.ok(volume(edge)<cut&&volume(grains)>3*rasp&&volume(wash)>rush)
    play({absorbed:true,rebound:1})
    const firm=volume(edge),dry=volume(wash)
    play({absorbed:true,rebound:1,snowDepth:.64,sink:.1})
    assert.ok(volume(edge)<firm*.4&&volume(wash)>dry)
    const skid=play({slip:.8})
    assert.deepEqual(play({slip:.8,absorbed:true,rebound:1}),skid)
    for(const slip of [-.45,.45]){
      play({stumble:1,slip})
      assert.ok(slip*pans[0].pan.value<0)
    }
    play({stumble:1,snowDepth:.64,speed:.2})
    for(const src of loops)assert.ok(src.out.frequency.value>0)
  }
  audio.sound(false)
  frame({absorbed:true,absorb:1},1)
  audio.sound(true)
  frame({absorbed:true,rebound:1})
  assert.equal(events.length,0)
})
