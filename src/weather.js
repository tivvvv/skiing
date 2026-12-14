import * as T from 'three'
import {random} from './world.js'

// Integrate the prevailing crosswind analytically. The shader uses the
// derivative for shutter trails, so a gust changes both position and streak.
export function crosswind(t,offset,wind){
  const a=.53*t,b=1.27*t+.58,c=.41*t-1.6
  offset.set(2.4*t+2.36*Math.sin(a)+.54*Math.sin(b),0,.58*t+1.64*Math.sin(c))
  wind.set(2.4+2.36*.53*Math.cos(a)+.54*1.27*Math.cos(b),0,.58+1.64*.41*Math.cos(c))
}

// Three overlapping volumes share a single draw. Near flakes are sparse,
// soft and quick to pass. Fine, slow-moving snow fills the distant air.
export function flakes(scene){
  const rng=random(130),geom=new T.BufferGeometry()
  const count=18400
  const xyz=new Float32Array(count*3),seed=new Float32Array(count*3)
  for(let i=0;i<count;i++){
    const span=i<2350?12.7:i<10400?31.6:82
    const j=i*3
    xyz[j]=rng()*span;xyz[j+1]=rng()*span;xyz[j+2]=rng()*span
    seed[j]=span;seed[j+1]=rng();seed[j+2]=rng()
  }
  geom.setAttribute('position',new T.BufferAttribute(xyz,3))
  geom.setAttribute('seed',new T.BufferAttribute(seed,3))
  const motion=new T.Vector3(),last=new T.Vector3(),velocity=new T.Vector3()
  const spin=new T.Vector3(),offset=new T.Vector3(),wind=new T.Vector3()
  const uniforms={t:{value:0},res:{value:860},motion:{value:motion},
    spin:{value:spin},offset:{value:offset},wind:{value:wind}}
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      attribute vec3 seed;
      varying vec4 shape;
      varying vec3 light;
      uniform float t,res;
      uniform vec3 motion,spin,offset,wind;
      void main(){
        float span=seed.x,size=seed.y,phase=seed.z*6.283;
        float fall=.67+.85*size+.31*seed.z;
        float rate=1.93+seed.z*1.38, flutter=rate*t+phase;
        vec2 wobble=vec2(sin(flutter),cos(flutter));
        vec3 p=position+offset+vec3(.16*wobble.x,.094*wobble.y-fall*t,.1*wobble.y);
        // Bias the repeating cell slightly ahead of the lens. This moves
        // its hidden seam, never a visible grain, when the skier turns.
        vec3 front=-vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
        vec3 shift=.073*span*front;
        vec3 rel=mod(p-cameraPosition-shift+.5*span,span)-.5*span;
        // Fade at the original cell boundary, before bending the wind field.
        vec3 cell=abs(rel);
        float edge=max(cell.x,max(cell.y,cell.z));
        float fade=1.-smoothstep(.35,.5,mix(length(rel),edge,.4)/span);
        gl_Position=vec4(2.,2.,2.,1.);
        gl_PointSize=1.;
        if(fade<=0.)return;
        rel+=shift;

        // Neighbouring grains ride the same rolling curls of wind. Their
        // wave phase is anchored to the slope, never to the moving camera.
        vec3 world=cameraPosition+rel;
        vec2 wave=vec2(.18*world.y-.26*world.z+.78*t,
                       .23*world.x+.19*world.z-.32*t);
        vec2 s=sin(wave),c=cos(wave);
        rel+=vec3(.62*s.x,.32*c.y,.36*s.y);
        vec3 view=mat3(viewMatrix)*rel;
        float d=length(rel);
        if(view.z>-.58||d<1.07)return;
        gl_Position=projectionMatrix*vec4(view,1.);
        vec2 uv=gl_Position.xy/gl_Position.w;
        if(max(abs(uv.x),abs(uv.y))>1.1)return;
        vec3 air=wind+vec3(.16*wobble.y,-.094*wobble.x,-.1*wobble.x)*rate;
        air.y-=fall;
        vec2 curl=vec2(.18*air.y-.26*air.z+.78,.23*air.x+.19*air.z-.32);
        air+=vec3(.62*c.x*curl.x,-.32*s.y*curl.y,.36*c.y*curl.y);

        // Image velocity from the relative translation, camera turn and
        // perspective expansion. Limit shutter length on fast traverses.
        vec3 v=mat3(viewMatrix)*(air-motion-cross(spin,rel));
        vec2 drift=v.xy+view.xy*(v.z/-view.z);
        float pixels=.5*res*projectionMatrix[1][1]/-view.z;
        float speed=length(drift);
        float blur=1.-smoothstep(1.5,5.2,d);
        float grain=pixels*(.012+.031*size*size+.00039*span);
        float width=clamp(grain+blur*2.5,max(1.68,res*.0029),max(4.,res*.014));
        float shutter=(.44+.88*seed.z)*mix(.0138,.0043,smoothstep(1.4,17.,speed));
        float trail=min(4.85,speed*pixels*shutter/width);
        trail=min(trail,max(0.,min(72.,res*.036)/width-1.));
        gl_PointSize=width*(1.+trail);
        shape=vec4(speed>.001?drift/speed:vec2(0.,1.),trail,blur);
        // Let occasional broad, out-of-focus flakes pass the edges of
        // the lens without masking the rider or the flag ahead.
        float peripheral=smoothstep(.15,.78,length(uv));
        fade*=smoothstep(.047,.16,d/span)*smoothstep(1.07,2.95,d)*(1.-blur*(.75-.3*peripheral));
        float wide=1.-smoothstep(.94,1.33,projectionMatrix[1][1]);
        fade*=1.-(.16+.23*wide)*(1.-peripheral);
        float cloud=.96+.16*c.x+.12*s.y;
        float energy=(.85+.15*size)*(.96+.13*wobble.y)/(1.+.108*trail);
        light=vec3(min(1.,fade*cloud*energy),phase,flutter);
      }`,
    fragmentShader:`
      varying vec4 shape;
      varying vec3 light;
      void main(){
        vec2 p=(gl_PointCoord*2.-1.)*vec2(1.,-1.);
        vec2 q=vec2(dot(p,shape.xy),dot(p,vec2(-shape.y,shape.x)));
        // A short swept crystal, thinning and losing light towards its
        // tail. Soften the irregular rim as it goes out of focus.
        float trail=shape.z;
        float head=.28*smoothstep(.1,2.3,trail);
        float x=(q.x-head)/(1.-head*sign(q.x-head));
        float y=q.y*(1.+trail)*(1.-head*q.x);
        float rim=sin(q.x*8.+light.y)*cos(5.*y+light.z);
        float r=length(vec2(x,y))+.13*rim*(1.-shape.w);
        float alpha=1.-smoothstep(.28*(1.-shape.w),1.,r);
        alpha*=1.-head*(1.-q.x);
        vec3 ice=mix(vec3(.82,.88,.95),vec3(1.),1.-smoothstep(.44,1.,r));
        gl_FragColor=vec4(ice,alpha*light.x);
      }`
  })
  const snow=new T.Points(geom,material)
  snow.visible=false;snow.frustumCulled=false;snow.renderOrder=5
  scene.add(snow)

  // Camera orientation is available once Three has updated its matrices.
  const rotation=new T.Quaternion(),previous=new T.Quaternion()
  let rendered=-Infinity
  snow.onBeforeRender=(_renderer,_scene,camera)=>{
    const t=uniforms.t.value,dt=t-rendered
    if(dt===0)return
    rendered=t
    rotation.setFromRotationMatrix(camera.matrixWorld)
    if(dt>0&&dt<=.15){
      // The short arc of current * inverse(previous), in world space.
      previous.invert().premultiply(rotation)
      const scale=(previous.w<0?-2:2)/dt
      velocity.set(previous.x,previous.y,previous.z).multiplyScalar(scale)
      if(velocity.lengthSq()>16)spin.set(0,0,0)
      else spin.lerp(velocity,1-Math.exp(-dt*22))
    }else spin.set(0,0,0)
    previous.copy(rotation)
  }
  return (active,t,res,eye)=>{
    if(!active){snow.visible=false;return}
    const dt=t-uniforms.t.value
    // A camera cut or a restart is not a gust across the lens.
    let cut=!snow.visible||dt<=0||dt>.15
    if(!cut){
      velocity.subVectors(eye,last).divideScalar(dt)
      cut=velocity.lengthSq()>65*65
    }
    if(cut){
      motion.set(0,0,0);spin.set(0,0,0);rendered=-Infinity
    }else motion.lerp(velocity,1-Math.exp(-dt*18))
    // Keep foreground grains, thinning the distant volume at phone sizes.
    geom.setDrawRange(0,Math.min(count,8000+12*res))
    snow.visible=true
    last.copy(eye)
    crosswind(t,offset,wind)
    uniforms.t.value=t;uniforms.res.value=res
  }
}
