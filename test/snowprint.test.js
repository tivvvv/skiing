import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshLambertMaterial,Object3D,Scene,Vector3} from 'three'
import {bindImprint,bindPoleBaskets,tracks} from '../src/snowprint.js'
import {basketOffset} from '../src/poles.js'
import {createReplay} from '../src/replay.js'

function setup(){
  const scene=new Scene(),material=new MeshLambertMaterial()
  bindImprint(material,scene)
  const run=tracks(scene)
  const shader={uniforms:{},vertexShader:'// IMPRINT_VERTEX',fragmentShader:'// IMPRINT_NORMAL\n// IMPRINT_COLOR'}
  material.onBeforeCompile(shader)
  const {width:size,data}=shader.uniforms.printMap.value.image
  const coord=m=>Math.floor(m*40)&(size-1)
  const at=(x,s)=>data[coord(s)*size+coord(x)]-128
  const draw=(s,options={})=>run.stamp({
    x:0,s,board:false,boardYaw:0,air:0,load:1,brake:0,tuck:0,
    carve:0,slip:0,sink:0,snowDepth:0,...options
  })
  const {rider,stance,bows,snowPush}=shader.uniforms
  return {scene,material,baskets:shader.uniforms.baskets.value,
    at,draw,run,reset:run.reset,pose:rider.value,stance:stance.value,bows:bows.value,push:snowPush.value}
}

test('snow shading follows both pole baskets at render time between simulation steps',()=>{
  const {scene,material,baskets}=setup()
  const root=new Object3D()
  scene.add(root)
  const poles=['left','right'].map((side,i)=>{
    const pole=new Object3D()
    pole.name='pole-'+side
    pole.position.set(i-.5,1,0)
    root.add(pole)
    return pole
  })
  bindPoleBaskets(scene,root)
  for(const turn of [0,.6,-.3]){
    root.position.set(turn,3,-8)
    root.rotation.y=turn
    poles[0].rotation.x=turn
    scene.updateMatrixWorld()
    material.onBeforeRender()
    for(const [i,pole] of poles.entries()){
      const point=pole.localToWorld(new Vector3(0,-basketOffset,0))
      assert.ok(baskets[i].distanceTo(point)<1e-6)
    }
  }
})

test('the front channel follows the loaded edge and does not stamp beyond the bindings',()=>{
  const {draw,at,bows}=setup()
  const glide={speed:19,carve:.7,sink:.14,snowDepth:.6}
  draw(0,glide);draw(1,glide)
  assert.ok(bows.x>.5&&bows.y>0&&bows.z>1)
  assert.equal(at(.17,1.7),0)
  draw(2,{...glide,board:true})
  assert.ok(bows.x>.5&&bows.y===0&&bows.z<1)
  draw(3,{...glide,air:.5,load:0})
  assert.equal(bows.x,0)
  draw(4,{...glide,speed:.5})
  assert.equal(bows.x,0)
})

test('a loaded basket punches one small cup and rim even at rest across a texture seam',()=>{
  const {draw,at,reset}=setup()
  const tip={x:.7125,s:25.6,y:0,side:1,strength:1,hit:true}
  const press={speed:0,snowDepth:.7,poleContacts:[tip]}
  for(const excluded of [{board:true},{air:.5},{load:0},{idle:true}]){
    draw(26,{...press,...excluded})
    assert.equal(at(tip.x,tip.s),0)
  }
  reset()
  draw(26)
  draw(26.01,press)
  const depth=-at(tip.x,tip.s)
  assert.ok(depth>32&&at(tip.x,tip.s-.01)<-32)
  assert.ok(at(tip.x+.075,tip.s)>0)
  assert.equal(at(tip.x+.125,tip.s),0)
  reset()
  draw(26,{...press,snowDepth:0})
  assert.ok(-at(tip.x,tip.s)<depth&&at(tip.x,tip.s)<0)
})

test('light pole contact leaves the same broken trace at different frame rates and lifts cleanly',()=>{
  const {draw,at,reset}=setup()
  const x=.7125
  const stroke=(s,side=1)=>({speed:10,poleContacts:[{x,s,y:0,side,strength:.14,hit:false}]})
  function sample(hz){
    reset()
    for(let j=0;j<=hz;j++)draw(10*j/hz,stroke(10*j/hz))
    return Array.from({length:400},(_,i)=>at(x,(i+.5)/40))
  }
  const line=sample(120)
  assert.deepEqual(sample(20),line)
  const marks=line.filter(v=>v<0)
  assert.ok(marks.length>10&&marks.length<line.length/2&&Math.min(...marks)>=-5)
  reset()
  draw(0,stroke(0));draw(1,stroke(1,-1));draw(1.4);draw(2,stroke(2,-1))
  for(let i=0;i<80;i++)assert.equal(at(x,(i+.5)/40),0)
})

