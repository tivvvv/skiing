import {BufferAttribute,BufferGeometry,Mesh} from 'three'
import {snowHeight,span} from './slopegeometry.js'
import {smooth} from './world.js'

// A skier can traverse the entire mountainside. Keep a continuous low
// resolution surface under the skyline and stream two square windows over
// it. Every grid is aligned to the same half-metre samples as the skis.
const fine=span,middle=3*fine
const wide=6*middle,long=3*middle
const key=(x,s)=>s*256+x

// Order the indices by the footprints of the next finer level. This lets
// the coarser mesh omit a rectangular window without drawing underneath it.
// The outside rim of a window references only the parent edge vertices,
// so the two meshes meet exactly even on a grazing 4K view.
function topology(cols,rows,block,ratio=1){
  const cache=[]
  return rim=>{
    if(cache[rim])return cache[rim]
    const indices=new Uint16Array(cols*rows*6)
    let k=0
    function vertex(x,s){
      if((x===0&&rim&1)||(x===cols&&rim&2))s=Math.round(s/ratio)*ratio
      if((s===0&&rim&4)||(s===rows&&rim&8))x=Math.round(x/ratio)*ratio
      return x+s*(cols+1)
    }
    for(let y=0;y<rows;y+=block)for(let x=0;x<cols;x+=block){
      for(let j=y;j<y+block;j++)for(let i=x;i<x+block;i++){
        const a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1)
        indices[k++]=a;indices[k++]=b;indices[k++]=c
        indices[k++]=c;indices[k++]=b;indices[k++]=d
      }
    }
    return cache[rim]=indices
  }
}

// The coarse diagonal runs from upper right to lower left. Project onto
// that triangle, including its light and piste mask, before fading detail.
function parentSurface(tile,x,s,step,n){
  const {position,normal,uv}=tile.mesh.geometry.attributes
  const v=position.array,b=normal.array,t=uv.array
  const stride=tile.cols+1,scale=tile.step/step
  const ox=(x-tile.x)/step,os=(s-tile.s)/step
  const data=new Float32Array(n*n*4)
  let k=0
  for(let j=0;j<n;j++){
    const row=Math.min(tile.rows-1,Math.floor((os+j)/scale))
    const y=(os+j)/scale-row
    for(let i=0;i<n;i++){
      const col=Math.min(tile.cols-1,Math.floor((ox+i)/scale))
      const u=(ox+i)/scale-col,m=row*stride+col
      const upper=u+y<=1
      const a=upper?m:m+stride+1,c=m+1,d=m+stride
      const r=upper?1-u-y:u+y-1,f=upper?u:1-y,g=upper?y:1-u
      data[k++]=r*v[3*a+1]+f*v[3*c+1]+g*v[3*d+1]
      data[k++]=r*b[3*a]+f*b[3*c]+g*b[3*d]
      data[k++]=r*b[3*a+2]+f*b[3*c+2]+g*b[3*d+2]
      data[k++]=r*t[2*a+1]+f*t[2*c+1]+g*t[2*d+1]
    }
  }
  return new BufferAttribute(data,4)
}

function tile(world,material,x,s,step,cols,rows,indices,parent){
  const n=cols+1,count=n*(rows+1),pad=cols+3
  const h=new Float32Array(pad*(rows+3))
  const v=new Float32Array(3*count),normal=new Float32Array(3*count),uv=new Float32Array(2*count)
  const sample={}
  // One extra sample on all four edges gives adjacent tiles identical
  // normals. The outermost shoulders fold down into the background DEM.
  for(let j=-1;j<=rows+1;j++){
    const station=s+j*step
    for(let i=-1;i<=cols+1;i++){
      const u=x+i*step,k=i+j*n
      let height=world.height(u,station,sample)
      const edge=Math.max(Math.abs(u),-station,station-world.length)
      if(edge>1700)height-=smooth((edge-1700)/450)*(height+3600)
      h[(j+1)*pad+i+1]=height
      if(j<0||i<0||i>cols||j>rows)continue
      v[3*k]=u;v[3*k+1]=height;v[3*k+2]=-station
      const offset=sample.trail??world.trail(u,station)
      // Signed offsets jump between two pistes. Interpolating their
      // magnitude separately avoids a phantom groomed track in the gap.
      uv[2*k]=offset;uv[2*k+1]=Math.abs(offset)
    }
  }
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const a=(j+1)*pad+i+1,k=3*(i+j*n)
    const dx=h[a-1]-h[a+1],ds=h[a+pad]-h[a-pad],dy=2*step
    const r=1/Math.sqrt(dx*dx+dy*dy+ds*ds)
    normal[k]=dx*r;normal[k+1]=dy*r;normal[k+2]=ds*r
  }
  const g=new BufferGeometry()
  g.setIndex(new BufferAttribute(parent?indices.slice():indices,1))
  g.setAttribute('position',new BufferAttribute(v,3))
  g.setAttribute('uv',new BufferAttribute(uv,2))
  g.setAttribute('normal',new BufferAttribute(normal,3))
  if(parent)g.setAttribute('distant',parentSurface(parent,x,s,step,n))
  g.computeBoundingSphere()
  const mesh=new Mesh(g,material)
  mesh.receiveShadow=true
  return {x,s,step,cols,rows,mesh,rim:0}
}

