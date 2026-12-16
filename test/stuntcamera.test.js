import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {cameraRig} from '../src/camera.js'
import {motionClock} from '../src/motion.js'
import {createRider,placeRider} from '../src/rider.js'
import {BACKFLIP,FRONTFLIP,GRAB,LEFT_SPIN} from '../src/stunts.js'
import {createRun} from '../src/world.js'

const slope={height:(x,s)=>-.24*s,width:()=>90,center:()=>0,gates:[],length:500}

function jump({board=false,tricks=GRAB|BACKFLIP|LEFT_SPIN,hz=60,request=1,tall=false,view=()=>2},check){
  const run=createRun(slope),rider=createRider(),{root}=rider
  Object.assign(run.p,{idle:false,board,speed:25,tuck:1})
  let tick=-120
  const motion=motionClock({p:run.p,step:dt=>{
    tick++
    run.step(dt,{jump:tick===1,tricks:tick===request?tricks:0,tuck:true})
  }})
  const camera=new PerspectiveCamera(48,1.6,.16,35000),rig=cameraRig(camera,slope,root)
  rig.reset(run.p)
  const dt=1/hz,point=(name,...args)=>root.getObjectByName(name).localToWorld(new Vector3(...args))
  for(let i=-hz;i<=2*hz;i++){
    const t=i/hz,p=motion.advance(i===-hz?0:dt,{})
    placeRider(root,slope.height,p)
    rider.update(p,dt,t)
    const frame=dt=>{
      rig.update(p,view(t),1,t,dt,tall?390:1440,tall?844:900)
      camera.updateMatrixWorld()
    }
    frame(dt)
    if(i>=0)check({t,p,root,camera,rig,point,frame})
  }
}

test('a normal jump keeps the visor while a trick briefly reveals the actual airborne pose',()=>{
  jump({tricks:0},({rig})=>assert.ok(rig.firstPerson))
  for(const board of [false,true])for(const tall of [false,true]){
    let previous,hidden=false,revealed=false,restored=false
    const tricks=GRAB|LEFT_SPIN|(board?FRONTFLIP:BACKFLIP)
    jump({board,tall,tricks},({t,p,root,camera,rig,point,frame})=>{
      const head=root.getObjectByName('helmet')
      assert.equal(head.material.colorWrite,!rig.firstPerson)
      if(previous)assert.ok(camera.quaternion.angleTo(previous)<.025)
      previous=camera.quaternion.clone()
      assert.ok(Math.abs(camera.rotation.z)<.01)
      if(!t)hidden=rig.firstPerson
      if(!rig.firstPerson)assert.ok(point('helmet',0,.11,0).distanceTo(camera.position)>.5)
      if(p.flight>.3&&p.grab>.999){
        assert.ok(!rig.firstPerson)
        const deck=board?'snowboard':'ski-right'
        const grip=point('glove-right')
        assert.ok(grip.distanceTo(point(deck,...(board?[.134,.02,0]:[.054,.02,-.336])))<.1)
        for(const q of [point('helmet'),grip,point(deck,0,.09,-.84),point(deck,0,.06,.74)]){
          q.project(camera)
          assert.ok(Math.abs(q.x)<.9&&Math.abs(q.y)<.8)
        }
        revealed=true
        const matrix=camera.matrixWorld.clone()
        frame(0)
        assert.ok(matrix.equals(camera.matrixWorld))
      }
      if(t>1.8)restored=rig.firstPerson
    })
    assert.ok(hidden&&revealed&&restored)
  }
})

test('a late trick enters and leaves the chase arm on the same simulation time at different frame rates',()=>{
  for(const mode of [0,1,2]){
    const reference=new Map()
    for(const hz of [120,20,30,60]){
      jump({hz,request:32,view:()=>mode},({p,camera,t})=>{
        const key=Math.round(120*t)
        const offset=camera.position.clone().sub(new Vector3(p.x,p.y,-p.s))
        if(hz===120)reference.set(key,{offset,rotation:camera.quaternion.clone(),fov:camera.fov})
        else{
          const frame=reference.get(key)
          assert.ok(offset.distanceTo(frame.offset)<.065)
          assert.ok(camera.quaternion.angleTo(frame.rotation)<.013)
          assert.ok(Math.abs(camera.fov-frame.fov)<.06)
        }
      })
    }
  }
})

test('switching to wide view mid-flip overrides automatic return to the visor',()=>{
  jump({view:t=>t<.45?2:1},({t,rig,camera,p})=>{
    if(t<.45)return
    assert.ok(!rig.firstPerson)
    assert.ok(camera.position.z+p.s>11)
  })
})
