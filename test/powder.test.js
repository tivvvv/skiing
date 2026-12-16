import test from 'node:test'
import assert from 'node:assert/strict'
import {DirectionalLight,Group,Vector3} from 'three'
import {crystals,spray} from '../src/powder.js'
import {createBeam} from '../src/headlamp.js'

function setup(height=()=>0,rival=false){
  const group=new Group(),scene=new Group(),sun=new DirectionalLight()
  scene.add(group,sun)
  const plume=spray(group,{height},rival)
  const mesh=group.children[0]
  const pose={x:0,y:0,s:0,speed:22,yaw:0,boardYaw:0,carve:0,slip:0,brake:0,
    tuck:0,air:0,load:1,snowDepth:.64,sink:.12,impact:0}
  return {plume,pose,mesh,geo:mesh.geometry,scene,sun}
}

test('spray follows distance, snow depth and edge pressure across frame rates',()=>{
  const {plume,pose,geo}=setup()
  function count(hz,overrides={}){
    plume.reset()
    for(let i=1;i<=hz/2;i++){
      plume.update({...pose,s:pose.speed*i/hz,...overrides},1/hz,i/hz)
    }
    return geo.instanceCount
  }
  const glide=count(60)
  assert.ok(glide>count(60,{snowDepth:.05,sink:.01}))
  assert.ok(glide>count(60,{load:.25}))
  const turn={carve:.9,slip:.25}
  const cut=count(60,turn)
  assert.ok(cut>glide)
  for(const hz of [30,120])assert.ok(Math.abs(count(hz,turn)-cut)<=2)
})

test('the outer crest changes sides with the edge and settles on a straight glide',()=>{
  const {plume,pose,geo,mesh}=setup()
  const {params,flow}=geo.attributes
  const dt=1/60
  let t=0
  for(const turn of [1,-1,0]){
    const start=geo.instanceCount
    const p={...pose,carve:turn,load:1.2,snowDepth:0,sink:0}
    for(let i=0;i<24;i++){
      t+=dt
      plume.update({...p,s:p.speed*t},dt,t)
    }
    let mist=0,crest=0
    for(let i=start;i<geo.instanceCount;i++){
      const tile=params.getW(i)
      if(tile<0||tile>=12)continue
      if(tile>=8){
        assert.ok(flow.getW(i)>=.83&&flow.getW(i)<1.15)
        mist++
      }else assert.ok(flow.getW(i)<.66)
      const curl=tile-Math.floor(tile)
      if(curl>0){
        assert.equal(Math.sign(flow.getX(i)),-turn)
        assert.ok(curl<=.801)
        crest++
      }
    }
    assert.ok(mist>0)
    assert.equal(crest>0,turn!==0)
  }
  assert.ok(geo.instanceCount<2048)
  const frame=capture(mesh)
  plume.seek(pose,.4)
  plume.resume()
  assert.deepEqual(capture(mesh),frame)
})

test('a double plant sheds a small burst at each tip, even before the skis start moving',()=>{
  const {plume,geo,pose,mesh}=setup((x,s)=>.2*x-.3*s)
  const {origin,flow}=geo.attributes
  const tips=[-1,1].map(side=>({x:.68*side,s:-.45,y:.2*side-.07,side,strength:1,hit:true}))
  const press={...pose,speed:0,poleContacts:tips}
  for(const state of [{board:true},{air:.3},{idle:true},{load:0}]){
    plume.update({...press,...state},.02,.02)
  }
  assert.equal(geo.instanceCount,0)
  plume.update(press,.02,.04)
  const frame=capture(mesh)
  assert.ok(frame.count>=8&&frame.count<=16)
  for(let i=0;i<frame.count;i++){
    const tip=tips[Number(i>=frame.count/2)]
    assert.ok(Math.abs(origin.getX(i)-tip.x)<.001&&Math.abs(origin.getZ(i)+tip.s)<.001)
    assert.ok(Math.abs(origin.getY(i)-tip.y-.012)<.001)
    const lift=flow.getY(i)-.2*flow.getX(i)-.3*flow.getZ(i)
    assert.ok(lift>0&&lift<2.25&&flow.getW(i)<.25)
  }
  plume.update({...press,poleContacts:tips.map(tip=>({...tip,hit:false}))},.02,.06)
  assert.equal(geo.instanceCount,frame.count)
  plume.seek(press,.03)
  assert.equal(geo.instanceCount,0)
  plume.seek(press,.04)
  assert.deepEqual(capture(mesh),frame)
  plume.resume()
  assert.equal(geo.instanceCount,frame.count)
})

