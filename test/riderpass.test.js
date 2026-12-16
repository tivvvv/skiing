import test from 'node:test'
import assert from 'node:assert/strict'
import {Line3,Vector3} from 'three'
import {createRider} from '../src/rider.js'
import {poleLength} from '../src/poles.js'

const racer=rival=>createRider(null,null,()=>0,{rival})
const pose={time:0,speed:28,tuck:1,load:1,air:0,flight:0}
function point(root,name,y=0){
  return root.getObjectByName(name).localToWorld(new Vector3(0,y,0))
}
function snapshot(root,legs=false){
  const data={}
  root.updateMatrixWorld()
  root.traverseVisible(node=>{
    if(!legs||/^(ski-|snowboard|pelvis|thigh-|shin-)/.test(node.name)){
      data[node.name]=node.matrixWorld.toArray()
    }
  })
  return data
}

test('converging racers make room at the elbows and tips with both feet on their original edges',()=>{
  const riders=[racer(false),racer(true)]
  function spacing(guard){
    const arms=riders.map(({root,update},i)=>{
      const side=i?-1:1,name=i?'left':'right'
      root.position.x=i*1.35
      update({...pose,carve:side*.4,turn:side*.2,steer:side*.18,passGuard:guard*side},0,1)
      const elbow=point(root,'sleeve-'+name)
      const pole=point(root,'pole-'+name,-poleLength)
      return {elbow,pole,legs:snapshot(root,true)}
    })
    return {gap:arms[1].elbow.x-arms[0].elbow.x,tips:arms[1].pole.x-arms[0].pole.x,
      legs:arms.map(a=>a.legs)}
  }
  const start=spacing(0),close=spacing(1)
  assert.ok(close.gap>.25&&close.gap>start.gap+.25)
  assert.ok(close.tips>.22&&close.tips>start.tips+.28)
  assert.deepEqual(close.legs,start.legs)
})

test('a boarder draws in the exposed elbow on either side without steering the board',()=>{
  const {root,update}=racer(false)
  for(const side of [-1,1]){
    const name=side>0?'right':'left'
    const p={...pose,board:true,carve:.4*side,turn:.2*side,steer:.18*side}
    update(p,0,1)
    const legs=snapshot(root,true)
    const before=['sleeve','glove'].map(k=>point(root,k+'-'+name))
    update({...p,passGuard:side},0,1)
    const after=['sleeve','glove'].map(k=>point(root,k+'-'+name))
    for(let i=0;i<2;i++)assert.ok(side*(before[i].x-after[i].x)>.06)
    assert.deepEqual(snapshot(root,true),legs)
  }
})

test('a pass leaves the pole stroke, impact, flag and grab poses available',()=>{
  const {root,update}=racer(false)
  for(const board of [false,true])for(const state of [
    {pole:.58},{speed:4},{hit:.8,collision:{at:0,side:1,speed:28,strength:.8}},
    {flagTouch:{time:.893,side:1,speed:28,strength:.92,cloth:.1}},
    {preload:1},{flight:.4,air:1.7,flip:2,fold:1,grab:1,tweak:.7}
  ]){
    const p={...pose,board,...state}
    update(p,0,1)
    const expected=snapshot(root)
    update({...p,passGuard:1},0,1)
    assert.deepEqual(snapshot(root),expected)
  }
})

test('a passing grip follows the rigid pole, leaves a true snow contact and rewinds exactly',()=>{
  const {root,update,record,seek}=racer(true)
  const p={...pose,glance:.7,shoulderCheck:.6}
  let peak,last
  for(let i=0;i<=60;i++){
    p.time=i/60
    p.passGuard=Math.sin(Math.PI*p.time)**2
    const marks=update(p,1/60,p.time)
    record(p.time)
    const elbow=point(root,'sleeve-right')
    if(last)assert.ok(elbow.distanceTo(last)<.025)
    last=elbow
    if(i===30)peak=snapshot(root)
    if(!i)continue
    assert.equal(marks.length,2)
    for(const {side,x,y,s} of marks){
      const name=side<0?'left':'right'
      const grip=point(root,'glove-'+name)
      const tip=point(root,'pole-'+name,-poleLength)
      assert.ok(grip.distanceTo(point(root,'pole-'+name))<1e-8)
      assert.ok(Math.abs(tip.distanceTo(grip)-poleLength)<1e-8)
      const shaft=new Line3(grip,tip)
      const mark=new Vector3(x,y,-s)
      assert.ok(shaft.closestPointToPoint(mark,true,new Vector3()).distanceTo(mark)<.002)
      assert.ok(tip.y<0&&tip.y>-.055)
    }
  }
  const end=snapshot(root)
  assert.ok(seek(p,.5))
  assert.deepEqual(snapshot(root),peak)
  assert.ok(seek(p,1))
  assert.deepEqual(snapshot(root),end)
})