function cutWindow(tiles,unit,child){
  for(const {mesh,x,s,cols,rows,step} of tiles){
    const g=mesh.geometry,count=(unit/step)**2*6
    g.clearGroups()
    let start=0,end=0
    for(let j=0;j<rows*step;j+=unit)for(let i=0;i<cols*step;i+=unit){
      if(child.active((x+i)/unit,(s+j)/unit)){
        if(start<end)g.addGroup(start,end-start,0)
        start=end+count
      }
      end+=count
    }
    if(start<end)g.addGroup(start,end-start,0)
    mesh.visible=g.groups.length>0
  }
}

function windowGrid(scene,world,material,unit,step,radius,ratio,parent){
  const cells=new Map(),n=unit/step
  const layout=topology(n,n,unit===fine?n:fine/step,ratio)
  let cx=Infinity,cs=Infinity
  const active=(i,j)=>Math.abs(i-cx)<=radius&&Math.abs(j-cs)<=radius
  const find=(x,s)=>cells.get(key(Math.floor(x/unit),Math.floor(s/unit)))
  function fill(i,j){
    const id=key(i,j)
    if(!cells.has(id)){
      const x=i*unit,s=j*unit
      cells.set(id,tile(world,material,x,s,step,n,n,layout(0),parent(x,s)))
    }
    return cells.get(id)
  }
  function move(x,s){
    const ix=Math.floor(x/unit),is=Math.floor(s/unit)
    if(cx===ix&&cs===is)return false
    cx=ix;cs=is
    for(const [id,cell] of cells){
      const i=cell.x/unit,j=cell.s/unit
      if(!active(i,j))cell.mesh.removeFromParent()
      if(Math.max(Math.abs(i-cx),Math.abs(j-cs))>radius+1){
        cell.mesh.geometry.dispose()
        cells.delete(id)
      }
    }
    for(let j=cs-radius;j<=cs+radius;j++)for(let i=cx-radius;i<=cx+radius;i++){
      const cell=fill(i,j),{mesh}=cell
      const rim=+(i===cx-radius)+2*(i===cx+radius)+4*(j===cs-radius)+8*(j===cs+radius)
      if(cell.rim!==rim){
        cell.rim=rim
        mesh.geometry.index.array.set(layout(rim))
        mesh.geometry.index.needsUpdate=true
      }
      if(!mesh.parent)scene.add(mesh)
    }
    return true
  }
  // Prepare just one tile towards a nearby boundary. Leave the inactive
  // ring on hand for a reversal, and never replay skipped tiles on a warp.
  function prime(x,s){
    const u=x/unit-cx,v=s/unit-cs
    const dx=u<.25?-1:u>.75?1:0,ds=v<.25?-1:v>.75?1:0
    if(!dx&&!ds)return false
    // On a diagonal either axis can cross first. Include both strips
    // before their shared corner, even if the skier turns at the last tile.
    const i=cx+dx*(radius+1),j=cs+ds*(radius+1)
    for(let k=-radius;k<=radius;k++){
      if(ds&&!cells.has(key(cx+k,j))){fill(cx+k,j);return true}
      if(dx&&!cells.has(key(i,cs+k))){fill(i,cs+k);return true}
    }
    if(dx&&ds&&!cells.has(key(i,j))){fill(i,j);return true}
    return false
  }
  return {move,prime,find,active,cells}
}

export function mountainTerrain(scene,world,mat,mid,close,focus){
  const field=new Map(),layout=topology(wide/15,long/15,middle/15)
  const outer=(x,s)=>field.get(key(Math.floor(x/wide),Math.floor(s/long)))
  for(let j=-4;j<Math.ceil((world.length+2160)/long);j++)for(let i=-2;i<2;i++){
    const piece=tile(world,[mat],i*wide,j*long,15,wide/15,long/15,layout(0))
    field.set(key(i,j),piece)
    scene.add(piece.mesh)
  }
  const belt=windowGrid(scene,world,[mid],middle,3,2,5,outer)
  const local=windowGrid(scene,world,close,fine,.5,1,6,belt.find)
  function update(s,camera,x=0){
    focus.set(x,-s)
    const moved=belt.move(x,s)
    if(moved)cutWindow(field.values(),middle,belt)
    if(local.move(x,s)||moved)cutWindow(belt.cells.values(),fine,local)
    else if(!local.prime(x,s))belt.prime(x,s)
  }
  function snowAt(x,s,p){
    const patch=local.find(x,s)
    return patch?snowHeight(patch.mesh.geometry,x,s,p):world.height(x,s)
  }
  return {update,snowAt}
}
