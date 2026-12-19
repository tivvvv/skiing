import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Mesh,PlaneGeometry,SphereGeometry,MeshBasicMaterial,Vector3,PerspectiveCamera} from 'three'
import {lakeMirror} from '../src/lakemirror.js'
import {lakeFrost} from '../src/lakefrost.js'
import {mountain} from '../src/range.js'

test('the reflected lens follows the lake plane and restores the photo target',()=>{
  const scene=new Scene(),world=mountain(),lake=world.lake
  const sky=new Mesh(new SphereGeometry(),new MeshBasicMaterial())
  const mountainTile=new Mesh(new PlaneGeometry(1,1,8,8),new MeshBasicMaterial())
  const lens=new PerspectiveCamera(61,16/9,.1,35000)
  lens.rotation.set(-.23,.32,.14,'YXZ')
  lens.updateMatrixWorld()
  lens.projectionMatrix.elements[8]=.03
  const target={},passes=[],views=[]
  let fail=false
  const renderer={
    getActiveCubeFace:()=>3,getActiveMipmapLevel:()=>1,
    setRenderTarget:(...args)=>passes.push(args),
    render(background,camera){
      if(fail)throw new Error('interrupted exposure')
      const tile=background.children.find(m=>m.material===mountainTile.material)
      assert.equal(tile.geometry.index.count,mountainTile.geometry.index.count/4)
      assert.equal(tile.geometry.attributes.position,mountainTile.geometry.attributes.position)
      views.push(camera.position.clone())
    }
  }
  let frames=0
  scene.onBeforeRender=()=>frames++
  const uniforms=lakeMirror(scene,lake,sky,[mountainTile])
  const render=()=>scene.onBeforeRender(renderer,scene,lens,target)
  render()
  assert.equal(passes.length,0)
  assert.equal(uniforms.lakeSky.value,null)
  const s=lake.s-31
  lens.position.set(12,world.height(12,s)+6,-s)
  lens.updateMatrixWorld()
  const projection=lens.projectionMatrix.clone()
  render()
  assert.equal(uniforms.lakeLight.value,1)
  const foot=views[0].clone().lerp(lens.position,.5)
  assert.ok(Math.abs(world.height(foot.x,-foot.z)-foot.y)<1e-7)
  const ray=lens.getWorldDirection(new Vector3()).reflect(new Vector3(0,1,-.015).normalize())
  const projected=ray.multiplyScalar(100).add(views[0]).applyMatrix4(uniforms.lakeView.value)
  assert.ok(Math.hypot(projected.x,projected.y)<1e-8)
  assert.deepEqual(passes.at(-1),[target,3,1])
  assert.equal(uniforms.lakeSky.value,passes[0][0].texture)
  fail=true
  assert.throws(render,/interrupted exposure/)
  assert.equal(frames,3)
  assert.equal(passes[2][0],passes[0][0])
  assert.deepEqual(passes.at(-1),[target,3,1])
  assert.deepEqual(lens.projectionMatrix,projection)
})

test('cracks and bubbles cover a small repeatable fraction of the ice',()=>{
  const {size,data}=lakeFrost()
  assert.equal(data.length,2*size*size)
  assert.ok(data.byteLength<=2*1024*1024)
  assert.ok(lakeFrost().data.every((x,i)=>x===data[i]))
  for(let c=0;c<2;c++){
    let count=0
    for(let i=c;i<data.length;i+=2)if(data[i]>0)count++
    assert.ok(count>.01*size*size&&count<.12*size*size)
  }
})