test('a resting tip flicks only a few grains per second while sliding',()=>{
  const {plume,geo,pose}=setup()
  function count(hz){
    plume.reset()
    for(let i=1;i<=hz;i++){
      const t=i/hz,s=pose.speed*t
      const tip={x:.8,s:s-.7,y:0,side:1,strength:.14,hit:false}
      plume.update({...pose,s,poleContacts:[tip]},1/hz,t)
    }
    let chips=0
    for(let i=0;i<geo.instanceCount;i++)if(geo.attributes.origin.getX(i)>.7)chips++
    return chips
  }
  const slow=count(20)
  assert.ok(slow>0&&slow<5)
  assert.equal(count(120),slow)
})

test('the short edge spray follows the swept sidecut and peels away close to the slope',()=>{
  const height=(x,s)=>.22*x-.36*s
  const dt=1/60,yaw=.27,angle=.46
  for(const board of [false,true]){
    const {pose,plume,geo}=setup(height)
    const {origin,flow,params}=geo.attributes
    const along=t=>pose.speed*t
    const state={...pose,board,yaw,boardYaw:angle,slip:angle-yaw,carve:.86,brake:.3}
    for(let j=0;j<=24;j++){
      const t=dt*j,x=along(t)*Math.sin(yaw),s=along(t)*Math.cos(yaw)
      plume.update({...state,x,s,y:height(x,s)},dt,t)
    }
    let count=0
    for(let i=0;i<geo.instanceCount;i++){
      const birth=origin.getW(i)
      if(params.getW(i)<16||birth<0)continue
      const x=origin.getX(i),s=-origin.getZ(i)
      const dx=x-along(birth)*Math.sin(yaw),ds=s-along(birth)*Math.cos(yaw)
      const back=-dx*Math.sin(angle)-ds*Math.cos(angle)
      const offset=Math.abs(dx*Math.cos(angle)-ds*Math.sin(angle))
      const above=origin.getY(i)-height(x,s)
      assert.ok(back>=-.37&&back<=.74)
      if(board)assert.ok(Math.abs(offset-.128)<.001)
      else assert.ok(offset>.25&&offset<.36)
      assert.ok(above>0&&above<.025)
      const lift=flow.getY(i)-height(flow.getX(i),-flow.getZ(i))
      assert.ok(lift>0&&lift<5)
      assert.ok(flow.getW(i)<.2)
      count++
    }
    assert.ok(count>0)
  }
})

test('deep slow snow peels from the compacted pocket at the tips and in front of the cuffs',()=>{
  for(const board of [false,true]){
    const {pose,plume,geo}=setup()
    const {origin,flow,params}=geo.attributes
    function sample(speed,sink){
      plume.reset()
      const state={...pose,board,speed,sink,snowDepth:.73}
      const dt=1/60
      for(let j=0;j<=60;j++)plume.update({...state,s:j*speed*dt},dt,j*dt)
      let cuffs=0,noses=0
      for(let i=0;i<geo.instanceCount;i++){
        if(params.getW(i)<20||origin.getW(i)<0)continue
        const ahead=-origin.getZ(i)-speed*origin.getW(i)
        const side=origin.getX(i)
        const r=Math.hypot(side*.98,ahead*.72)
        const k=Math.max(0,Math.min(1,(r-.32)/.94))
        const floor=-.7*(sink-.105)*(1-k*k*(3-2*k))
        const h=origin.getY(i)-floor
        assert.ok(h>.045&&h<.065)
        assert.ok(flow.getW(i)<.34)
        assert.ok(ahead>.1&&ahead<.94)
        if(ahead<.5)cuffs++
        else noses++
      }
      return {cuffs,noses}
    }
    const low=sample(7,.42)
    assert.ok(low.cuffs>0&&low.noses>0)
    for(const [speed,sink] of [[0,.56],[7,.045],[23,.14]]){
      assert.deepEqual(sample(speed,sink),{cuffs:0,noses:0})
    }
  }
})

test('a landing throws a single burst on both sides, then the wake expires in air',()=>{
  const {plume,pose,geo,mesh}=setup()
  const dt=1/60,air={...pose,air:.32,load:0}
  plume.update(air,dt,dt)
  assert.equal(geo.instanceCount,0)
  const touch={...pose,impact:.8,carve:1,load:2}
  plume.update(touch,dt,2*dt,touch.impact)
  const burst=geo.instanceCount,flow=geo.getAttribute('flow')
  let balance=0
  for(let i=0;i<burst;i++)balance+=Math.sign(flow.getX(i))
  assert.ok(burst>0&&Math.abs(balance)<=2)
  plume.update({...touch,s:pose.speed*dt,impact:.74},dt,3*dt)
  const wake=geo.instanceCount-burst
  assert.ok(wake>0&&wake<burst/2)
  plume.update(air,dt,4*dt)
  assert.equal(geo.instanceCount,burst+wake)
  assert.equal(mesh.visible,true)
  plume.update(air,dt,2)
  assert.equal(mesh.visible,false)
  plume.reset()
  assert.equal(geo.instanceCount,0)
})