test('scrubbing restores pole punctures only after their recorded frame',()=>{
  const {run,at}=setup(),film=createReplay()
  const tip={x:-.7,s:.55,y:0,side:-1,strength:.9,hit:true}
  for(let i=0;i<4;i++){
    const p={x:0,s:.5*i,speed:5,air:0,load:1,boardYaw:0,slip:0,carve:0,tuck:0,
      brake:0,sink:0,snowDepth:.4,poleContacts:i===2?[tip]:null}
    run.stamp(p)
    film.record(i/10,p,1,0)
  }
  const live=at(tip.x,tip.s)
  assert.ok(live<-15)
  for(const t of [.1,.2,.199,.3,.1]){
    run.seek(film.sample(t),t,film.frames)
    assert.equal(at(tip.x,tip.s),t<.2?0:live)
  }
  run.resume()
  assert.equal(at(tip.x,tip.s),live)
})

test('deep snow compresses around resting boots and releases on takeoff',()=>{
  const {draw,pose,stance}=setup()
  draw(3,{x:1.8,sink:.64})
  assert.ok(pose.z>.32&&pose.z<.64)
  assert.equal(pose.w,1)
  assert.deepEqual([pose.x,pose.y],[1.8,-3])
  assert.ok(stance.z>.14)
  draw(3,{x:1.8,board:true,boardYaw:Math.PI/2,sink:.3})
  assert.ok(Math.abs(stance.x)<.001&&stance.y===1&&stance.z===0)
  assert.ok(pose.z>0&&pose.z<.2)
  draw(3.1,{sink:.25,air:.6,load:0})
  assert.equal(pose.z,0)
  assert.equal(pose.w,0)
  draw(3.3,{sink:0})
  assert.equal(pose.z,0)
  assert.equal(pose.w,1)
})

test('only loaded boots moving through deep snow raise a temporary ridge',()=>{
  const {draw,at,push,bows}=setup()
  const deep={speed:4,sink:.47,snowDepth:.7}
  draw(0,{...deep,sink:.04})
  const length=push.x
  assert.equal(push.y,0)
  draw(.4,deep)
  const height=push.y
  assert.ok(height>0&&push.x>length)
  assert.equal(at(.17,.72),0)
  draw(.4,{...deep,speed:1})
  assert.ok(push.y>0&&push.y<height)
  draw(.4,{...deep,speed:0})
  assert.ok(push.x>length)
  assert.equal(push.y,0)
  draw(.4,{...deep,load:0})
  assert.equal(push.y,0)
  draw(.4,{...deep,air:.5})
  assert.equal(push.x,length)
  assert.equal(push.y,0)
  for(const slip of [-1.12,1.12]){
    draw(.4,{...deep,board:true,boardYaw:slip,slip})
    assert.ok(push.y>0)
    assert.ok(Math.abs(Math.hypot(push.w,bows.w)-1)<1e-8)
    assert.ok(Math.abs(Math.atan2(bows.w,push.w)-slip)<1e-8)
  }
})

test('scrubbing away from a sunken turn restores its pressure and heading',()=>{
  const {run,push}=setup(),film=createReplay()
  const frames=[]
  for(let i=0;i<12;i++){
    const pose={x:0,s:i*.12,air:0,speed:1+i,sink:.55-.04*i,snowDepth:.63,
      load:.8,brake:0,tuck:0,carve:.33,slip:.4-.03*i,boardYaw:.4-.03*i,yaw:0}
    film.record(i/60,pose,1,0)
    run.stamp(pose)
    frames.push(push.clone())
  }
  for(const i of [2,7,1,2]){
    const t=i/60
    run.seek(film.sample(t),t,film.frames)
    assert.deepEqual(push,frames[i])
  }
  run.resume()
  assert.deepEqual(push,frames.at(-1))
})

test('skis cut two grooves with raised lips, a skidding board sweeps a wider channel',()=>{
  const {draw,at,reset}=setup()
  draw(0);draw(1.5)
  assert.ok(at(-.17,.6)<0 && at(.17,.6)<0)
  assert.ok(at(0,.6)>=0 && at(.28,.6)>0)
  reset()
  draw(0,{board:true});draw(1.5,{board:true})
  assert.ok(at(0,.6)<0 && at(.38,.6)===0)
  reset()
  const skid={board:true,boardYaw:1.05,slip:1.05,brake:1}
  draw(0,skid);draw(1.5,skid)
  assert.ok(at(.38,.6)<0 && at(-.38,.6)<0)
})

