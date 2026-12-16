import test from 'node:test'
import assert from 'node:assert/strict'
import {Line3,PerspectiveCamera,Vector3} from 'three'
import {course,createRun} from '../src/world.js'
import {snowHeight,slopeGeometry} from '../src/slopegeometry.js'
import {createRider,placeRider} from '../src/rider.js'
import {cameraRig} from '../src/camera.js'

const tip=pole=>pole.localToWorld(new Vector3(0,-1.149,0))

function fixture(index=0){
  const world=course(index),strip=slopeGeometry(world)(0,true)
  let tile
  do tile=strip.next();while(!tile.done)
  const snowAt=(x,s,p)=>snowHeight(tile.value,x,s,p)
  const rider=createRider(null,null,snowAt)
  const root=rider.root,p=createRun(world).p
  Object.assign(p,{idle:false,s:8,speed:12})
  const poles=['left','right'].map(side=>root.getObjectByName('pole-'+side))
  function frame(values={},dt=1/60){
    Object.assign(p,values)
    p.time+=dt
    p.y=world.height(p.x,p.s)+p.air
    placeRider(root,world.height,p)
    return rider.update(p,dt,p.time)
  }
  return {world,root,rider,p,poles,frame,snowAt}
}

test('both rigid poles skim the rendered snow on a traverse and through a tuck, including deep depressions',()=>{
  for(const route of [0,1])for(const deep of [false,true]){
    const {p,poles,frame,snowAt}=fixture(route)
    for(let i=0;i<220;i++){
      const sink=deep?.34+.25*Math.sin(i*.083):0
      const contacts=frame({s:8+i*.2,speed:23,tuck:i>=100?1:0,boardYaw:Math.sin(i*.07),sink,powder:deep?1:0})
      assert.equal(contacts.length,2)
      for(const c of contacts){
        const pole=poles[c.side<0?0:1],end=tip(pole),origin=pole.getWorldPosition(new Vector3())
        assert.ok(Math.abs(end.distanceTo(origin)-1.149)<1e-7)
        const depth=snowAt(end.x,-end.z,p)-end.y
        assert.ok(depth>.014&&depth<.055)
        assert.ok(c.strength>0&&c.strength<.2&&!c.hit)
        assert.equal(c.y,snowAt(c.x,c.s,p))
        const at=new Vector3(c.x,c.y,-c.s)
        const nearest=new Line3(origin,end).closestPointToPoint(at,true,new Vector3())
        assert.ok(nearest.distanceTo(at)<.002)
      }
    }
  }
})

test('one planted pair per stroke at different frame rates, then a smooth recovery with no stale marks',()=>{
  const {p,frame,poles,snowAt}=fixture()
  for(const hz of [20,30,60,120]){
    frame({time:0,s:5,speed:3,pole:0},0)
    const hits=[]
    let last,peak=0,drift=0,planted
    for(let i=1;i<=hz*.8;i++){
      const contacts=frame({pole:i/(hz*.8),s:5+2.85*i/hz},1/hz)
      const end=tip(poles[0]),gap=end.y-snowAt(end.x,-end.z,p)
      peak=Math.max(peak,gap)
      if(gap>.001)assert.equal(contacts,null)
      if(last!==undefined)assert.ok(Math.abs(gap-last)*hz<2.1)
      last=gap
      if(contacts?.some(c=>c.hit)){
        assert.equal(contacts.filter(c=>c.hit).length,2)
        hits.push({contacts,copy:structuredClone(contacts),phase:p.pole})
        planted=end
      }
      if(planted&&p.pole<.5)drift=Math.max(drift,Math.hypot(end.x-planted.x,end.z-planted.z))
    }
    assert.ok(peak>.065&&peak<.14)
    assert.equal(hits.length,1)
    assert.ok(hits[0].phase>.31&&hits[0].phase<.51)
    assert.ok(drift<.04)
    assert.deepEqual(hits[0].contacts,hits[0].copy)
  }
})

test('an edge change plants the inside tip once, and flight, recovery and snowboard poses leave no pole contacts',()=>{
  const {frame}=fixture()
  frame()
  for(const turn of [1,-1]){
    const hits=[]
    for(let i=1;i<=60;i++){
      const steer=turn*(1-Math.exp(-7.3*i/60))
      const contacts=frame({s:8+i*.22,steer,carve:steer*(1-Math.exp(-5*i/60)),tuck:1})
      for(const c of contacts||[])if(c.hit)hits.push(c.side)
    }
    assert.deepEqual(hits,[turn])
  }
  for(const state of [{flight:.01,load:0},{air:.65},{air:0,load:1,flight:0,recoveries:1},
    {idle:true},{idle:false,board:true},{board:true}]){
    assert.equal(frame(state),null)
  }
})

test('the helmet lens and replay preserve both world-space tip positions',()=>{
  const {world,root,rider,p,poles,frame}=fixture()
  const camera=new PerspectiveCamera(48,1,.16,35000),rig=cameraRig(camera,world,root)
  frame()
  rig.reset(p)
  for(let i=0;i<65;i++){
    frame({tuck:1,s:8+i*.3})
    rider.record(p.time)
    const before=poles.map(tip)
    rig.update(p,2,1,p.time,1/60,1440,860)
    poles.forEach((pole,k)=>assert.ok(tip(pole).distanceTo(before[k])<1e-8))
    assert.ok(rider.seek(p,p.time))
    poles.forEach((pole,k)=>assert.ok(tip(pole).distanceTo(before[k])<1e-8))
  }
})

test('the flight flag can lead the visible lift without snapping the tips off a rounded lip',()=>{
  const h=(x,s)=>-.47*s+.11*(Math.cos(3*x)-1)
  const {root,update}=createRider(null,null,h)
  const poles=['left','right'].map(side=>root.getObjectByName('pole-'+side))
  const p={x:0,s:0,time:0,speed:24,tuck:1,boardYaw:0,sink:0,load:1,jump:0,flight:0}
  function sample(air){
    p.air=p.y=air
    p.time+=1/120
    placeRider(root,h,p)
    const marks=update(p,1/120,p.time)
    if(p.flight)assert.equal(marks,null)
    return poles.map(pole=>{
      const end=tip(pole)
      assert.ok(Math.abs(end.distanceTo(pole.getWorldPosition(new Vector3()))-1.149)<1e-8)
      return end.y-h(end.x,-end.z)
    })
  }
  for(let i=0;i<60;i++)sample(0)
  const before=sample(0)
  p.flight=1/120
  sample(0).forEach((height,i)=>assert.ok(Math.abs(height-before[i])<.002))
  p.load=0
  for(const air of [.004,.02,.09,.18,.29,.43]){
    p.flight+=1/120
    sample(air).forEach(height=>assert.ok(height>air-.04))
  }
})
