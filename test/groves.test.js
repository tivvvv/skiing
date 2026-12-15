import test from 'node:test'
import assert from 'node:assert/strict'
import {course} from '../src/world.js'
import {valleyCover} from '../src/valleyshade.js'
import {groveLayout,groveInstances} from '../src/groves.js'

test('fir crowns stay clear of the recovery margin and follow the mountain',()=>{
  for(let i=0;i<3;i++)assert.deepEqual(groveLayout(course(i)),[])
  const world=course(3),trees=groveLayout(world)
  assert.deepEqual(groveLayout(world),trees)
  assert.ok(trees.length>500&&trees.length<1500)
  for(const {x,s,y,height,radius,dx,ds} of trees){
    assert.equal(y,world.height(x,s))
    assert.ok(height>2&&height<21)
    assert.ok(Math.hypot(dx,ds)<=.85)
    const r=1.24*radius
    for(const station of [s-r,s,s+r]){
      const inset=Math.abs(x-world.center(station))-world.width(station)-r
      assert.ok(inset>30)
    }
  }
})

test('isolated pockets on both flanks give way to taller firs lower down',()=>{
  const world=course(3),trees=groveLayout(world)
  const average=a=>a.reduce((sum,t)=>sum+t.height,0)/a.length
  for(const side of [-1,1]){
    const bank=trees.filter(t=>side*(t.x-world.center(t.s))>0)
    const upper=bank.filter(t=>t.s<950),lower=bank.filter(t=>t.s>1850)
    assert.ok(upper.length>30&&lower.length>upper.length)
    assert.ok(average(lower)>1.25*average(upper))
    const stations=bank.map(t=>t.s).sort((a,b)=>a-b)
    assert.ok(stations.some((s,i)=>s-stations[i-1]>80))
  }
})

test('the valley keeps its original mountain light on repeat visits',()=>{
  const world=course(3),field=valleyCover(world),original=field.data.slice()
  const trees=groveLayout(world)
  const expected=trees.flatMap(t=>[0,1,3].map(w=>field.shadowAt(t.x,t.s,w)))
  const geometry=groveInstances(world)
  assert.equal(geometry.root.length,4*trees.length)
  assert.equal(geometry.crown.length,2*trees.length)
  assert.deepEqual(geometry.shade,new Float32Array(expected))
  const changes=[0,0,0,0]
  for(let i=0;i<original.length;i++){
    if(original[i]===field.data[i])continue
    assert.ok(field.data[i]>original[i])
    changes[i%4]++
  }
  assert.ok(changes.every(n=>n>100))
  const once=field.data.slice()
  assert.equal(groveInstances(course(3)),geometry)
  assert.deepEqual(field.data,once)
})
