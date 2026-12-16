import {clamp,smooth} from './world.js'
import {BufferAttribute,BufferGeometry,Quaternion,Vector3} from 'three'

const rows=24,nearRows=120,backdropRows=8
export const span=60

export function compressionDepth(p){
  return clamp(1-(p.air||0)*2.8)*Math.max(0,(p.sink||0)-.105)*.70
}

// Sample the triangle the pole is touching. Adjacent rows follow different
// centre lines, and the vertex shader compresses each corner independently.
export function snowHeight(geometry,x,s,p){
  const v=geometry.attributes.position
  const n=v.count/(nearRows+1),row=(s+v.getZ(0))*nearRows/span
  const j=clamp(Math.floor(row),0,nearRows-1),t=clamp(row-j)
  const across=i=>(1-t)*v.getX(i)+t*v.getX(i+n)
  let a=j*n,b=a+n-1
  while(b-a>1){
    const mid=(a+b)>>1
    if(across(mid)>x)b=mid
    else a=mid
  }
  const depth=compressionDepth(p)
  const c=Math.cos(p.boardYaw||0),d=Math.sin(p.boardYaw||0)
  function y(i){
    if(depth<=.001)return v.getY(i)
    const dx=v.getX(i)-p.x,dz=v.getZ(i)+p.s
    const r=Math.hypot(.98*(c*dx+d*dz),.72*(d*dx-c*dz))
    return v.getY(i)-depth*(1-smooth((r-.32)/.94)-.119*(1-smooth(Math.abs(r-1.2)/.42)))
  }
  // Each cell is split from the right vertex to the next row's left one.
  const split=(1-t)*v.getX(b)+t*v.getX(a+n)
  const edge=(1-t)*y(b)+t*y(a+n)
  if(x<split)return edge+(split-x)/(v.getX(b)-v.getX(a))*(y(a)-y(b))
  return edge+(x-split)/(v.getX(b+n)-v.getX(a+n))*(y(b+n)-y(a+n))
}

// A camera looking entirely downhill can still be metres uphill of
// the rider. Cull only strips above the eye. With an off-axis lens the
// four corner rays are asymmetric, including when framing a portrait.
const back=new Vector3(),inverse=new Quaternion()
export function firstStrip(camera){
  if(!camera)return Infinity
  back.set(0,0,1).applyQuaternion(inverse.copy(camera.quaternion).invert())
  // In eye space a corner ray is ((+/-1 + p8)/p0, (+/-1 + p9)/p5, -1).
  // Maximise its dot product with the uphill direction over all corners.
  const p=camera.projectionMatrix.elements
  const x=(Math.abs(back.x)+p[8]*back.x)/p[0]
  const y=(Math.abs(back.y)+p[9]*back.y)/p[5]
  return x+y>=back.z?-Infinity:Math.floor(-camera.position.z/span)
}

// One topology for each level. Each geometry owns a disposable attribute
// but the immutable index data need only be filled once per course.
function topology(n,lines){
  const Index=(lines+1)*n>65535?Uint32Array:Uint16Array
  const ids=new Index((n-1)*lines*6)
  let k=0
  for(let j=0;j<lines;j++)for(let i=0;i<n-1;i++){
    const m=j*n+i
    ids[k++]=m;ids[k++]=m+1;ids[k++]=m+n
    ids[k++]=m+n;ids[k++]=m+1;ids[k++]=m+n+1
  }
  return ids
}

// Use a symmetric derivative at each join, independent of which side is
// visible or how finely its interior is sampled.
function join(world,position,normal,n,first){
  const {height}=world
  for(let k=first;k<first+n;k++){
    const x=position.getX(k),s=-position.getZ(k)
    const nx=height(x-.5,s)-height(x+.5,s),nz=height(x,s+.5)-height(x,s-.5)
    const a=1/Math.sqrt(1+nx*nx+nz*nz)
    normal.setXYZ(k,nx*a,a,nz*a)
  }
}