test('on packed snow the loaded edge cuts deeper than the lifted side in either turn',()=>{
  const {draw,at,reset}=setup()
  for(const board of [false,true])for(const sign of [-1,1]){
    reset()
    const turn={board,carve:.92*sign,slip:.065*sign,boardYaw:.065*sign,yaw:0,speed:18}
    for(let j=0;j<=40;j++)draw(j*.3,turn)
    // Compare the two sides of the same base, straddling the texture
    // seam for the board. The outside ski carries most of the load.
    const center=board?0:-.2
    function flank(side){
      let peak=0
      for(let i=0;i<(board?6:3);i++){
        const x=sign*(center+side*(i+.5)/40)
        let sum=0
        for(let j=80;j<400;j++)sum-=at(x,(j+.5)/40)
        peak=Math.max(peak,sum/320)
      }
      return peak
    }
    assert.ok(flank(1)>1.6*flank(-1))
    assert.ok(flank(-1)>0)
  }
})

test('pressure and deeper snow increase the cut, even across the texture seam',()=>{
  const {draw,at,reset}=setup()
  function depth(opts){
    reset()
    draw(25,opts);draw(26.5,opts)
    return -at(-.17,25.6)
  }
  const packed=depth({load:1})
  assert.ok(packed>depth({load:.08}))
  const deep=depth({snowDepth:.62,sink:.14})
  assert.ok(deep>packed*2)
  assert.ok(depth({snowDepth:.85,sink:.44,load:2.3})>deep)
  for(let s=25.1;s<26.1;s+=.025)assert.ok(at(-.17,s)<0)
})

test('a buried blade leaves an irregular wall without corrugating every grain',()=>{
  const {draw,at,reset}=setup()
  const rms=values=>Math.sqrt(values.reduce((sum,v)=>sum+v*v,0)/values.length)
  const diff=values=>values.slice(1).map((v,i)=>v-values[i])
  for(const board of [false,true]){
    reset()
    const deep={board,tuck:.72,sink:.42,snowDepth:.68,speed:6}
    for(let i=0;i<=100;i++)draw(i*.1,deep)
    const wall=[],ridge=[]
    for(let i=40;i<360;i++){
      const s=(i+.5)/40
      // Locate the outer wall 6 cm below the surface, interpolating
      // adjacent texel centres as the texture sampler does.
      const height=j=>at((j+.5)/40,s)
      let j=board?0:6
      while(j<20&&height(j)<-44)j++
      const a=height(j-1),b=height(j)
      assert.ok(a<-44&&b>=-44)
      wall.push((j-.5+(-44-a)/(b-a))/40)
      ridge.push((height(-1)+height(0))/2)
    }
    assert.ok(Math.max(...wall)-Math.min(...wall)>.02,'retain centimetre-scale variation')
    assert.ok(rms(diff(diff(wall)))<.005,'no sharp left-right steps every 25 mm')
    if(!board){
      assert.ok(ridge.filter(h=>h>0).length>ridge.length/2,'retain displaced snow between the skis')
      assert.ok(rms(diff(ridge))<6,'the second ski should not shear off high teeth')
    }
  }
})

test('takeoff, recovery and texture scrolling never bridge gaps or repeat old prints',()=>{
  const {draw,at,reset}=setup()
  draw(0);draw(1)
  assert.ok(at(.17,.5)<0)
  draw(1.5,{air:.6,load:0});draw(3);draw(4)
  assert.equal(at(.17,2),0)
  assert.ok(at(.17,3.5)<0)
  draw(4,{x:6})
  assert.equal(at(3,4),0)
  for(let s=5;s<=27;s++)draw(s,{x:6})
  assert.equal(at(.17,26.1),0)
  assert.ok(at(6.17,26.1)<0)
  reset()
  assert.equal(at(6.17,26.1),0)
})

test('continuous bank height and texture do not depend on the frame spacing of a straight traverse',()=>{
  const {draw,at,reset}=setup()
  function sample(rate,board,snowDepth){
    reset()
    const angle=.64,sin=Math.sin(angle),cos=Math.cos(angle)
    const slip=board?.77:.09
    for(let frame=0;frame<=rate/2;frame++){
      const metres=30*frame/rate
      draw(metres*cos,{board,boardYaw:angle+slip,slip,carve:.67,x:metres*sin,
        yaw:angle,speed:30,sink:.15*snowDepth,snowDepth})
    }
    const values=[]
    for(let i=0;i<300;i++){
      const d=2+i*.025
      for(let j=-42;j<=42;j++){
        const across=j*.025
        values.push(at(across*cos+d*sin,d*cos-across*sin))
      }
    }
    return values
  }
  for(const board of [false,true])for(const depth of [0,.6]){
    const base=sample(120,board,depth)
    const bank=base.reduce((sum,v)=>sum+Math.max(0,v),0)
    assert.ok(bank>1000)
    for(const hz of [20,60,90,144]){
      const low=sample(hz,board,depth)
      const diff=low.reduce((sum,v,i)=>sum+Math.abs(v-base[i]),0)
      assert.ok(diff<bank*.01,`${hz}Hz change ${diff} in bank of ${bank}`)
    }
  }
})

