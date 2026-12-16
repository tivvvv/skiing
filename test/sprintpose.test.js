import test from 'node:test'
import assert from 'node:assert/strict'
import {DoubleSide,Raycaster,Vector3} from 'three'
import {createRider,installFabric,riderFabric} from '../src/rider.js'
import {poleLength} from '../src/poles.js'

const run={time:0,speed:36,tuck:1,load:1,air:0,flight:0}
const sides=['left','right']
test('worker fabric matches local sampling and both kits reuse the transferred arrays',async()=>{
  const worker=await import('../src/rider.js?worker')
  let shared
  for(const rival of [false,true]){
    const data=worker.riderFabric(rival)
    const transfer=[data.print.buffer]
    if(!rival)transfer.push(data.weave.buffer)
    else assert.equal(data.weave,null)
    const copy=structuredClone(data,{transfer})
    assert.equal(data.print.byteLength,0)
    assert.deepEqual(copy,riderFabric(rival))
    installFabric(rival,copy)
    shared??=copy.weave
    const {root}=createRider(null,null,null,{rival})
    assert.ok(root.getObjectByName('snowboard').material.map.image.data===copy.print)
    assert.ok(root.getObjectByName('jacket').material.normalMap.image.data===shared)
  }
})

function rig(){
  const rider=createRider(null,null,()=>0)
  const part=name=>rider.root.getObjectByName(name)
  const point=name=>part(name).getWorldPosition(new Vector3())
  return {...rider,part,point}
}

test('sprinting lowers an already tucked rider without sliding either boot',()=>{
  const {update,part,point,record,seek,clearHistory}=rig()
  for(const board of [false,true]){
    clearHistory()
    const p={...run,board}
    update(p,0,0)
    record(0)
    const head=point('helmet'),hip=point('pelvis')
    const feet=sides.map(s=>point('shin-'+s))
    const front=point('glove-left'),rear=point('glove-right')
    const sprint={...p,sprint:1}
    update(sprint,0,0)
    record(1)
    const low=point('helmet'),lead=point('glove-left'),trail=point('glove-right')
    assert.ok(head.y-low.y>.13&&head.y-low.y<.19)
    assert.ok(hip.y-point('pelvis').y>.05)
    assert.ok(lead.z<front.z-.1)
    for(const [i,s] of sides.entries())assert.ok(feet[i].equals(point('shin-'+s)))
    if(board){
      assert.ok(point('pelvis').z<hip.z-.07&&low.z<head.z-.15)
      assert.ok(trail.z-lead.z>rear.z-front.z+.15)
    }else{
      assert.ok(trail.x-lead.x<.24&&trail.x-lead.x>.18)
      assert.ok(Math.abs(part('jacket').rotation.x)>1)
    }
    assert.ok(seek(p,0)&&head.distanceTo(point('helmet'))<1e-6)
    assert.ok(seek(sprint,1)&&low.distanceTo(point('helmet'))<1e-6)
    assert.ok(trail.distanceTo(point('glove-right'))<1e-6)
  }
})

test('both sprint grips retain pole contact without driving the shaft through a sleeve',()=>{
  const {root,update,part}=rig()
  const clothes=sides.flatMap(s=>['sleeve','forearm','thigh','shin'].map(n=>part(n+'-'+s)))
  for(const mesh of clothes)mesh.material.side=DoubleSide
  const ray=new Raycaster(new Vector3(),new Vector3(),.1,poleLength)
  for(const carve of [-.35,0,.35])for(const passGuard of [-1,0,1]){
    const p={...run,sprint:1,carve,steer:carve,passGuard}
    update(p,0,0)
    const marks=update({...p,time:1/60},1/60,1/60)
    assert.equal(marks.length,2)
    root.updateMatrixWorld(true)
    for(const s of sides){
      const pole=part('pole-'+s)
      assert.ok(pole.position.equals(part('glove-'+s).position))
      const tip=pole.localToWorld(new Vector3(0,-poleLength,0))
      assert.ok(Math.abs(tip.y+.027)<.001)
      ray.set(pole.position,tip.sub(pole.position).normalize())
      assert.equal(ray.intersectObjects(clothes,false).length,0)
    }
  }
})

test('the racing tuck yields to a push, brake, landing and airborne grab',()=>{
  const {update,point}=rig()
  for(const board of [false,true]){
    for(const state of [{speed:3,pole:.51},{brake:1},{absorb:1},{rebound:.9},
      {flight:.3,air:1.2,load:0},{flight:.42,air:1.6,load:0,fold:1,grab:1}]){
      const p={...run,board,...state}
      const points=()=>['helmet','pelvis','glove-left','glove-right'].map(point)
      update(p,0,0)
      const before=points()
      update({...p,sprint:1},0,0)
      assert.deepEqual(points(),before)
    }
  }
})

test('a sprint pulse over a sustained tuck eases in and out at different render rates',()=>{
  const {update,point}=rig()
  for(const board of [false,true]){
    let reference
    for(const hz of [120,60,30]){
      const samples=[]
      let last
      for(let i=0;i<=hz*1.5;i++){
        const time=i/hz
        const sprint=(1-Math.exp(-8*Math.min(time,.5)))*Math.exp(-8*Math.max(0,time-.5))
        update({...run,time,board,sprint},i?1/hz:0,time)
        const head=point('helmet')
        if(last)assert.ok(last.distanceTo(head)*hz<2)
        last=head
        if(i%(hz/10)===0)samples.push(head)
      }
      assert.ok(samples[0].y-samples[5].y>.13)
      assert.ok(samples.at(-1).distanceTo(samples[0])<.02)
      if(reference)for(const [i,head] of samples.entries())assert.ok(head.distanceTo(reference[i])<.003)
      reference??=samples
    }
  }
})
