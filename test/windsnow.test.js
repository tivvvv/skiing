import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Scene} from 'three'
import {course,createRun,driftDepth} from '../src/world.js'
import {slopeGeometry} from '../src/slopegeometry.js'
import {iceGrains,sastrugi} from '../src/snowrelief.js'
import {spindrift} from '../src/spindrift.js'

function done(strip){
  let part
  do part=strip.next();while(!part.done)
  return part.value
}

test('ice highlights remain sparse and balanced in all four viewing directions',()=>{
  const {size,data}=iceGrains()
  assert.deepEqual(data,iceGrains().data)
  assert.equal(data.length,size*size*4)
  const area=[0,0,0,0]
  let active=0,bright=0
  for(let i=0;i<data.length;i++){
    area[i%4]+=data[i]/255
    if(data[i])active++
    if(data[i]>=192)bright++
  }
  // A mip texel stores mean illuminated area, including empty snow.
  // Limiting all four channels prevents a dense glitter band on a turn.
  for(const a of area)assert.ok(a>size*size*.001&&a<size*size*.0025)
  assert.ok(Math.max(...area)<Math.min(...area)*1.2)
  assert.ok(active<.02*size*size&&bright>.1*active&&bright<.3*active)
})

test('wind crust slopes follow the height field across both wrap seams',()=>{
  const {size,data}=sastrugi()
  assert.deepEqual(data,sastrugi().data)
  const at=(x,y)=>data[4*(((x+size)%size)+size*((y+size)%size))+2]
  const byte=x=>Math.max(0,Math.min(255,128+x))
  let high=0,flat=0
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const k=4*(y*size+x)
    // Decode the central difference from 0.2 m of height. Each height
    // and slope channel has at most half a quantisation step of error.
    const dx=.1*size/24,dy=.1*size/16
    const along=dx*(at(x-1,y)-at(x+1,y))
    const across=dy*(at(x,y-1)-at(x,y+1))
    assert.ok(Math.abs(data[k]-byte(along))<=dx+.501)
    assert.ok(Math.abs(data[k+1]-byte(across))<=dy+.501)
    if(at(x,y)>90)high++
    if(at(x,y)<4)flat++
  }
  assert.ok(high>.02*size*size&&flat>.26*size*size)
})

test('loose snow colours match the settled running depth and morph across detail levels',()=>{
  const world=course(3),strip=slopeGeometry(world)
  const far=done(strip(28,false)),near=done(strip(28,true,far)),next=done(strip(29,false))
  const a=far.attributes.depthOfSnow,b=near.attributes.depthOfSnow,c=next.attributes.depthOfSnow
  const pos=near.attributes.position
  let n=1
  while(pos.getZ(n)===pos.getZ(0))n++
  const ratio=(b.count-n)/(a.count-n)
  for(let k=0;k<b.count;k++){
    const row=Math.floor(k/n)/ratio,lo=Math.floor(row)*n+k%n,hi=Math.min(lo+n,a.count-1)
    const depth=driftDepth(pos.getX(k),-pos.getZ(k))
    assert.ok(Math.abs(b.getX(k)-depth)<.002)
    const old=a.getX(lo)+(a.getX(hi)-a.getX(lo))*(row%1)
    assert.ok(Math.abs(b.getY(k)-old)<.002)
    if(k<n)assert.equal(b.getX(b.count-n+k),c.getX(k))
  }
  for(const mesh of [near,far,next])mesh.dispose()

  const {p,step,reset}=createRun(world)
  for(const s of [125,500,825,1201,1683,2516]){
    reset()
    const x=world.center(s)
    Object.assign(p,{idle:false,x,s,y:world.height(x,s)})
    for(let i=0;i<200;i++)step(1/120,{brake:true})
    assert.ok(Math.abs(p.snowDepth-driftDepth(p.x,p.s))<.0001)
  }
})

test('crosswind spines follow the ground and restore after weather changes and seeking',()=>{
  const scene=new Scene(),group=new Group(),world=course(3)
  const shade=(x,s,m)=>.2*m+.12*Math.sin(x+s)+.12
  scene.userData.shadowAt=shade
  scene.add(group)
  const update=spindrift(group,world)
  const [cloud]=group.children
  const {geometry:g,material}=cloud
  const {position,span,axis}=g.attributes
  const rider={x:-16,s:1234,weather:1}
  update(rider,17)
  assert.equal(group.children.length,1)
  assert.equal(material.depthWrite,false)
  for(let i=0;i<position.count;i+=2){
    const x=position.getX(i),s=-position.getZ(i)
    assert.ok(Math.abs(position.getY(i)-world.height(x,s))<.003)
    assert.ok(Math.abs(span.getW(i)-shade(x,s,1))<.0001)
    assert.ok(axis.getX(i)>0&&span.getZ(i)<0)
    assert.equal(position.getY(i),position.getY(i+1))
  }
  const copy=Object.values(g.attributes).map(a=>a.array.slice())
  update({...rider,weather:3},18)
  assert.ok(Math.abs(span.getW(0)-shade(position.getX(0),-position.getZ(0),3))<.0001)
  update({x:27,s:163,weather:3},2)
  update(rider,17)
  Object.values(g.attributes).forEach((a,i)=>assert.deepEqual(a.array,copy[i]))
  assert.equal(material.uniforms.time.value,17)
  g.dispose()
  material.dispose()
})
