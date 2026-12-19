import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Vector3} from 'three'
import {animal} from '../src/fauna.js'

const species=['stag','doe','fox','ibex']
const vertex=new Vector3()
const feetOf=mesh=>mesh.skeleton.bones.filter(b=>b.name.endsWith('foot'))
function soles(mesh){
  const {position,skinIndex}=mesh.geometry.attributes
  const feet=feetOf(mesh)
  return feet.map(foot=>{
    const indices=[]
    for(let i=0;i<position.count;i++){
      if(position.getY(i)<.02&&mesh.skeleton.bones[skinIndex.getX(i)]===foot)indices.push(i)
    }
    assert.ok(indices.length)
    return ()=>{
      let y=Infinity
      for(const i of indices)y=Math.min(y,mesh.getVertexPosition(i,vertex).applyMatrix4(mesh.matrixWorld).y)
      return y
    }
  })
}

test('wildlife has natural dimensions, one batch, normalized skinning and a shared coat',()=>{
  const heights=[2.35,1.62,.51,1.71]
  let coat
  for(const [n,kind] of species.entries()){
    const {root}=animal(kind)
    root.updateMatrixWorld(true)
    const [mesh]=root.children
    assert.equal(root.children.length,1)
    assert.ok(mesh.isSkinnedMesh&&mesh.material.isMeshStandardMaterial)
    assert.ok(mesh.castShadow&&mesh.receiveShadow)
    assert.ok(mesh.geometry.index.count<5000*3)
    assert.ok(mesh.skeleton.bones.length<30)
    assert.equal(feetOf(mesh).length,4)
    coat??=mesh.material
    assert.equal(mesh.material,coat)
    const box=new Box3()
    const {position,skinWeight,skinIndex}=mesh.geometry.attributes
    for(let i=0;i<position.count;i++){
      const sum=skinWeight.getX(i)+skinWeight.getY(i)+skinWeight.getZ(i)+skinWeight.getW(i)
      assert.ok(Math.abs(1-sum)<1e-6)
      assert.ok(skinIndex.getX(i)<mesh.skeleton.bones.length&&skinIndex.getY(i)<mesh.skeleton.bones.length)
      box.expandByPoint(mesh.getVertexPosition(i,vertex).applyMatrix4(mesh.matrixWorld))
    }
    assert.ok(Math.abs(box.max.y-heights[n])<.08,kind)
    assert.ok(Math.abs(box.min.y)<.001)
    assert.ok(mesh.skeleton.getBoneByName('Nape').getWorldPosition(vertex).z<-.24)
  }
})

test('breathing and alertness leave soles planted, gallops alternate between support and flight',()=>{
  for(const kind of species){
    const {root,pose}=animal(kind),mesh=root.children[0]
    const solesAt=soles(mesh),feet=feetOf(mesh)
    let high=-Infinity,low=Infinity
    for(const speed of [0,1.4,3,9]){
      for(let j=0;j<=90;j++){
        pose(j/90,speed,j/90)
        root.updateMatrixWorld(true)
        const y=solesAt.map(Y=>Y())
        assert.ok(y.every(h=>h>-.002),kind)
        if(!speed)assert.ok(y.every(h=>h<.002),kind)
        if(speed===9){
          high=Math.max(high,Math.min(...y))
          low=Math.min(low,...y)
        }
        for(let i=0;i<2;i++){
          const z=foot=>foot.matrixWorld.elements[14]
          assert.ok(z(feet[i+2])-z(feet[i])>.17*mesh.scale.x,kind)
        }
      }
    }
    assert.ok(high>.05&&low<.002,kind)
  }
})

test('seeking the same pose on a slope is exact after a gait change or a rewind',()=>{
  for(const kind of species){
    const {root,pose}=animal(kind,3)
    root.position.set(12,22,-200)
    root.rotation.set(-.3,1.2,.31,'YXZ')
    root.updateMatrixWorld(true)
    const mount=root.matrixWorld.clone()
    function frame(t,speed,alert){
      pose(t,speed,alert)
      root.updateMatrixWorld(true)
      assert.ok(root.matrixWorld.equals(mount))
      return root.children[0].skeleton.bones.flatMap(b=>b.matrixWorld.toArray())
    }
    const still=frame(5,0,0)
    assert.notDeepEqual(frame(5,0,1),still)
    const running=frame(34.255,8,.37)
    assert.ok(running.every(Number.isFinite))
    assert.deepEqual(frame(5,0,0),still)
    frame(110,1.4,1)
    assert.deepEqual(frame(34.255,8,.37),running)
  }
})
