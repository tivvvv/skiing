import * as T from 'three'
import {evening,solarRadius} from './sunpath.js'

const diameter=96
const sun=new T.Vector3().fromArray(evening).normalize()
const rotation=new T.Quaternion()
const disc=new T.Vector3()

// Project with the actual lens matrix. Photographs can use an off-axis
// frustum and a different drawing-buffer size for the final exposure.
export function projectDisc(camera,width,height,source,origin,frame){
  if(width<diameter||height<diameter)return false
  disc.copy(sun).applyQuaternion(rotation.copy(camera.quaternion).invert())
  if(disc.z>-.19)return false
  const m=camera.projectionMatrix.elements
  const x=(1-m[8]-disc.x*m[0]/disc.z)*.5*width
  const y=(1-m[9]-disc.y*m[5]/disc.z)*.5*height
  const r=.5*solarRadius*height*m[5]/-disc.z
  const edge=Math.min(x,width-x,y,height-y)/r
  if(edge<=-.88)return false
  origin.set(Math.min(width-diameter,Math.max(0,Math.round(x-diameter/2))),
    Math.min(height-diameter,Math.max(0,Math.round(y-diameter/2))))
  frame.set(width,height,origin.x,origin.y)
  source.set(x,y,r,T.MathUtils.smoothstep(edge,-.88,3.7))
  return true
}

// The bright disc is drawn by the sky, behind every opaque and translucent
// object. Copy just its footprint on the GPU to measure how much light gets
// through branches, spray, clouds and the distant skyline in this exposure.
export function glare(scene){
  const map=new T.FramebufferTexture(diameter,diameter)
  map.minFilter=map.magFilter=T.LinearFilter
  const source=new T.Vector4(),frame=new T.Vector4(),origin=new T.Vector2()
  const material=new T.ShaderMaterial({
    uniforms:{solar:{value:map},source:{value:source},frame:{value:frame}},
    depthTest:false,depthWrite:false,transparent:true,blending:T.CustomBlending,
    blendSrc:T.OneMinusDstColorFactor,blendDst:T.OneFactor,
    vertexShader:`
      uniform sampler2D solar;
      uniform vec4 source,frame;
      varying float intensity;
      varying vec2 offset;
      void main(){
        // Average the visible area on a sunflower lattice in the vertex
        // stage. No framebuffer readback and no dependence on past frames.
        vec2 centre=(source.xy-frame.zw)/${diameter}.;
        vec2 turn=vec2(1.,0.);
        float visible=0.;
        for(int i=0;i<48;i++){
          vec2 uv=centre+turn*(min(${diameter/2-4}.,.929*source.z)/${diameter}.)*sqrt((float(i)+.5)/48.);
          vec3 c=textureLod(solar,uv,0.).rgb;
          visible+=smoothstep(.911,.993,min(c.r,min(c.g,c.b)));
          turn=mat2(-.737369,.67549,-.67549,-.737369)*turn;
        }
        intensity=source.w*(visible/48.);
        offset=position.xy*.64;
        vec2 pixel=source.xy+offset*(source.z/${solarRadius});
        gl_Position=vec4(pixel*2./frame.xy-1.,0.,1.);
      }`,
    fragmentShader:`
      varying float intensity;
      varying vec2 offset;
      void main(){
        float r=length(offset);
        float a=atan(offset.y,offset.x+.000001)+.146;
        float blade=abs(sin(6.*a));
        float star=exp(-blade*r*43.)*exp(-r*12.1)*(1.+.34*cos(2.*a));
        float bloom=.69*exp(-40.*r)+.396*exp(-10.*r)+.128*exp(-3.6*r);
        float column=exp(-21.*abs(offset.x)-6.*abs(offset.y));
        float light=intensity*(1.-smoothstep(.38,.64,r));
        vec3 tint=vec3(1.,.564,.268)*(bloom+.2*column)+vec3(1.,.89,.638)*(.564*star);
        gl_FragColor=vec4(tint*light,1.);
      }`
  })
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),material)
  mesh.frustumCulled=false
  mesh.renderOrder=8
  mesh.onBeforeRender=renderer=>renderer.copyFramebufferToTexture(map,origin)
  scene.add(mesh)
  material.addEventListener('dispose',()=>map.dispose())
  return (camera,width,height,enabled)=>{
    mesh.visible=enabled&&projectDisc(camera,width,height,source,origin,frame)
  }
}
