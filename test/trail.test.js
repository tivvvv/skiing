import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshLambertMaterial,Scene} from 'three'
import {bindImprint,tracks} from '../src/snowprint.js'
import {createReplay} from '../src/replay.js'

function studio(){
  const scene=new Scene(),line=tracks(scene)
  function compile(detail){
    const mat=new MeshLambertMaterial()
    bindImprint(mat,scene,detail)
    const shader={uniforms:{},fragmentShader:'// IMPRINT_NORMAL\n// IMPRINT_COLOR'}
    mat.onBeforeCompile(shader)
    return shader.uniforms
  }
  const near=compile(true),far=compile(false)
  const fine=near.printMap.value.image.data
  const atlas=near.archive.value,bounds=near.archiveBounds.value
  assert.equal(far.archive.value,atlas)
  assert.equal(far.rider.value,near.rider.value)
  assert.equal(far.printMap,undefined)
  const {data,width,height,depth}=atlas.image
  const rows=100,pad=(height-1-rows)/2
  const layer=n=>(n&(depth-1))*width*height
  function row(n,y){
    const base=layer(n)+(y+pad+1)*width
    return data.subarray(base,base+width)
  }
  // Sample texel centres, including the X tag and the end of valid snow.
  function read(x,s){
    if(s<bounds.x+.4||s>=bounds.y-.4)return 0
    const n=Math.floor(s/5),y=Math.floor(s*20)-n*rows
    const code=data[layer(n)+y]
    if(!code||Math.abs(x-2*(code-128))>5.98)return 0
    return row(n,y)[Math.floor(x*20)&(width-1)]-128
  }
  function average(x,y){
    const a=(y*2&1023)*1024+(x*2&1023),b=a+1024
    return Math.round((fine[a]+fine[a+1]+fine[b]+fine[b+1])/4)-128
  }
  function draw(s,opts={}){
    const p={s,x:0,speed:35,boardYaw:0,yaw:0,carve:0,slip:0,brake:0,load:1,air:0,
      tuck:0,board:false,sink:.1,snowDepth:.6,...opts}
    line.stamp(p)
    return p
  }
  return {read,row,pad,atlas,bounds,average,draw,line}
}

test('the long trail contains the original weighted cuts, both banks and clean apron at either side',()=>{
  const {read,average,draw}=studio()
  for(const board of [false,true]){
    const start=board?36:16
    for(let i=0;i<=40;i++){
      const yaw=.47,dx=i*.34
      draw(start+dx,{board,x:-18+dx*Math.tan(yaw),yaw,boardYaw:yaw+.46,slip:.46,carve:.6})
    }
    let cuts=0,rims=0
    for(let j=20;j<220;j++){
      const y=j+20*start,s=(y+.5)/20,mid=Math.round((-18+(s-start)*Math.tan(.47))*20)
      for(let x=mid-27;x<=mid+27;x++){
        const u=(x+.5)/20
        const v=read(u,s)
        assert.equal(v,average(x,y))
        assert.equal(read(u+12.8,s),0)
        assert.equal(read(u-12.8,s),0)
        if(v<0)cuts++
        if(v>0)rims++
      }
    }
    assert.ok(cuts>1500&&rims>500)
  }
})

test('the archive wraps on a real layer boundary with matching filter samples across both seams',()=>{
  const {draw,read,row,pad,atlas}=studio()
  for(let i=0;i<=124;i++){
    const s=610+i*.5
    draw(s,{x:.54*Math.sin(.7*s)})
    assert.ok(atlas.layerUpdates.size<=2)
    atlas.clearLayerUpdates()
  }
  for(let n=123;n<=133;n++){
    for(let j=-pad;j<pad;j++){
      assert.deepEqual(row(n,j),row(n-1,100+j))
      assert.ok(row(n,j).some(v=>v<128))
    }
  }
  const x=.54*Math.sin(640*.7)
  assert.ok(read(x-.17,640)<0&&read(x+.17,640)<0)
  assert.equal(read(x+.17,1280),0)
  assert.ok(atlas.image.data.byteLength<4*1024*1024)
})

test('even at full speed the oldest replay frame still has its approach, without joining a jump',()=>{
  const {draw,line,read,atlas,bounds}=studio(),r=createReplay()
  for(let i=0;i<=1200;i++){
    const t=i/60,s=43*t
    const flight=s>390&&s<410
    const p=draw(s,{board:true,speed:43,air:flight?.8:0})
    r.record(t,p,1,0)
  }
  const copy=atlas.image.data.slice(),range=bounds.clone()
  const oldest=r.sample(r.start)
  assert.equal(oldest.s,516)
  for(const time of [19,12,14,18,12.2,12]){
    line.seek(r.sample(time),time,r.frames)
    assert.ok(read(0,oldest.s-212)<0)
    assert.ok(read(0,380)<0&&read(0,418)<0)
    for(let i=391;i<409;i++)assert.equal(read(0,i),0)
  }
  line.resume()
  assert.deepEqual(copy,atlas.image.data)
  assert.ok(range.equals(bounds))
  draw(861,{board:true})
  assert.ok(bounds.y>range.y)
  assert.ok(read(0,858)<0)
  line.reset()
  assert.equal(read(0,858),0)
  for(let s=854;s<=869;s++)draw(s,{x:-14,board:true})
  assert.ok(read(-14,858)<0)
  assert.equal(read(0,858),0)
  assert.equal(read(0,418),0)
})

test('a steep traverse keeps a single arc even when crossing multiple horizontal wraps between layers',()=>{
  const {draw,read,line}=studio()
  for(const yaw of [1.32,-1.32]){
    for(const travel of [.25,3.2]){
      line.reset()
      for(let d=0;d<140;d+=travel){
        draw(d*Math.cos(yaw),{yaw,x:d*Math.sin(yaw),boardYaw:yaw,board:true})
      }
      for(let i=30;i<620;i++){
        const s=(i+.5)/20,x=s*Math.tan(yaw)
        assert.ok(read(x,s)<0,`missing at ${x}, ${s}`)
        assert.equal(read(x+12.8,s),0)
        assert.equal(read(x-12.8,s),0)
      }
    }
  }
})
