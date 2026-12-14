import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Scene,Vector2,Vector3,Vector4} from 'three'
import {evening,moon,lightCeiling,solarRadius} from '../src/sunpath.js'
import {glare,projectDisc} from '../src/optics.js'
import {canopyCover} from '../src/canopy.js'

function pack(heights){
  const pixels=new Uint8Array(4*heights.length)
  heights.forEach((y,k)=>{
    pixels[k*4]=(4*y)&255
    pixels[k*4+1]=(4*y)>>8
  })
  return pixels
}

test('distant peaks cast into the air at the solar and lunar elevations until the next ridge',()=>{
  const width=9,height=70,spacing=25
  const terrain=[]
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    terrain.push(j===height-1?4600.25:j===25?4510.5:3650)
  }
  const raw=pack(terrain)
  const shade=lightCeiling(raw,width,height,spacing)
  for(const [channel,[x,y,z]] of [evening,moon].entries()){
    assert.ok(-z>Math.abs(x)&&y>0)
    for(let j=0;j<height;j++){
      const drop=spacing*y/-z
      const level=Math.max(4600.25-(height-1-j)*drop,3650,j<=25?4510.5-(25-j)*drop:0)
      for(let i=0;i<width;i++){
        const k=4*(j*width+i)+channel*2
        assert.ok(Math.abs(.25*(shade[k]+256*shade[k+1])-level)<.13)
      }
    }
  }
  assert.deepEqual(raw,pack(terrain))
})

test('sun and moon cast a narrow peak to opposite sides of the fall line',()=>{
  const width=41,height=18,spacing=25
  const terrain=new Array(width*height).fill(2300)
  const middle=20
  terrain[width*(height-1)+middle]=4180
  const shade=lightCeiling(pack(terrain),width,height,spacing)
  for(const [channel,key] of [evening,moon].entries()){
    const column=x=>(shade[x*4+2*channel]+256*shade[x*4+2*channel+1])*.25
    const predicted=Math.round(middle+(height-1)*key[0]/key[2])
    assert.ok(column(predicted)>2470)
    assert.equal(column(2*middle-predicted),2300)
  }
})

test('a bank rising into a low tree shadow intercepts it before the flat beyond',()=>{
  const tree={x:.5,s:100.5,y:0,height:12,r:.2,crown:1.7}
  const world={length:140,height:(x,s)=>Math.min(11,Math.max(0,(100.5-s-8)*.73))}
  const {data,width}=canopyCover(world,[tree])
  for(const [i,[x,,z]] of [evening,moon].entries()){
    const at=ds=>{
      const u=Math.floor(tree.x+ds*x/z)+width/2,v=96+Math.floor(tree.s-ds)
      return data[4*(u+width*v)+2+i]
    }
    assert.ok(at(13)>100)
    assert.equal(at(23),0)
  }
})

test('solar aperture follows the true offset projection, including a portrait export and cropped view',()=>{
  for(const [width,height] of [[3840,2160],[1182,2560],[768,364],[320,568]]){
    const camera=new PerspectiveCamera(52,width/height,.16,35000)
    camera.position.set(-163,-411,-1861)
    const axis=new Vector3(...evening).normalize()
    const sun=camera.position.clone().addScaledVector(axis,30000)
    camera.lookAt(sun)
    camera.updateMatrixWorld()
    const source=new Vector4(),tile=new Vector2(),frame=new Vector4()
    const update=()=>projectDisc(camera,width,height,source,tile,frame)
    for(const [dx,dy] of [[0,0],[.2,.09],[.49,-.49],[-.49,.49]]){
      camera.setViewOffset(width,height,dx*width,dy*height,width,height)
      assert.ok(update())
      const q=sun.clone().project(camera)
      assert.ok(Math.abs((q.x+1)*width/2-source.x)<1e-6)
      assert.ok(Math.abs((q.y+1)*height/2-source.y)<1e-6)
      assert.ok(Math.abs(source.z-height*.5*solarRadius/Math.tan(Math.PI*52/360))<1e-6)
      assert.ok(source.w>0&&source.w<=1)
      assert.ok(Number.isInteger(tile.x)&&Number.isInteger(tile.y))
      assert.ok(tile.x>=0&&tile.y>=0&&tile.x+96<=width&&tile.y+96<=height)
      assert.deepEqual(frame.toArray(),[width,height,tile.x,tile.y])
    }
    camera.setViewOffset(width,height,.75*width,0,width,height)
    assert.ok(!update())
    camera.clearViewOffset()
    camera.rotateY(Math.PI)
    assert.ok(!update())
  }
})

test('solar sampling is skipped for other weather, small targets and the reverse angle, and releases its texture',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(50,1,.16,35000)
  camera.lookAt(...evening)
  const update=glare(scene),[lens]=scene.children
  let copies=0,disposed=0
  const draw=(enabled,width=1024)=>{
    update(camera,width,1024,enabled)
    if(lens.visible)lens.onBeforeRender({copyFramebufferToTexture(map,offset){
      assert.ok(map.isFramebufferTexture&&offset.isVector2)
      copies++
      map.addEventListener('dispose',()=>disposed++)
    }})
  }
  draw(false)
  draw(true,83)
  assert.equal(copies,0)
  draw(true)
  camera.rotateY(Math.PI)
  draw(true)
  assert.equal(copies,1)
  assert.ok(!lens.material.depthWrite)
  lens.material.dispose()
  lens.geometry.dispose()
  assert.equal(disposed,1)
})