test('a touchdown loads the tails gradually without filling the flight gap',()=>{
  const {draw,at}=setup()
  const setupBoard={board:true,speed:22,load:1.4,snowDepth:.6,sink:.08}
  draw(0,setupBoard)
  draw(1,setupBoard)
  draw(1.3,{...setupBoard,air:.5,load:0})
  draw(3.8,{...setupBoard,air:.5,load:0})
  draw(5,setupBoard)
  assert.equal(at(0,3.8),0)
  assert.ok(at(0,4.5)<0)
  assert.ok(at(0,4.5)>at(0,4.86))
  assert.equal(at(0,5.25),0)
})

test('a board sliding either way scrapes deeper and piles more snow on the tail side',()=>{
  const {draw,at,reset,bows}=setup()
  for(const sign of [-1,1]){
    reset()
    const slip=sign*1.21
    const skid={board:true,brake:1,carve:.68*sign,boardYaw:slip,slip,
      speed:8,snowDepth:.65,sink:.22}
    for(let i=0;i<=30;i++)draw(i*.25,skid)
    assert.equal(bows.w,Math.sin(slip))
    function profile(side){
      let cut=0,lip=0
      for(let i=40;i<260;i++){
        for(let j=0;j<44;j++){
          const v=at(side*(j+.5)/40,(i+.5)/40)
          if(j<16)assert.ok(v<0,'the scraped floor should remain continuous')
          if(j>=34)assert.ok(v>=0,'raised snow should not wrap to a depression')
          cut+=Math.max(0,-v)
          lip+=Math.max(0,v)
        }
      }
      return {cut,lip}
    }
    const tail=profile(-sign),nose=profile(sign)
    assert.ok(tail.cut>1.45*nose.cut && nose.cut>0)
    assert.ok(tail.lip>2*nose.lip && nose.lip>0)
  }
})

test('a straight traverse does not cut regularly spaced crossbars into the snow',()=>{
  const {draw,at}=setup()
  const turn={speed:30,boardYaw:.42,slip:.42,carve:.99,snowDepth:.6,sink:.09}
  for(let i=0;i<=72;i++)draw(i*.25,turn)
  const line=Array.from({length:600},(_,j)=>at(-.18,2+(j+.5)/40))
  const mean=line.reduce((sum,h)=>sum+h,0)/line.length
  const energy=line.reduce((sum,h)=>sum+(h-mean)**2,0)
  assert.ok(energy>line.length,'retain natural texture in the groove')
  // In a 15 m sample no single 10-35 cm wavelength should dominate the cut.
  for(let k=Math.ceil(15/.35);k<=15/.10;k++){
    let x=0,y=0
    for(let i=0;i<line.length;i++){
      const angle=2*Math.PI*k*i/line.length
      x+=(line[i]-mean)*Math.cos(angle)
      y+=(line[i]-mean)*Math.sin(angle)
    }
    const share=2*(x*x+y*y)/(energy*line.length)
    assert.ok(share<.18,`${15/k} m ripple accounts for ${share*100}% of variance`)
  }
})

test('sparse frames follow a carved arc in either direction',()=>{
  const {draw,at,reset}=setup()
  for(const sign of [-1,1]){
    function sample(rate){
      reset()
      const radius=45
      for(let i=0;i<=rate/2;i++){
        const angle=30*i/rate/radius,yaw=sign*angle
        draw(radius*Math.sin(angle),{x:sign*radius*(1-Math.cos(angle)),
          speed:30,yaw,boardYaw:yaw+.12*sign,slip:.12*sign,carve:.9*sign,
          snowDepth:.6,sink:.09})
      }
      const values=[]
      for(let i=80;i<520;i++)for(let j=-24;j<100;j++){
        values.push(at(sign*(j+.5)/40,(i+.5)/40))
      }
      return values
    }
    const base=sample(120),low=sample(20)
    const total=base.reduce((sum,v)=>sum+Math.abs(v),0)
    const diff=low.reduce((sum,v,i)=>sum+Math.abs(v-base[i]),0)
    assert.ok(diff<total*.006,`20 Hz changed ${diff/total*100}% of the arc`)
  }
})
