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
export function flakes(scene,sun){
  const rng=random(130),geom=new T.BufferGeometry()
  const count=18400
  const xyz=new Float32Array(count*3),seed=new Float32Array(count*3)
  for(let i=0;i<count;i++){
    // Each short prefix contains all three depths. Fair weather can use
    // just the first part of the buffer without losing the distant layer.
    const layer=i%8
    const span=i>=12400?82:layer<2?12.7:layer<7?31.6:82
    const j=i*3
    xyz[j]=rng()*span;xyz[j+1]=rng()*span;xyz[j+2]=rng()*span
    seed[j]=span;seed[j+1]=rng();seed[j+2]=rng()
  }
  geom.setAttribute('position',new T.BufferAttribute(xyz,3))
  geom.setAttribute('seed',new T.BufferAttribute(seed,3))
  const motion=new T.Vector3(),last=new T.Vector3(),velocity=new T.Vector3()
  const spin=new T.Vector3(),offset=new T.Vector3(),wind=new T.Vector3()
  const uniforms={t:{value:0},res:{value:860},motion:{value:motion},
    sun,weather:{value:-1},shelter:{value:0},
    spin:{value:spin},offset:{value:offset},wind:{value:wind}}
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      attribute vec3 seed;
      varying vec4 shape;
      varying vec4 light;
      varying vec2 litSide;
      uniform float t,res,weather,shelter;
      uniform vec3 motion,spin,offset,wind,sun;
      void main(){
        float span=seed.x,size=seed.y,phase=seed.z*6.283;
        bool storm=weather==2.;
        float fall=(.67+.85*size+.31*seed.z)*(storm?1.:.65);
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
        float grain=pixels*(.016+.045*size*size+.00055*span);
        float width=clamp(grain+blur*res*.009,max(2.,res*.0039),max(5.,res*.026));
        float shutter=(.46+.75*seed.z)*mix(.011,.0036,smoothstep(1.4,17.,speed));
        float trail=min(2.8,speed*pixels*shutter/width);
        trail=min(trail,max(0.,min(72.,res*.036)/width-1.));
        gl_PointSize=width*(1.+trail);
        shape=vec4(speed>.001?drift/speed:vec2(0.,1.),trail,blur);
        // Let occasional broad, out-of-focus flakes pass the edges of
        // the lens without masking the rider or the flag ahead.
        float peripheral=smoothstep(.15,.78,length(uv));
        fade*=smoothstep(.047,.16,d/span)*smoothstep(1.07,2.95,d)*(1.-blur*(.76-.42*peripheral));
        float wide=1.-smoothstep(.94,1.33,projectionMatrix[1][1]);
        fade*=1.-(.24+.26*wide)*(1.-peripheral);
        float cloud=1.+.25*c.x+.15*s.y;
        float energy=(.86+.22*size)*(.99+.14*wobble.y)/(1.+.081*trail);

        // Project the key light onto the moving flake. A tumbling facet
        // briefly catches sunlight, brightest when looking into the sun.
        vec2 key=storm?vec2(-.24,.97):(mat3(viewMatrix)*sun).xy;
        litSide=vec2(dot(key,shape.xy),dot(key,vec2(-shape.y,shape.x)));
        float facing=max(0.,dot(rel,sun)/d);
        float flash=pow(max(0.,cos(flutter+phase+1.8*facing)),8.);
        float shine=storm?0.:(1.-shelter)*(.12+.88*flash)*(.61+.39*facing);
        light=vec4(min(1.,fade*cloud*energy*(storm?1.04:.9+.5*shine)),phase,flutter,shine);
      }`,
    fragmentShader:`
      varying vec4 shape;
      varying vec4 light;
      varying vec2 litSide;
      uniform float weather;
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
        float focus=1.-shape.w;
        float r=length(vec2(x,y))+.12*rim*focus;
        float alpha=1.-smoothstep(.35*focus,1.,r);
        alpha*=1.-head*(1.-q.x);
        // The sunlit face reads against trees, the cool underside against
        // snow. Keep both within the silhouette, softening at close focus.
        float tilt=dot(litSide,vec2(x,y))+.08*rim;
        float facet=.54-r+.55*tilt+.18*sin(light.z)+.29*light.w;
        float shade=1.-smoothstep(-.36,.26,facet);
        vec3 frost=weather==1.?vec3(1.,.86,.65):vec3(1.);
        vec3 ice=mix(frost,vec3(.18,.3,.48),shade*(.64+.36*focus));
        gl_FragColor=vec4(ice,alpha*light.x);
        #include <colorspace_fragment>
      }`
  })
  const snow=new T.Points(geom,material)
  snow.visible=false;snow.frustumCulled=false;snow.renderOrder=5
  scene.add(snow)

  // Camera orientation is available once Three has updated its matrices.
  const rotation=new T.Quaternion(),previous=new T.Quaternion()
  let rendered=-Infinity,liveTime=-Infinity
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
  return (weather,t,res,eye,shelter=0,photo=false)=>{
    // On clear nights the headlamp already lights airborne ice crystals.
    if(weather===3){snow.visible=false;return}
    const dt=t-liveTime
    // Scrubbing and aperture samples must not depend on the previous lens.
    let cut=photo||!snow.visible||weather!==uniforms.weather.value||dt<=0||dt>.15
    if(!cut){
      velocity.subVectors(eye,last).divideScalar(dt)
      cut=velocity.lengthSq()>65*65
    }
    if(cut){
      motion.set(0,0,0);spin.set(0,0,0);rendered=-Infinity
    }else motion.lerp(velocity,1-Math.exp(-dt*18))
    // As the buffer shrinks, trim the far-only tail before the mixed layers.
    const storm=weather===2
    geom.setDrawRange(0,storm?Math.min(count,8000+12*res):weather===0?4400:3000)
    snow.visible=true
    liveTime=photo?-Infinity:t
    last.copy(eye)
    crosswind(t,offset,wind)
    if(!storm){
      offset.multiplyScalar(.64)
      wind.multiplyScalar(.64)
    }
    uniforms.weather.value=weather;uniforms.shelter.value=shelter
    uniforms.t.value=t;uniforms.res.value=res
  }
}
