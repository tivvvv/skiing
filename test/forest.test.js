import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {course} from '../src/world.js'
import {branchSnow,forestGeometry,forestLayout} from '../src/forest.js'
import {canopyCover,morning,evening,moon} from '../src/canopy.js'

test('powder on overlapping sprays has a bright ridge, cool lip and transparent margins',()=>{
  const pockets=[{u:194,v:210,r:26,a:0},{u:222,v:210,r:25,a:.41},
    {u:3,v:6,r:18,a:1},{u:509,v:505,r:22,a:2}]
  const pixels=branchSnow(pockets,2)
  const at=(x,y,channel)=>pixels[(y*512+x)*4+channel]
  for(let x=194;x<=222;x++)assert.equal(at(x,210,3),255)
  assert.ok(at(194,210,0)>at(194,230,0)+30)
  assert.ok(at(194,230,2)>at(194,230,0)+15)
  for(let i=0;i<512;i++){
    for(const p of [0,6,505,511]){
      assert.equal(at(i,p,3),0)
      assert.equal(at(p,i,3),0)
    }
  }
  const repeat=branchSnow(pockets,2)
  assert.ok(pixels.every((v,i)=>v===repeat[i]))
})

test('carving the distant ridges leaves every reachable trunk on the original bed',()=>{
  for(const i of [0,2]){
    const world=course(i)
    const original=forestLayout({...world,height:world.pisteBed}).obstacles
    const {obstacles}=forestLayout(world)
    const reachable=t=>Math.abs(t.x-world.center(t.s))<=world.width(t.s)+23
    assert.deepEqual(obstacles.filter(reachable),original.filter(reachable))
    assert.ok(obstacles.length<original.length)
    for(const {x,s,y} of obstacles){
      const sample={}
      assert.equal(y,world.height(x,s,sample))
      assert.ok(!sample.ice)
    }
  }
})

test('branch cards stay inside their atlas tile and clear the skiable trail',()=>{
  const models=forestGeometry(),p=new Vector3()
  for(const g of models){
    const {position,normal,uv}=g.attributes
    assert.ok(position.array.every(Number.isFinite))
    assert.ok(normal.array.every(Number.isFinite))
    assert.ok(uv.array.every(v=>v>0&&v<1))
    assert.ok(g.index.array.every(i=>i<position.count))
    const tile=i=>Math.floor(2*uv.getX(i))+2*Math.floor(2*uv.getY(i))
    for(let i=0;i<g.index.count;i+=3){
      const [a,b,c]=g.index.array.subarray(i,i+3)
      assert.equal(tile(a),tile(b))
      assert.equal(tile(a),tile(c))
    }
  }
  for(const i of [0,1,2]){
    const world=course(i),{trees}=forestLayout(world)
    const margin=(x,s)=>Math.abs(x-world.center(s))-world.width(s)
    for(const tree of trees){
      assert.ok(Number.isInteger(tree.azimuth)&&tree.azimuth>=0&&tree.azimuth<4)
      if(margin(tree.x,tree.s)>7)continue
      const {position}=models[tree.variant].attributes
      for(let j=0;j<position.count;j++){
        p.fromBufferAttribute(position,j).applyMatrix4(tree.matrix)
        if(p.y<tree.matrix.elements[13]+4)assert.ok(margin(p.x,-p.z)>0)
      }
    }
  }
})

test('trunk contact is tighter than the crown and shadows follow all three lights',()=>{
  const tree={x:.5,s:75.5,y:0,height:14,r:.26,crown:2.4}
  const {width,data}=canopyCover({height:()=>0,length:160},[tree])
  const at=(x,s,c)=>data[((96+Math.floor(s))*width+width/2+Math.floor(x))*4+c]
  assert.ok(at(.5,75.5,0)>at(2.5,75.5,0))
  assert.ok(at(2.5,75.5,0)>at(6.5,75.5,0))
  for(const [i,[x,y,z]] of [morning,evening,moon].entries()){
    const dx=-.5*tree.height*x/y,ds=.5*tree.height*z/y
    assert.ok(at(tree.x+dx,tree.s+ds,i+1)>0)
    assert.equal(at(tree.x-dx,tree.s-ds,i+1),0)
  }
})