test('only airborne shards in the path of the following rider brush the suit',()=>{
  const {plume,pose,geo}=setup(undefined,true)
  const {origin,flow,params,slopes}=geo.attributes
  const leader={...pose,s:13,speed:34,carve:.72}
  plume.update(leader,.02,1)
  assert.ok(geo.instanceCount>0)
  // Isolate one moving chip, with a known position after drag and fall.
  // Both the rider and the particle are on a sloping traverse.
  geo.instanceCount=1
  const dx=.16,ds=-.36,x=1,s=3,age=.25,flight=(1-Math.exp(-age*1.25))/1.25
  const y=x*dx+s*ds,climb=.52,rise=(climb+9.81*(age-flight)/1.25)/flight
  const rider={...pose,x,y,s,carve:0,sink:0,speed:31,yaw:.47}
  const sx=Math.sin(rider.yaw),sz=Math.cos(rider.yaw)
  origin.setXYZW(0,x+3*flight,y+(3*dx-5*ds)*flight,-s+5*flight,1-age)
  flow.setXYZW(0,-3,rise-3*dx+5*ds,-5,.62)
  slopes.setXY(0,dx,ds)
  params.setXYZW(0,.023,1,0,-1)
  function sample(offset=0,back=0,patch={}){
    const rx=offset*sz-back*sx,rs=-offset*sx-back*sz
    plume.follow({...rider,x:x+rx,s:s+rs,y:y+rx*dx+rs*ds,...patch},leader)
    return plume.wash()
  }
  const direct=sample()
  assert.ok(direct>.1&&direct<1)
  assert.equal(sample(0,0,{speed:0}),0)
  assert.equal(sample(0,0,{y:y+.7}),0)
  assert.equal(sample(-.57),0)
  assert.equal(sample(.57),0)
  assert.ok(sample(.35)>0&&sample(.35)<direct)
  assert.ok(sample(0,.86)>0)
  assert.equal(sample(0,-1.3),0)
  for(const kind of [-2,0,8,12,16,20]){
    params.setW(0,kind)
    assert.equal(sample(),0)
  }
  params.setW(0,-1)
  flow.setW(0,.23)
  assert.equal(sample(),0)
  flow.setW(0,.62)
  assert.equal(sample(),direct)
  plume.reset()
  assert.equal(plume.wash(),0)
})

test('both wakes part, only one follows the visor and a seek restores both live uniforms',()=>{
  for(const rival of [false,true]){
    const {plume,pose}=setup(undefined,rival)
    const {chaser,heading,pace}=plume.uniforms
    const state=()=>[...chaser.value.toArray(),...heading.value.toArray(),pace.value]
    const leader={...pose,s:15,speed:30},trailer={...pose,s:8,speed:29,carve:.64,yaw:.17}
    plume.update(leader,.02,1)
    plume.follow(trailer,leader)
    const live=state()
    assert.equal(chaser.value.w,1)
    assert.equal(heading.value.x,Math.sin(trailer.yaw))
    assert.equal(pace.value,rival?trailer.speed:0)
    plume.seek(leader,.93)
    plume.follow({...trailer,s:12,carve:-.23,yaw:-.5},leader)
    assert.notDeepEqual(state(),live)
    plume.seek(leader,.94)
    plume.follow(null,leader)
    assert.equal(chaser.value.w,0)
    plume.resume()
    assert.deepEqual(state(),live)
    for(const patch of [{s:34},{s:-50},{x:45},{idle:true},{speed:2}]){
      plume.follow({...trailer,...patch},leader)
      assert.equal(chaser.value.w,0)
    }
  }
})

test('a collision scatters chips on the struck side only after contact, even on a fading landing',()=>{
  const {plume,pose,geo,mesh}=setup()
  const {origin,flow}=geo.attributes
  for(const side of [-1,1]){
    plume.reset()
    const collision={at:2.49,strength:.82,yaw:0,slip:0,side}
    const p={...pose,speed:0,hit:1,time:2.5,yaw:side*1.26,impact:.79,collision}
    plume.update(p,.05,18,0)
    const n=geo.instanceCount
    assert.equal(n,Math.floor(129*collision.strength))
    let toward=0
    for(let i=0;i<n;i++){
      assert.ok(origin.getW(i)>=17.99-1e-6)
      if(flow.getX(i)*side>0)toward++
    }
    assert.ok(toward>.6*n&&toward<.88*n)
    const emitted=capture(mesh)
    plume.seek(p,17.98)
    assert.equal(mesh.visible,false)
    plume.resume()
    assert.deepEqual(capture(mesh),emitted)
    plume.update(p,.05,18.05,0)
    assert.equal(geo.instanceCount,n)
  }
})

