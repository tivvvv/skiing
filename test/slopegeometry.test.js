import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {slopeGeometry,span,firstStrip} from '../src/slopegeometry.js'
import {course} from '../src/world.js'
import {snowRelief} from '../src/snowrelief.js'
import {canopyCover} from '../src/canopy.js'

function complete(task){
  let step
  do step=task.next();while(!step.done)
  return step.value
}

function width(g){
  const position=g.attributes.position
  let n=1
  while(n<position.count&&position.getZ(n)===position.getZ(0))n++
  return n
}

test('two adjacent terrain levels share position, UV and normal at the join',()=>{
  for(const [index,station,dense] of [[0,3,true],[3,3,true],[3,-2,false]]){
    const make=slopeGeometry(course(index))
    const first=complete(make(station,dense)),second=complete(make(station+1,!dense))
    const n=width(first)
    assert.equal(width(second),n)
    assert.equal(second.attributes.position.getZ(0),-span*(station+1))
    for(const name of ['position','normal','uv']){
      const a=first.attributes[name],b=second.attributes[name]
      const size=n*a.itemSize
      assert.deepEqual(a.array.subarray(-size),b.array.subarray(0,size))
    }
  }
})

test('approaching high-detail strip starts on the previously visible slope',()=>{
  const make=slopeGeometry(course(2))
  const far=complete(make(4,false)),near=complete(make(4,true,far))
  const n=width(far)
  const a=far.attributes.position,b=near.attributes.position,delta=near.attributes.distant
  const step=(b.count-n)/(a.count-n)
  assert.equal(Number.isInteger(step),true)
  let largest=0
  for(let k=0;k<b.count;k+=7){
    const j=Math.floor(k/n)
    const start=Math.floor(j/step)*n+k%n
    const end=Math.min(a.count-1,start+n)
    const f=(j%step)/step
    const x=a.getX(start)*(1-f)+a.getX(end)*f
    const y=a.getY(start)*(1-f)+a.getY(end)*f
    assert.ok(Math.abs(x-(b.getX(k)+delta.getX(k)))<.00005)
    assert.ok(Math.abs(y-(b.getY(k)+delta.getY(k)))<.00005)
    assert.ok(delta.getZ(k)**2+delta.getW(k)**2<1.00001)
    largest=Math.max(largest,Math.abs(delta.getY(k)))
  }
  assert.ok(largest>.005)
})

test('wind crust has continuous height and anisotropic slope variation across tile edges',()=>{
  const {data,size}=snowRelief()
  assert.equal(data.length,size*size*4)
  let along=0,across=0,edge=0
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4
    along+=Math.abs(data[i]-128)
    across+=Math.abs(data[i+1]-128)
    if(!x)edge+=Math.abs(data[i+2]-data[i+2+4*(size-1)])
    if(!y)edge+=Math.abs(data[i+2]-data[i+2+4*(size-1)*size])
  }
  assert.ok(along>size*size*5&&across>along*1.45)
  assert.ok(edge/(size*2)<8)
})

test('forest shadows follow the key light, shortening on the uphill side',()=>{
  const forest=[{x:0,s:100,y:0,height:15,crown:2,r:.29}]
  function cover(grade,trees=forest){
    const world={length:256,height:(x,s)=>grade*(100-s)}
    const {data,width}=canopyCover(world,trees)
    return (x,s,channel)=>data[4*((s+96)*width+width/2+x)+channel]
  }
  const flat=cover(0),slope=cover(.5)
  assert.ok(flat(0,100,0)>0)
  assert.equal(flat(9,95,0),0)
  assert.ok(flat(9,95,1)>0)
  assert.ok(flat(13,70,2)>0)
  assert.equal(slope(13,70,2),0)
  assert.ok(flat(-6,83,3)>0)
  assert.equal(flat(6,83,3),0)
  assert.equal(canopyCover({length:2700},[]).data.length,4)
})

test('icefall cliffs and exposed bowls leave the runs and lift landings intact',()=>{
  for(const index of [0,2]){
    const w=course(index),sample={}
    let low=0,high=0,ice=0
    for(let s=-45;s<=w.length;s+=5){
      const c=w.center(s),width=w.width(s)
      for(const side of [-1,1])for(const margin of [-10,0,12,23,27.99,80,146]){
        const x=c+side*(width+margin)
        const offset=w.height(x,s,sample)-w.pisteBed(x,s)
        if(margin<28){
          assert.equal(offset,0)
          assert.equal(sample.ice,0)
        }
        low=Math.min(low,offset)
        high=Math.max(high,offset)
        if(sample.ice>.3){
          assert.ok(offset>2)
          ice++
        }
      }
      if(s<=(index===2?175:240))for(const x of [-36,-32,-28]){
        assert.equal(w.height(x,s),w.pisteBed(x,s))
      }
    }
    if(index===0){
      assert.ok(low< -100)
      assert.equal(ice,0)
    }else{
      assert.ok(high>80)
      assert.ok(ice>80)
    }
  }
})

test('ice coverage meets across strip seams and morphs from the coarser sample',()=>{
  const make=slopeGeometry(course(2))
  const far=complete(make(5,false)),next=complete(make(6,false))
  const near=complete(make(5,true,far))
  const a=far.attributes.glacier,b=near.attributes.glacier,c=next.attributes.glacier
  const n=width(near),ratio=(b.count-n)/(a.count-n)
  let mixed=0
  for(let k=0;k<b.count;k++){
    const row=Math.floor(k/n)/ratio
    const lo=Math.floor(row)*n+k%n,hi=Math.min(lo+n,a.count-1)
    const lerp=row-Math.floor(row)
    const target=a.getX(lo)*(1-lerp)+a.getX(hi)*lerp
    assert.ok(Math.abs(target-b.getY(k))<=.5/255+1e-6)
    if(b.getX(k)>.1&&b.getX(k)<.9)mixed++
  }
  assert.ok(mixed>50)
  for(let i=0;i<n;i++){
    assert.equal(b.getX(b.count-n+i),c.getX(i))
    assert.equal(a.getX(a.count-n+i),c.getX(i))
  }
  for(const g of [near,far,next])g.dispose()
})

test('a long off-axis lens retains every uphill strip reachable by any corner ray',()=>{
  const camera=new PerspectiveCamera(52,1,.12,35000)
  camera.position.set(11,20,-47)
  assert.equal(firstStrip(camera),0)
  for(const [w,h] of [[1440,860],[390,844]]){
    for(const side of [-1,1]){
      camera.setViewOffset(w,h,w*.18*side,h*.15,w,h)
      for(let i=0;i<100;i++){
        camera.rotation.set(-.27-i*.011,i*.034,0,'YXZ')
        camera.updateMatrixWorld()
        let uphill=false
        for(const x of [-1,1])for(const y of [-1,1]){
          if(new Vector3(x,y,0).unproject(camera).z>camera.position.z)uphill=true
        }
        assert.equal(firstStrip(camera),uphill?-Infinity:0)
      }
    }
  }
})
