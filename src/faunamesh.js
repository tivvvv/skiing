import * as T from 'three'

const {cos,sin,PI}=Math
let coat

// Directional guard hairs over broad mottled underfur. All animals
// share this neutral, mipmapped swatch. UVs stay in the bind pose.
function pelt(){
  if(coat)return coat
  const n=256,shade=new Float32Array(n*n),data=new Uint8Array(n*n*4)
  let seed=9873
  for(const [w,h,k] of [[8,12,54],[32,56,47],[74,241,78],[192,256,53]]){
    const noise=Float32Array.from({length:w*h},()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      return (seed/4294967296-.5)*k
    })
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x=i*w/n,y=j*h/n,a=x|0,b=y|0,u=x-a,v=y-b
      const r=b*w,s=(b+1)%h*w,c=(a+1)%w
      shade[j*n+i]+=(noise[r+a]*(1-u)+noise[r+c]*u)*(1-v)+(noise[s+a]*(1-u)+noise[s+c]*u)*v
    }
  }
  for(let i=0;i<n*n;i++){
    const b=Math.min(255,191+shade[i])
    data[i*4]=data[i*4+1]=data[i*4+2]=b
    data[i*4+3]=255
  }
  const map=new T.DataTexture(data,n,n)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.magFilter=T.LinearFilter
  map.minFilter=T.LinearMipmapLinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  coat=new T.MeshStandardMaterial({map,vertexColors:true,roughness:.91})
  coat.color.setScalar(255/191)
  return coat
}

// Cross-sections follow the centre line of each anatomical feature. The
// pair of skin weights at a joint is baked here, never updated on the CPU.
export function bodyMesh(){
  const vertices=[],colors=[],uv=[],joints=[],weights=[],faces=[],bones=[]
  const axis=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3()
  const tint=new T.Color()
  const origin=[0,0,0]
  function joint(name,point,parent){
    const bone=new T.Bone()
    bone.name=name
    const base=parent?.point??origin
    bone.position.set(point[0]-base[0],point[1]-base[1],point[2]-base[2])
    if(parent)parent.bone.add(bone)
    bones.push(bone)
    return {bone,point,index:bones.length-1}
  }
  function vertex(x,y,z,color,skin){
    vertices.push(x,y,z)
    uv.push(z+.8*x,1.42*y+.24*z-.23*x)
    tint.set(color)
    colors.push(tint.r,tint.g,tint.b)
    if(Array.isArray(skin)){
      joints.push(skin[0].index,skin[1].index,0,0)
      weights.push(1-skin[2],skin[2],0,0)
    }else{
      joints.push(skin.index,0,0,0)
      weights.push(1,0,0,0)
    }
  }
  function shape(owner,rows,paint,count=10,straight=false){
    let start
    const custom=typeof paint==='function'
    for(let i=0;i<rows.length;i++){
      const [x,y,z,w,h=w,skin=owner]=rows[i]
      const a=rows[Math.max(i-1,0)],b=rows[Math.min(i+1,rows.length-1)]
      if(straight==='down')axis.set(0,-1,0)
      else if(straight)axis.set(0,0,1)
      else axis.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize()
      if(Math.abs(axis.x)>.95)right.set(0,0,1)
      else right.set(1,0,0)
      up.crossVectors(axis,right).normalize()
      right.crossVectors(up,axis)
      start=vertices.length/3
      for(let j=0;j<count;j++){
        const theta=2*PI*j/count,c=cos(theta),s=sin(theta)
        const color=custom?paint(i,s,c,j):paint
        vertex(x+w*c*right.x+h*s*up.x,y+w*c*right.y+h*s*up.y,z+w*c*right.z+h*s*up.z,color,skin)
        if(i){
          const p=start+j,q=start+(j+1)%count
          faces.push(p-count,q-count,p,p,q-count,q)
        }
      }
      if(i===0)for(let j=1;j<count-1;j++)faces.push(start,start+j+1,start+j)
    }
    for(let j=1;j<count-1;j++)faces.push(start,start+j,start+j+1)
  }
  function oval(skin,x,y,z,w,h,d,paint,n=8){
    const rows=[]
    for(let j=0;j<=5;j++){
      const angle=(.5+j)*PI/6
      rows.push([x,y,z-d*cos(angle),w*sin(angle),h*sin(angle)])
    }
    shape(skin,rows,paint,n,true)
  }
  function finish(scale){
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geometry.setAttribute('skinIndex',new T.Uint16BufferAttribute(joints,4))
    geometry.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4))
    geometry.setIndex(faces)
    geometry.computeVertexNormals()
    const mesh=new T.SkinnedMesh(geometry,pelt())
    mesh.castShadow=mesh.receiveShadow=true
    mesh.add(bones[0])
    mesh.bind(new T.Skeleton(bones))
    geometry.addEventListener('dispose',()=>mesh.skeleton.dispose())
    mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),2.55)
    mesh.scale.setScalar(scale)
    return mesh
  }
  return {joint,shape,oval,finish}
}
