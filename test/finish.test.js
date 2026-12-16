import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'
import {course} from '../src/world.js'
import {frameFinish,finishCamera} from '../src/finish.js'

const sizes=[
  [1440,900,956,112],[1280,720,803,77],[844,390,384,28],
  [568,320,244,16],[480,310,165,10],[390,844,8,416],
  [320,568,6,216],[768,1024,139,598],[1366,1800,438,1350]
]
function pose(world,x,s=0,air=0){
  x+=world.center(world.length)
  s+=world.length
  return {x,s,y:world.height(x,s)+air,yaw:0,sink:0}
}

function frame(lens,world,p,q,[width,height,left,top]){
  frameFinish(lens,world,p,q,width,height,{left,top})
  const side=width>height
  const w=side?left:width,h=side?height:top
  function project(r,y){
    const at=new Vector3(r.x,r.y+y,-r.s).project(lens)
    assert.ok(Math.abs(at.z)<1)
    return {x:width*(1+at.x)/2,y:height*(1-at.y)/2}
  }
  function visible(r){
    for(const vertical of [0,.85,1.85]){
      const {x,y}=project(r,vertical)
      assert.ok(x>0&&x<w&&y>0&&y<h)
    }
  }
  return {w,h,project,visible}
}

test('the crossing stays in the open part of the results after rotating or resizing the screen',()=>{
  const lens=finishCamera()
  for(const i of [0,1])for(const lift of [0,3.4]){
    const world=course(i),p=pose(world,1.48,0,lift),q=pose(world,-2,-80)
    for(const size of sizes){
      const {w,h,visible,project}=frame(lens,world,p,q,size)
      visible(p)
      const chest=project(p,.77)
      assert.ok(Math.abs(chest.x-w*.5)<.001)
      assert.ok(chest.y>h*.4&&chest.y<h*.53)
    }
  }
})

test('a close result shows both helmets on either side of the timing line',()=>{
  for(const i of [0,1]){
    const world=course(i),lens=finishCamera(),p=pose(world,1)
    for(const [x,s] of [[-2.2,0],[3,.07],[1,-4],[1,4.5],[-1,-2.3],[2,2.9]]){
      const other=pose(world,x,s)
      for(const size of sizes){
        const {w,h,visible,project}=frame(lens,world,p,other,size)
        visible(p)
        visible(other)
        const a=project(p,1.1),b=project(other,1.1)
        assert.ok(Math.abs(a.x-b.x)>Math.min(w,h)*.19)
        assert.ok(Math.abs((a.x+b.x)/w-1)<.03)
      }
    }
  }
})

test('wide finishes stay on the piste side of the cabins and clear a winner in the foreground',()=>{
  const world=course(1),lens=finishCamera()
  for(const sign of [-1,1]){
    const p=pose(world,sign*world.width(world.length))
    const shot=frame(lens,world,p,pose(world,0,-70),sizes[0])
    shot.visible(p)
    assert.ok((lens.position.x-p.x)*sign<0)
    assert.ok(lens.position.y>world.height(lens.position.x,-lens.position.z))
  }
  const p=pose(world,.86),q=pose(world,4.15,3.26)
  frame(lens,world,p,q,sizes[0]).visible(p)
  assert.ok(Math.hypot(q.x-lens.position.x,q.s+lens.position.z)>4)
})
