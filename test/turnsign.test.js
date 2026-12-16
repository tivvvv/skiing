import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,MeshLambertMaterial,Raycaster,Triangle,Vector3} from 'three'
import {course} from '../src/world.js'
import {lodgeSites} from '../src/lodges.js'
import {turnLine} from '../src/turnline.js'
import {buildTurnSign,signSite} from '../src/turnsign.js'

test('a single hinged turn sign has a reflective uphill face and two correctly aimed chevrons',()=>{
  for(const side of [-1,1]){
    const group=new Group(),solid=new MeshLambertMaterial({vertexColors:true})
    const mesh=buildTurnSign(group,solid,side)
    assert.equal(group.children.length,1)
    assert.equal(mesh.material,solid)
    assert.ok(mesh.castShadow&&mesh.receiveShadow)
    const g=mesh.geometry,{position,color,normal}=g.attributes
    assert.equal(g.groups.length,0)
    assert.ok(g.index.count<400*3)
    const t=new Triangle(),v=new Vector3(),n=new Vector3()
    for(let i=0;i<g.index.count;i+=3){
      const ids=g.index.array.subarray(i,i+3)
      t.setFromAttributeAndIndices(position,...ids)
      assert.ok(t.getArea()>1e-6)
      t.getNormal(n)
      for(const id of ids)assert.ok(v.fromBufferAttribute(normal,id).dot(n)>.999)
    }
    const ray=new Raycaster(new Vector3(),new Vector3(0,0,-1))
    function bright(x,y){
      ray.ray.origin.set(side*x,1.88+y,2)
      const hit=ray.intersectObject(mesh)[0]
      const k=hit.face.a
      return color.getY(k)>.91&&color.getX(k)>.45&&color.getZ(k)<.12
    }
    // The two tips lie further into the turn than the upper and lower tails.
    for(const dx of [-.6,.6]){
      for(const y of [-.57,.57]){
        assert.ok(bright(dx+.29,y))
        assert.ok(!bright(dx-.25,y))
      }
      assert.ok(!bright(dx+.29,.01))
      assert.ok(bright(dx-.25,.01))
    }
  }
})

test('icefall approaches leave each sign clear of the flags, stakes and chalet roofs',()=>{
  const w=course(1),sites=lodgeSites(w)
  for(const [at,dir] of [[630,1],[1180,1],[1620,1],[1730,-1],[2610,-1]]){
    const gate=w.gates.find(g=>g.s===at)
    const line=turnLine(w,gate)
    assert.equal(line.side,dir)
    const site=signSite(w,gate,line)
    assert.deepEqual(signSite(w,gate,line),site)
    const {x,s,width}=site
    if(line.entryOnly)assert.ok(Math.abs(at-line.lead-s)<=4&&at-s>=10)
    else if(line.crest)assert.ok(s>at-line.lead&&s<line.crest-4)
    else assert.ok(at-s>=20&&at-s<=35)
    assert.ok((w.center(s)-x)*dir>w.width(s)*.7)
    assert.ok(Math.abs(w.center(s)-x)+width/2<w.width(s))
    for(let d=36;d<w.length;d+=22)assert.ok(Math.abs(s-d)>4)
    for(let d=260;d<w.length;d+=420)assert.ok(Math.abs(s-d)>6)
    for(const b of sites)assert.ok(Math.abs(x-b.x)>5.34+width/2||Math.abs(s-b.s)>8)
    const approach=w.center(s-44),ratio=44/(at-s+44)
    assert.ok(Math.abs(x-approach-(gate.x-approach)*ratio)>width/2+(gate.r+2)*ratio)
  }
  const tight={...w,width:()=>5}
  assert.equal(signSite(tight,w.gates[14],{side:1}),null)
})
