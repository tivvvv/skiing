import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Group,MeshLambertMaterial,Raycaster,Triangle,Vector3} from 'three'
import {buildGantry} from '../src/gantry.js'
import {course} from '../src/world.js'

const group=new Group()
const material=new MeshLambertMaterial({vertexColors:true})
const frame=buildGantry(group,material)
const {geometry}=frame
const {position,normal,color}=geometry.attributes
const ray=(x,y,z,dx,dy,dz)=>new Raycaster(new Vector3(x,y,z),new Vector3(dx,dy,dz)).intersectObject(frame)[0]

test('finish frame uses one solid batch, outward normals and a clear span',()=>{
  assert.deepEqual(group.children,[frame])
  assert.equal(frame.material,material)
  assert.ok(frame.castShadow&&frame.receiveShadow)
  assert.equal(geometry.groups.length,0)
  assert.ok(geometry.index.count<=3000*3)
  assert.equal(normal.count,position.count)
  assert.equal(color.count,position.count)
  const span=new Box3(new Vector3(-14,-2,-5),new Vector3(14,7.8,5))
  const clock=new Box3(new Vector3(-4.45,8.551,.2),new Vector3(4.45,10.55,.65))
  const face=new Triangle(),n=new Vector3(),v=new Vector3()
  for(let i=0;i<geometry.index.count;i+=3){
    const ids=geometry.index.array.subarray(i,i+3)
    face.setFromAttributeAndIndices(position,...ids)
    assert.ok(face.getArea()>1e-5)
    assert.ok(!span.intersectsTriangle(face))
    assert.ok(!clock.intersectsTriangle(face))
    face.getNormal(n)
    for(const id of ids){
      v.fromBufferAttribute(normal,id)
      assert.ok(Math.abs(v.length()-1)<1e-5&&v.dot(n)>0)
      assert.ok(Number.isFinite(v.fromBufferAttribute(color,id).length()))
    }
  }
})

test('eleven straps hold both faces of the banner on the front rail',()=>{
  for(let i=-5;i<=5;i++){
    for(const side of [-1,1]){
      const clip=ray(i*2.5,7.86,.09+side,0,0,-side)
      assert.ok(clip.distance>.95&&clip.distance<1)
      const loop=ray(i*2.5,8.075,.09+.18*side,0,0,-side)
      assert.ok(loop.distance<.108)
    }
  }
})

test('both timing brackets and the paired light feet have level mounting surfaces',()=>{
  for(const side of [-1,1]){
    const bracket=ray(side*3.18,12,.23,0,-1,0)
    assert.ok(Math.abs(bracket.point.y-8.55)<.001&&bracket.face.normal.y>.999)
    for(const offset of [-.24,.24]){
      const foot=ray(side*10+offset,12,0,0,-1,0)
      assert.ok(Math.abs(foot.point.y-8.75)<.001&&foot.face.normal.y>.999)
    }
  }
})

test('orange pads and downhill stays are seated below the snow on both courses',()=>{
  for(const id of [0,1]){
    const w=course(id),s=w.length,c=w.center(s)
    const lo=w.height(c-15,s),hi=w.height(c+15,s)
    const bed=(x,z)=>w.height(c+x,s-z)-(lo+(hi-lo)*(x+15)/30)
    // Every point of each open bottom rim must stay below the tilted bed.
    for(let i=0;i<position.count;i++){
      const y=position.getY(i)
      if(y<0)assert.ok(y<bed(position.getX(i),position.getZ(i))-.05)
    }
    for(const side of [-1,1]){
      const pad=ray(side*15.36,.8,4,0,0,-1)
      assert.ok(color.getX(pad.face.a)>color.getY(pad.face.a)*3)
      for(const [x,z] of [[side*15.36,-.24],[side*15.96,-3.06]]){
        const front=ray(x,bed(x,z)-.05,z+.9,0,0,-1)
        assert.ok(front&&front.distance<.9)
      }
    }
  }
})