export function slopeGeometry(world){
  const icefall=world.index===1
  const farRows=icefall?40:rows
  const columns=[0]
  // Count intervals explicitly. Accumulating a fractional gap up to an
  // endpoint can add an extra column. On Icefall skip alternate samples
  // on the sheltered 328-408 m slope. This keeps the outer skyline intact
  // in aerial views and fits all 121 rows in a 16-bit index.
  const zones=icefall?[[88,.5],[100,1],[40,1.6],[24,4],[3,8],[5,16],[10,8]]
    : [[88,.5],[86,1.6],[30,4],[23,8]]
  let v=0
  for(const [count,gap] of zones){
    for(let i=0;i<count;i++){
      v+=gap
      columns.push(v);columns.unshift(-v)
    }
  }
  const n=columns.length,far=topology(n,farRows),near=topology(n,nearRows)
  // Beyond the starting platform the uphill strip can only be seen
  // obliquely in a turn. Keep all cross-slope samples at its lower seam.
  const backdrop=topology(n,backdropRows)

  return function* strip(index,dense,distant){
    const rear=index< -1
    const coarseRows=rear?backdropRows:farRows
    const lines=dense?nearRows:coarseRows
    const v=new Float32Array((lines+1)*n*3),uv=new Float32Array((lines+1)*n*2)
    const layer=icefall?new Uint8Array((lines+1)*n*2):null
    const sample=icefall?{ice:0}:null
    for(let j=0;j<=lines;j++){
      if(j>0&&j%6===0)yield
      const s=index*span+j*span/lines,c=world.center(s),w=world.width(s)
      for(let b=0;b<n;b++){
        const m=j*n+b,x=columns[b]+c
        v[m*3]=x;v[m*3+1]=world.height(x,s,sample);v[m*3+2]=-s
        if(layer)layer[2*m]=Math.round(sample.ice*255)
        uv[m*2]=columns[b];uv[m*2+1]=w
      }
    }
    const g=new BufferGeometry()
    const position=new BufferAttribute(v,3)
    g.setAttribute('position',position)
    g.setAttribute('uv',new BufferAttribute(uv,2))
    if(layer)g.setAttribute('glacier',new BufferAttribute(layer,2,true))
    g.setIndex(new BufferAttribute(dense?near:rear?backdrop:far,1))
    yield
    g.computeVertexNormals()
    const normal=g.getAttribute('normal')
    join(world,position,normal,n,0)
    join(world,position,normal,n,n*lines)
    if(!dense)return g

    // At replacement distance the new rows lie on the old surface. Blend
    // positions and normals together as the camera approaches. During a
    // normal descent we can read the existing coarse strip directly.
    yield
    const coarse=distant??(yield* strip(index,false))
    const old=coarse.attributes.position.array,oldN=coarse.attributes.normal.array
    const oldLayer=coarse.attributes.glacier?.array
    const delta=new Float32Array(position.count*4)
    const subdivision=nearRows/coarseRows
    for(let j=0;j<=lines;j++){
      const a=Math.floor(j/subdivision),b=Math.min(coarseRows,a+1)
      const t=(j%subdivision)/subdivision
      for(let i=0;i<n;i++){
        const m=j*n+i,u=(a*n+i)*3,w=(b*n+i)*3
        delta[4*m]=old[u]*(1-t)+old[w]*t-v[3*m]
        delta[4*m+1]=old[u+1]*(1-t)+old[w+1]*t-v[3*m+1]
        delta[4*m+2]=oldN[u]*(1-t)+oldN[w]*t
        delta[4*m+3]=oldN[u+2]*(1-t)+oldN[w+2]*t
        if(layer)layer[2*m+1]=Math.round(oldLayer[(a*n+i)*2]*(1-t)+oldLayer[(b*n+i)*2]*t)
      }
    }
    if(!distant)coarse.dispose()
    g.setAttribute('distant',new BufferAttribute(delta,4))
    return g
  }
}