test('landing on a firm piste carries the fan forward, a collision does not',()=>{
  const {plume,pose,geo}=setup()
  const {flow,params}=geo.attributes
  const speed=35,dt=1/60
  for(const hit of [0,1]){
    plume.reset()
    const p={...pose,sink:0,snowDepth:0,speed,impact:.95,load:2,hit}
    plume.update(p,dt,dt,p.impact)
    let wings=0
    for(let i=0;i<geo.instanceCount;i++){
      if(params.getW(i)>=16)continue
      const forward=-flow.getZ(i)/speed
      if(hit)assert.ok(forward<.38)
      else{
        assert.ok(forward>.17&&forward<.66)
        assert.ok(flow.getY(i)>2)
        wings|=flow.getX(i)>0?1:2
      }
    }
    if(!hit)assert.equal(wings,3)
  }
})

test('crystal exposure follows replay speed without carrying a previous frame forward',()=>{
  const group=new Group()
  const dust=crystals(group)
  const {rush}=group.children[0].material.uniforms
  function at(speed){
    dust({speed,yaw:.3},speed/10,speed)
    return rush.value
  }
  assert.equal(at(10),0)
  const cruising=at(26)
  assert.ok(cruising>0&&cruising<1)
  assert.equal(at(43),1)
  assert.equal(at(26),cruising)
  assert.equal(at(0),0)
})

test('powder transmits warm sunlight at dusk and loses it in shadow or under cloud',()=>{
  const {plume,pose,mesh,scene}=setup()
  const scatter=mesh.material.uniforms.scatter.value
  plume.update({...pose,weather:1},1/30,1)
  const dusk=scatter.clone()
  assert.equal(dusk.w,1)
  scene.userData.shelter=.75
  plume.seek({...pose,weather:0},.95)
  assert.ok(scatter.y>dusk.y&&scatter.z>dusk.z)
  assert.equal(scatter.w,.25)
  scene.userData.shelter=1
  plume.seek({...pose,weather:1},.95)
  assert.equal(scatter.w,0)
  scene.userData.shelter=0
  for(const weather of [2,3]){
    plume.seek({...pose,weather},.95)
    assert.equal(scatter.w,0)
  }
  plume.resume()
  assert.deepEqual(scatter,dusk)
})

test('airborne crystals and spray share both headlamps without extra particle pools',()=>{
  const scene=new Group(),group=new Group(),world={height:()=>0}
  scene.add(group)
  const beam=scene.userData.beam=createBeam()
  spray(group,world)
  crystals(group)
  assert.equal(group.children.length,2)
  assert.equal(group.children[1].geometry.getAttribute('position').count,588)
  for(const mesh of group.children){
    const {uniforms}=mesh.material
    assert.equal(uniforms.lampOrigin,beam.lampOrigin)
    assert.equal(uniforms.lampAxis,beam.lampAxis)
    assert.equal(uniforms.rivalOrigin,beam.rivalOrigin)
    assert.equal(uniforms.rivalAxis,beam.rivalAxis)
  }
})

const fields=['origin','flow','params','slopes']
function capture(mesh){
  const {geometry:geo,material:{uniforms:u}}=mesh
  return {
    visible:mesh.visible,count:geo.instanceCount,time:u.now.value,night:u.lights.value,
    lighting:['skier','sun','light','shade','scatter','drift'].map(name=>u[name].value.toArray()),
    data:fields.map(name=>geo.getAttribute(name).array.slice())
  }
}

test('replaying a shot and rendering the rival leave the next live spray unchanged',()=>{
  const a=setup(),b=setup(),opponent=setup(undefined,true)
  const step=(actor,i)=>{
    const {pose,plume}=actor
    pose.s=pose.speed*i/60
    pose.carve=.73
    plume.update(pose,1/60,i/60)
  }
  for(let i=1;i<=90;i++){
    step(a,i)
    if(i===61){
      for(let j=0;j<32;j++)b.plume.seek(b.pose,.62+j/6000)
      b.plume.resume()
    }
    step(opponent,i)
    step(b,i)
  }
  assert.deepEqual(capture(a.mesh),capture(b.mesh))
  assert.notDeepEqual(a.geo.attributes.flow.array,opponent.geo.attributes.flow.array)
  b.plume.reset()
  for(let i=1;i<=90;i++)step(b,i)
  assert.deepEqual(capture(a.mesh),capture(b.mesh))
})

