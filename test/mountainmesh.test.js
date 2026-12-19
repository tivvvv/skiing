import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector2,MeshLambertMaterial} from 'three'
import {mountain} from '../src/range.js'
import {mountainTerrain} from '../src/mountainmesh.js'
import {canopyCover,canopyPitch} from '../src/canopy.js'
import {courseDye} from '../src/coursedye.js'

function fixture(){
  const scene=new Scene(),world=mountain(),focus=new Vector2()
  const materials=[0,1,2].map(()=>new MeshLambertMaterial())
  const terrain=mountainTerrain(scene,world,...materials,focus)
  function tiles(level){
    return scene.children.filter(m=>m.visible&&(m.material[0]??m.material)===materials[level])
  }
  return {scene,world,focus,terrain,tiles}
}

test('changing both terrain coordinates replaces a bounded window and keeps ski contact',()=>{
  const {scene,world,focus,terrain,tiles}=fixture()
  const [west,centre,east]=world.trails(855)
  const stops=[[0,0],[west,855],[centre,855],[east,855],[-660,1848],[658,3920],[110,5940],[0,6300],[0,0]]
  for(const [x,s] of stops){
    terrain.update(s,null,x)
    assert.deepEqual(focus.toArray(),[x,-s])
    assert.equal(tiles(2).length,9)
    assert.ok(tiles(1).length<=25&&scene.children.length<130)
    const p={x,s,boardYaw:0}
    for(const off of [-.82,-.02,0,.02,.82]){
      const tx=x+off,station=s-.8*off
      assert.ok(Math.abs(terrain.snowAt(tx,station,p)-world.height(tx,station))<.012)
    }
    const tile=tiles(2).find(({geometry:g})=>{
      const v=g.attributes.position
      return x>=v.getX(0)&&x<v.getX(v.count-1)&&s>=-v.getZ(0)&&s< -v.getZ(v.count-1)
    })
    const {position,uv}=tile.geometry.attributes
    for(let i=0;i<position.count;i+=317){
      const offset=world.trail(position.getX(i),-position.getZ(i))
      assert.equal(uv.getX(i),Math.fround(offset))
      assert.equal(uv.getY(i),Math.fround(Math.abs(offset)))
    }
  }
  const at=terrain.snowAt(0,0,{x:0,s:0,sink:.4})
  assert.ok(Math.abs(at-world.height(0,0)+.295*.70)<1e-6)
  assert.equal(courseDye(new MeshLambertMaterial(),world),undefined)

  // A diagonal approach can cross both grids one axis at a time.
  // Budget at most one new tile per frame and no sampling at the swaps.
  const height=world.height
  let calls=0
  world.height=(...args)=>{calls++;return height(...args)}
  terrain.update(168,null,168)
  for(let i=1;i<=22;i++){
    calls=0
    terrain.update(168+.5*i,null,168+.53*i)
    assert.ok(calls<=123**2)
  }
  calls=0
  terrain.update(179.5,null,180.2)
  terrain.update(180.1,null,180.7)
  assert.equal(calls,0)
})

// Count the triangles that are actually submitted. Along the outer rim,
// every used index must touch the same position and light as its parent.
function coverage(meshes,parent,step){
  const borders=new Map(),points=new Set()
  let area=0
  for(const {geometry:g} of meshes){
    const index=g.index.array,{position:v,distant,normal,uv}=g.attributes
    assert.ok(index instanceof Uint16Array)
    const groups=g.groups.length?g.groups:[{start:0,count:index.length}]
    for(const group of groups){
      const end=group.start+group.count
      for(let i=group.start;i<end;i+=3){
        const a=index[i],b=index[i+1],c=index[i+2]
        const twice=(v.getX(b)-v.getX(a))*(v.getZ(a)-v.getZ(c))-
          (v.getX(c)-v.getX(a))*(v.getZ(a)-v.getZ(b))
        if(!(twice>=0))assert.fail('inverted triangle')
        area+=twice*.5
      }
      for(let i=group.start;i<end;i++){
        const k=index[i],x=v.getX(k),s=-v.getZ(k)
        if(x%step&&s%step)continue
        const id=s*65536+x
        if(parent?.has(id)){
          const [height,nx,nz,path]=parent.get(id)
          assert.equal(v.getY(k),height)
          assert.equal(distant.getX(k),height)
          assert.equal(distant.getY(k),nx)
          assert.equal(distant.getZ(k),nz)
          assert.equal(distant.getW(k),path)
          points.add(id)
        }
        if(x%60===0||s%60===0)borders.set(id,[v.getY(k),normal.getX(k),normal.getZ(k),uv.getY(k)])
      }
    }
  }
  return {area,borders,points}
}

test('both moving terrain rims stitch the full perimeter and never double draw',()=>{
  const {terrain,tiles}=fixture()
  for(const [x,s] of [[-283,1201],[64,2159],[660,5940]]){
    terrain.update(s,null,x)
    const high=coverage(tiles(0),null,180)
    const mid=coverage(tiles(1),high.borders,60)
    const low=coverage(tiles(2),mid.borders,60)
    assert.equal(low.area,180**2)
    assert.equal(low.area+mid.area,900**2)
    assert.equal(low.area+mid.area+high.area,4320*10800)
    assert.equal(low.points.size,4*180/3)
    assert.equal(mid.points.size,4*900/15)
  }
})

test('the wide canopy covers both outside traverses and keeps three sun directions',()=>{
  const w=mountain(),pitch=canopyPitch(w),s=6100
  const trees=[-660,660].map(x=>({x,s,y:w.height(x,s),height:16,crown:3,r:.24}))
  const {data,width,height}=canopyCover(w,trees)
  assert.ok(height<=4096&&data.length<13*1024*1024)
  const at=(x,s,c)=>data[4*(Math.floor((s+96)/pitch)*width+width/2+Math.floor(x/pitch))+c]
  for(const {x} of trees){
    assert.ok(at(x,s,0)>0)
    for(const channel of [1,2,3])assert.ok(at(x,s,channel)>0)
    assert.equal(at(x+20,s,0),0)
  }
})
