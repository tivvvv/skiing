import {
  Scene,Mesh,BufferGeometry,BufferAttribute,Vector3,Matrix4,MathUtils,ShaderMaterial,DoubleSide,
  PerspectiveCamera,WebGLRenderTarget,LinearMipmapLinearFilter,SRGBColorSpace
} from 'three'

// At the size of the reflection one in two summit samples is enough.
// Share the vertex buffers and weather uniforms with the main scene.
function ridges(meshes){
  const horizon=new Scene()
  const grids=new Map()
  for(const {geometry,material} of meshes){
    const {widthSegments:w,heightSegments:h}=geometry.parameters
    const stride=w+1,key=w+'x'+h
    if(!grids.has(key)){
      const indices=new Uint16Array(w*h*6/4)
      let k=0
      for(let i=0;i<h;i+=2)for(let j=0;j<w;j+=2){
        const a=i*stride+j,b=a+stride*2
        indices[k++]=a;indices[k++]=b;indices[k++]=a+2
        indices[k++]=b;indices[k++]=b+2;indices[k++]=a+2
      }
      grids.set(key,new BufferAttribute(indices,1))
    }
    const g=new BufferGeometry()
    for(const name of ['position','uv'])g.setAttribute(name,geometry.attributes[name])
    g.setIndex(grids.get(key))
    horizon.add(new Mesh(g,material))
  }
  return horizon
}

// Share the moving vertex buffers with the rider, boats and dock. The
// reflection is soft enough to need only silhouettes and broad colour.
function silhouettes(scene,background,at){
  const site=scene.getObjectByName('lake')?.parent
  const rider=scene.getObjectByName('pelvis')?.parent
  if(!site&&!rider)return
  const material=new ShaderMaterial({
    side:DoubleSide,vertexColors:true,
    uniforms:{origin:{value:at},keyLight:scene.userData.lightDir,weather:scene.userData.skyUniforms.weather},
    vertexShader:`
      uniform vec3 origin,keyLight;
      uniform float weather;
      attribute float finish;
      varying float elevation;
      varying vec3 tint;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        elevation=dot(p.xyz-origin,vec3(0.,1.,-.015));
        float sun=max(.0,dot(normalize(mat3(modelMatrix)*normal),keyLight));
        vec3 light=weather==3.?vec3(.094,.142,.227):weather==1.?vec3(.88,.58,.45):vec3(1.);
        vec3 paint=finish>9.5?vec3(.98,.121,.05):color.rgb;
        tint=paint*light*(.47+.55*sun);
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader:`
      varying float elevation;
      varying vec3 tint;
      void main(){
        if(elevation<0.)discard;
        gl_FragColor=vec4(tint,1.);
        #include <colorspace_fragment>
      }`
  })
  material.defaultAttributeValues.finish=[0]
  const parts=[]
  for(const group of [site,rider])group?.traverse(item=>{
    if(!item.isMesh||!item.geometry.attributes.color)return
    const copy=new Mesh(item.geometry,material)
    copy.matrixAutoUpdate=false
    background.add(copy)
    parts.push([group,item,copy])
  })
  return ()=>{
    for(const [group,item,copy] of parts){
      copy.visible=group.visible&&item.visible&&item.parent.visible
      copy.matrix.copy(item.matrixWorld)
      copy.matrixWorldNeedsUpdate=true
    }
  }
}

// Reflect the lens across the shallow lake plane. Projecting world rays
// works for shifted photo lenses and keeps the horizon fixed through roll.
export function lakeMirror(scene,lake,sky,meshes){
  const uniforms={lakeView:{value:new Matrix4()},lakeSky:{value:null},lakeLight:{value:0}}
  const background=ridges(meshes)
  const dome=new Mesh(sky.geometry,sky.material)
  dome.renderOrder=sky.renderOrder
  background.add(dome)
  const camera=new PerspectiveCamera(),target=new Vector3()
  const up=new Vector3(0,1,-.015).normalize(),at=new Vector3(lake.x,lake.y,-lake.s)
  const before=scene.onBeforeRender
  let image,updateShore
  scene.onBeforeRender=function(renderer,source,lens,buffer){
    before.apply(this,arguments)
    const dist=target.setFromMatrixPosition(lens.matrixWorld).sub(at).length()
    uniforms.lakeLight.value=1-MathUtils.smoothstep(dist,244,394)
    if(!uniforms.lakeLight.value)return
    if(!image){
      image=new WebGLRenderTarget(384,224,{colorSpace:SRGBColorSpace,
        generateMipmaps:true,minFilter:LinearMipmapLinearFilter})
      uniforms.lakeSky.value=image.texture
      updateShore=silhouettes(source,background,at)
    }
    updateShore?.()
    camera.position.copy(target.reflect(up)).add(at)
    dome.position.copy(camera.position)
    camera.up.setFromMatrixColumn(lens.matrixWorld,1).reflect(up)
    target.setFromMatrixColumn(lens.matrixWorld,2).negate().reflect(up).add(camera.position)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    // Guard band for etched normals along the edge of the screen.
    const matrix=camera.projectionMatrix.copy(lens.projectionMatrix)
    matrix.elements[0]*=.8
    matrix.elements[5]*=.8
    matrix.elements[8]=matrix.elements[9]=0
    camera.projectionMatrixInverse.copy(matrix).invert()
    uniforms.lakeView.value.multiplyMatrices(matrix,camera.matrixWorldInverse)
    const face=renderer.getActiveCubeFace(),level=renderer.getActiveMipmapLevel()
    try{
      renderer.setRenderTarget(image)
      renderer.render(background,camera)
    }finally{
      renderer.setRenderTarget(buffer,face,level)
    }
  }
  return uniforms
}
