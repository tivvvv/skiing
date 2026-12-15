import {Vector3,Vector4,InstancedBufferGeometry,PlaneGeometry,ShaderMaterial,AdditiveBlending,Mesh} from 'three'
import {clamp,smooth} from './world.js'

export function createBeam(){
  return {lampOrigin:{value:new Vector3()},lampAxis:{value:new Vector4(0,0,-1,0)}}
}

// A narrow central reflector and a frosted, wider spill lens. Keep the
// beam fixed to the athlete when the replay camera moves around a turn.
export const beamGLSL=`
  uniform vec3 lampOrigin;
  uniform vec4 lampAxis;
  float beamAt(vec3 point){
    vec3 d=point-lampOrigin;
    float r2=dot(d,d);
    float a=dot(d,lampAxis.xyz);
    if(lampAxis.w<=0.||a<=0.||r2>1600.)return 0.;
    float side=max(0.,r2-a*a);
    float ratio=side/(.088+a*a);
    float mainLobe=exp2(-16.*ratio);
    float spill=exp2(-2.8*ratio);
    float flux=mainLobe/(1.+.0048*r2)+.48*spill/(1.+.013*r2);
    return lampAxis.w*flux*smoothstep(0.,.53,a)*(1.-smoothstep(729.,1600.,r2));
  }
`

// Reconstruct the point on a branch or a flag from the view position so
// wind, instancing and the flex of a gate all stay in the beam.
export function lightSurface(shader,beam){
  if(!beam)return
  Object.assign(shader.uniforms,beam)
  shader.fragmentShader=beamGLSL+shader.fragmentShader.replace('#include <opaque_fragment>',`
    if(lampAxis.w>0.&&vViewPosition.z<50.){
      vec3 point=cameraPosition-vViewPosition*mat3(viewMatrix);
      float light=beamAt(point);
      if(light>0.){
        vec3 toward=(lampOrigin-point)*transpose(mat3(viewMatrix));
        float incidence=abs(dot(toward,normal))/max(.1,length(toward));
        outgoingLight+=diffuseColor.rgb*vec3(.94,.826,.656)*light*(.25+.75*incidence);
      }
    }
    #include <opaque_fragment>`)
}

// Aim a little ahead of the edges as the skier commits to a turn. Average
// three points on the next slope so a small lip does not whip the light
// from the rider's boots to the horizon. All inputs survive a replay seek.
export function aimBeam(beam,lamp,world,p){
  const axis=beam.lampAxis.value,eye=beam.lampOrigin.value
  if(p.weather!==3){axis.w=0;return}
  lamp.getWorldPosition(eye)
  const speed=smooth(p.speed/35)
  const bearing=p.yaw+.093*p.carve+.055*p.turn*smooth(p.speed/7)
  const range=7.6+7.5*speed+Math.min(p.air,4)*.9
  const dx=Math.sin(bearing)*range,ds=Math.cos(bearing)*range
  const bed=world.pisteBed||world.height
  const y=(bed(p.x+.6*dx,p.s+.6*ds)+2*bed(p.x+dx,p.s+ds)+bed(p.x+1.4*dx,p.s+1.4*ds))*.25
  const dy=clamp(y-eye.y,-range*.99,range*.33)
  const size=Math.hypot(dx,dy,ds)
  axis.set(dx/size,dy/size,-ds/size,.87+.22*speed)
}

// Model the air as overlapping volumes along the beam. Project their
// long axes onto the view plane and conserve brightness as the angle
// changes. Depth testing lets the rider and terrain hide the mist.
export function beamHaze(beam){
  const geometry=new InstancedBufferGeometry().copy(new PlaneGeometry(2,2))
  geometry.instanceCount=7
  const material=new ShaderMaterial({
    uniforms:beam,transparent:true,depthWrite:false,blending:AdditiveBlending,
    vertexShader:`
      uniform vec3 lampOrigin;
      uniform vec4 lampAxis;
      varying vec2 radius;
      varying float amount;
      void main(){
        vec3 eye=lampOrigin-cameraPosition;
        float range=.39*exp2(float(gl_InstanceID)*.82);
        vec3 axis=lampAxis.xyz;
        vec3 center=eye+range*axis;
        float depth=length(center);
        vec3 ray=center/max(.001,depth);
        float cosine=dot(axis,ray);
        vec3 across=cross(ray,axis);
        float span=length(across);
        across=span>.0001?across/span:vec3(1.,0.,0.)*mat3(viewMatrix);
        vec3 along=cross(ray,across);
        float stretch=sqrt(1.+7.8*span*span);
        radius=position.xy*2.65;
        vec3 delta=along*(radius.x*stretch)+across*radius.y;
        vec3 p=center+delta*(.178*range);
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*p,1.);
        float fog=smoothstep(.55,1.5,length(eye))*smoothstep(.14,.69,depth/range);
        amount=fog*lampAxis.w*(.109-.046*cosine)/((1.+.032*range*range)*stretch);
      }`,
    fragmentShader:`
      varying vec2 radius;
      varying float amount;
      void main(){
        float haze=exp2(-1.48*dot(radius,radius));
        gl_FragColor=vec4(vec3(1.,.927,.795),haze*amount);
      }`
  })
  const haze=new Mesh(geometry,material)
  haze.name='Light in the snow'
  haze.frustumCulled=false
  Object.defineProperty(haze,'visible',{get:()=>beam.lampAxis.value.w>0})
  return haze
}
