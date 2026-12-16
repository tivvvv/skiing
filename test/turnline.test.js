import test from 'node:test'
import assert from 'node:assert/strict'
import {turnLine} from '../src/turnline.js'
import {course} from '../src/world.js'

const gate=Object.freeze({s:250,x:0,r:5})
const bend=side=>({
  length:600,
  center:s=>.58*side*Math.max(0,s-gate.s),
  height:(x,s)=>-s*.16-.30*Math.max(0,s-gate.s),
  width:()=>14
})

test('the exit must leave the piste during an airborne approach to warrant a marker',()=>{
  assert.equal(turnLine(bend(0),gate),null)
  const narrow=bend(1)
  assert.equal(turnLine({...narrow,height:(x,s)=>-.16*s},gate),null)
  assert.equal(turnLine({...narrow,width:()=>50},gate),null)
  assert.equal(turnLine({...narrow,length:gate.s+50},gate),null)
  for(const side of [-1,1]){
    const world=bend(side)
    const line=turnLine(world,gate)
    assert.equal(line.side,side)
    assert.equal(line.landing,286)
    assert.ok(line.x*side>0&&Math.abs(line.x)<gate.r)
    assert.equal(line,turnLine(world,gate))
  }
})

test('the blind entry curves through a hidden opening with room to set the edge before takeoff',()=>{
  const w=course(1),g=w.gates[10],line=turnLine(w,g)
  assert.equal(g.s-line.lead,1096)
  assert.equal(line.side,1)
  assert.ok(line.crest>g.s-line.lead+25&&line.crest<g.s)
  assert.ok(Math.abs(line.x-g.x)<g.r-2)
  for(let d=0;d<=line.lead;d++){
    const x=line.x-d*line.slope+d*d*line.curve
    const inside=x-w.center(g.s-d)
    assert.ok(inside>0&&inside<w.width(g.s-d)-5)
  }
  // A clear view, broad runout or gentle traverse needs no early stencil.
  assert.equal(turnLine({...w,height:(x,s)=>-.3*s},g),null)
  assert.equal(turnLine({...w,width:()=>70},g),null)
  assert.equal(turnLine({...w,center:()=>g.x},g),null)
  const reflected={...w,center:s=>-w.center(s),height:(x,s)=>w.height(-x,s)}
  const left=turnLine(reflected,{...g,x:-g.x})
  assert.equal(left.side,-1)
  assert.equal(left.lead,line.lead)
  assert.equal(left.slope,-line.slope)
  assert.equal(left.curve,-line.curve)
})

test('marked icefall exits lead toward the next bend and remain inside the scoring interval',()=>{
  for(const index of [0,1]){
    const world=course(index),marked=[]
    for(const g of world.gates){
      const line=turnLine(world,g)
      if(!line)continue
      marked.push([g.s,line.side])
      if(line.lead)continue
      const dx=line.x-g.x
      assert.ok(dx*line.side>0&&Math.abs(dx)<=g.r*.65)
      const start=world.center(g.s-45)
      assert.ok(Math.abs(line.x-line.slope*45-start)<1e-6)
      const exit=line.landing+15,center=world.center(exit)
      const straight=g.x+(exit-g.s)*(g.x-start)/45
      const guided=line.x+(exit-g.s)*line.slope
      assert.ok(Math.abs(straight-center)>world.width(exit))
      assert.ok(Math.abs(guided-center)<Math.abs(straight-center))
    }
    assert.deepEqual(marked,index?[[630,1],[1180,1],[1620,1],[1730,-1],[2610,-1]]:[])
  }
})
