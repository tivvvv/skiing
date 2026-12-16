import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,Scene,Vector3,Vector4} from 'three'
import {course,createRun} from '../src/world.js'
import {createReplay} from '../src/replay.js'
import {netAnchors,netObstacle} from '../src/netline.js'
import {safetyNet} from '../src/net.js'

function rig(){
  const scene=new Scene(),world=course(1),anchors=netAnchors(world)
  const focus={value:new Vector4()}
  safetyNet(scene,course(0),focus)
  assert.equal(scene.children.length,0)
  const draw=safetyNet(scene,world,focus)
  const [poles,net]=scene.children
  const {position,normal,restS,uv}=net.geometry.attributes
  const snapshot=()=>[position.array.slice(),normal.array.slice(),poles.instanceMatrix.array.slice()]
  return {world,anchors,draw,net,poles,position,restS,uv,snapshot}
}

const rider=(time,netTouch=null)=>Object.freeze({s:1208,time,netTouch})
const hit=(s,at=4,normal=1,strength=1)=>Object.freeze({s,at,normal,strength,speed:32})

test('only the advanced piste adds a batched net and the fabric owns its shadow material',()=>{
  const {poles,net,anchors,draw}=rig()
  assert.ok(poles.isInstancedMesh)
  assert.equal(poles.count,anchors.length)
  assert.ok(poles.castShadow&&net.castShadow&&net.receiveShadow)
  assert.ok(net.material.transparent&&net.material.forceSinglePass)
  assert.equal(net.material.depthWrite,false)
  draw({s:1400},2,1)
  assert.ok(!net.visible&&!poles.visible)
  draw({s:1400},2,1,290)
  assert.ok(net.visible&&poles.visible)
  let disposed=0
  net.customDepthMaterial.addEventListener('dispose',()=>disposed++)
  net.material.dispose()
  assert.equal(disposed,1)
})

test('two impacts keep the foot rope buried and both ends of each span tied to fixed-length poles',()=>{
  const {draw,poles,position,restS,uv,anchors,world}=rig()
  const rest=position.array.slice(),matrix=new Matrix4()
  const original=structuredClone(anchors)
  for(const time of [4,4.06,4.15,4.28,4.51,4.8,5.7]){
    draw(rider(time,hit(1205.5)),time,2,32,rider(time+7,hit(1206.5,11)))
    let ends=0
    for(let i=0;i<position.count;i++){
      const point=new Vector3().fromBufferAttribute(position,i)
      if(uv.getY(i)===0){
        assert.deepEqual(point.toArray(),Array.from(rest.subarray(3*i,3*i+3)))
        assert.ok(point.y<world.height(point.x,-point.z))
      }
      if(uv.getY(i)!==1||![0,1].includes(uv.getX(i)))continue
      const index=anchors.findIndex(a=>a.s===restS.getX(i))
      const {x,y,s,h,lean}=anchors[index]
      poles.getMatrixAt(index,matrix)
      const foot=new Vector3(x,y,-s)
      assert.ok(foot.distanceTo(new Vector3().setFromMatrixPosition(matrix))<.0001)
      assert.ok(point.distanceTo(new Vector3(0,1.58,0).applyMatrix4(matrix))<.0001)
      assert.ok(Math.abs(point.distanceTo(foot)-Math.hypot(h,lean))<.0001)
      ends++
    }
    assert.equal(ends,2*(anchors.length-1))
  }
  assert.deepEqual(anchors,original)
})

test('a strike pushes away from the skier, travels to the poles, then springs back locally',()=>{
  const {draw,position,restS}=rig()
  const s=1207.25
  draw(rider(4),9,0)
  const rest=position.array.slice()
  function displacement(age,normal=1,strength=1){
    draw(rider(4+age,hit(s,4,normal,strength)),9,0)
    let largest=0
    for(let i=0;i<position.count;i++){
      const d=position.getX(i)-rest[3*i]
      if(restS.getX(i)===s&&Math.abs(d)>Math.abs(largest))largest=d
      if(Math.abs(restS.getX(i)-s)>9)assert.equal(d,0)
    }
    return largest
  }
  assert.equal(displacement(-.1),0)
  assert.equal(displacement(0),0)
  const peak=displacement(.1)
  assert.ok(peak<-.27&&peak>-.56)
  assert.ok(displacement(.1,-1)>.27)
  assert.ok(Math.abs(displacement(.1,1,.2))<Math.abs(peak)*.36)
  assert.ok(displacement(.29)>.03)
  assert.equal(displacement(1.8),0)
})

test('wind and both racer clocks rewind exactly after culling, overlapping contact or a reset',()=>{
  const {draw,snapshot}=rig()
  const first=hit(1208.5),second=hit(1201,31,-1)
  const tick=age=>draw(rider(4+age,first),25+age,2,32,rider(31+age,second))
  tick(.112)
  const both=snapshot()
  draw({...rider(4,first),netTime:4.112},25.112,2,290,{...rider(31,second),netTime:31.112})
  assert.deepEqual(snapshot(),both)
  draw(rider(4.112,first),25.112,2)
  assert.notDeepEqual(snapshot()[0],both[0])
  draw(rider(4.112),25.112,2,32,rider(31.112,second))
  assert.notDeepEqual(snapshot()[0],both[0])
  for(const rate of [24,60,144]){
    for(let n=0;n<rate*2;n++)tick(n/rate)
    draw({s:0,time:0},12,3)
    tick(.112)
    assert.deepEqual(snapshot(),both)
  }
  draw(rider(5),25.112,2)
  const clear=snapshot()
  assert.notDeepEqual(clear[2],both[2])
  tick(.112)
  draw(rider(0),25.112,2)
  assert.deepEqual(snapshot(),clear)
  draw(rider(0),26,2)
  assert.notDeepEqual(snapshot()[0],clear[0])
  assert.deepEqual(snapshot()[2],clear[2])
})

test('a recorded collision survives recovery, with the live mesh free of residual motion',()=>{
  const {draw,snapshot,world,anchors}=rig()
  const run=createRun(world,[netObstacle(world)]),film=createReplay()
  const s=1207,x=(anchors[3].x+anchors[4].x)/2+.8
  Object.assign(run.p,{idle:false,x,s,y:world.height(x,s),speed:25,yaw:-.46,boardYaw:-.46})
  for(let i=1;i<=18;i++){
    run.step(1/120,{tuck:true})
    if(i%2===0)film.record(7+i/120,run.p,1,0)
  }
  assert.ok(run.p.netTouch)
  draw(run.p,film.end,0)
  const loaded=snapshot()
  run.recover()
  draw(run.p,film.end,0)
  const free=snapshot()
  assert.notDeepEqual(free[2],loaded[2])
  draw(film.sample(film.end),film.end,0,290)
  assert.deepEqual(snapshot(),loaded)
  draw(film.sample(film.start),film.end,0,290)
  assert.deepEqual(snapshot(),free)
})