test('the last eight seconds survive multiple wraps and resuming preserves the live emitter',()=>{
  const {plume,pose,mesh,geo,scene,sun}=setup()
  const dt=1/30,wind=new Vector3(),origin=geo.getAttribute('origin')
  const frames=[]
  let births=0
  Object.assign(pose,{speed:43,carve:.96,slip:.39,load:1.5,sink:.19})
  for(let i=1;i<=720;i++){
    const t=1234+i*dt
    pose.s=43*i*dt
    pose.weather=i===720?3:1
    scene.userData.shelter=i/800
    sun.position.set(3,i*.01,1)
    wind.set(-1,0,i*.001)
    for(const name of fields)geo.getAttribute(name).clearUpdateRanges()
    plume.update(pose,dt,t,0,wind)
    for(const range of origin.updateRanges)births+=range.count/origin.itemSize
    if(i===480||i===579)frames.push({t,p:{...pose},wind:wind.clone(),sun:sun.position.clone(),
      shelter:scene.userData.shelter,frame:capture(mesh)})
  }
  assert.ok(births>65536)
  assert.equal(geo.instanceCount,2048)
  const live=capture(mesh)
  for(const f of [frames[0],frames[1],frames[0]]){
    sun.position.copy(f.sun)
    scene.userData.shelter=f.shelter
    plume.seek(f.p,f.t,f.wind)
    assert.deepEqual(capture(mesh),f.frame)
  }
  plume.resume()
  plume.resume()
  assert.deepEqual(capture(mesh),live)
  // The next births must overwrite the original head, even if no draw
  // occurred between restoring the live frame and advancing the simulation.
  const head=births%2048
  plume.update({...pose,s:pose.s+43*dt},dt,live.time+dt)
  assert.ok(origin.getW(head)>=live.time)
  const prior=(head+2047)%2048
  assert.equal(origin.getW(prior),live.data[0][prior*4+3])
  assert.ok(origin.updateRanges.some(r=>r.start===0&&r.count===origin.array.length))
})

test('between frames a future bow or tail particle cannot replace an older slot early',()=>{
  const {plume,pose,mesh}=setup()
  Object.assign(pose,{speed:43,carve:1,slip:.42,load:1.5,sink:.19})
  const draw=i=>plume.update({...pose,s:43*i/20},.05,i/20)
  for(let i=1;i<=24;i++)draw(i)
  const before=capture(mesh)
  draw(25)
  const after=capture(mesh)
  const t=1.225
  plume.seek(pose,t)
  const middle=capture(mesh)
  const origin=mesh.geometry.getAttribute('origin'),version=origin.version
  plume.seek(pose,t)
  assert.equal(origin.version,version)
  let added=0,deferred=0
  for(let i=0;i<middle.count;i++){
    const birth=after.data[0][i*4+3]
    if(birth<=before.time)continue
    if(birth<=t)added++
    else deferred++
    const expected=birth<=t?after:before
    fields.forEach((name,k)=>{
      const size=mesh.geometry.getAttribute(name).itemSize
      const a=i*size,b=a+size
      assert.deepEqual(middle.data[k].subarray(a,b),expected.data[k].subarray(a,b))
    })
  }
  assert.ok(added>0&&deferred>0)
  plume.seek(pose,after.time)
  assert.deepEqual(capture(mesh).data,after.data)
})

test('seeking through a flight respects expiry and reset discards an open replay',()=>{
  const {plume,pose,mesh,geo}=setup()
  const air={...pose,load:0,air:.2}
  const breeze=new Vector3(.9,0,.13)
  plume.update(pose,.05,7,0,breeze)
  plume.update(air,.05,9)
  plume.seek(pose,6)
  assert.equal(mesh.visible,false)
  assert.equal(geo.instanceCount,0)
  plume.seek(pose,7)
  assert.equal(mesh.visible,true)
  plume.seek(air,8.2)
  assert.equal(mesh.visible,false)
  plume.seek(pose,7,new Vector3(3,0,.7))
  plume.reset()
  plume.resume()
  plume.seek(pose,7)
  assert.equal(mesh.visible,false)
  assert.equal(geo.instanceCount,0)
  plume.resume()
  plume.update(pose,.05,20)
  assert.ok(mesh.visible&&geo.instanceCount>0)
  assert.deepEqual(mesh.material.uniforms.drift.value,breeze)
  assert.ok(geo.getAttribute('origin').getW(0)>19.9)
})
