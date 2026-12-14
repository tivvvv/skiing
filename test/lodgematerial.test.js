import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Triangle,Vector2,Vector3} from 'three'
import {createLodges} from '../src/lodges.js'
import {course} from '../src/world.js'

// Sample each emitter from the wall triangles without duplicating the
// atlas layout. This catches a flipped UV or a misplaced texture tile.
function texelAt(geometry,window,map){
  const {index,attributes:{position,uv}}=geometry
  const point=new Vector3(window.x,window.y,window.z)
  const tri=new Triangle()
  for(let i=0;i<index.count;i+=3){
    const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)]
    tri.setFromAttributeAndIndices(position,...ids)
    if(tri.closestPointToPoint(point,new Vector3()).distanceTo(point)>.0001)continue
    const st=tri.getInterpolation(point,...ids.map(k=>new Vector2().fromBufferAttribute(uv,k)),new Vector2())
    const x=Math.floor(st.x*map.width),y=Math.floor(st.y*map.height)
    return map.data[4*(x+map.width*y)+3]
  }
  assert.fail('no wall beneath the window')
}

test('the timber light map matches all window emitters and shares the chimney texture',()=>{
  const scene=new Scene()
  createLodges(scene,course(1))
  const houses=scene.children.filter(o=>o.isMesh)
  const styles=new Set(houses.map(o=>o.geometry))
  assert.equal(styles.size,3)
  const texture=scene.children.find(o=>o.isPoints).material.uniforms.detail.value
  const shader={uniforms:{},vertexShader:'',fragmentShader:''}
  houses[0].material.onBeforeCompile(shader)
  assert.equal(shader.uniforms.detail.value,texture)
  for(const geometry of styles){
    const windows=geometry.userData.windows.filter(w=>w.y<4)
    assert.ok(windows.length>0)
    for(const window of windows){
      const texel=texelAt(geometry,window,texture.image)
      assert.equal(texel,Math.round(255*window.strength))
    }
  }
})
