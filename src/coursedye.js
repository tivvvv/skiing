import {gateWidth} from './piste.js'
import {smooth} from './world.js'

// A gate behind a convex roll or takeoff needs a longer approach. Probe
// the sightline to each inner sleeve from an ordinary chase camera.
function approach(world,{x,s,r}){
  const start=world.center(s-65),eye=world.height(start,s-65)+2
  let crest=-2
  for(const pole of [x-r,x+r]){
    const y=world.height(pole,s)+2
    for(let d=10;d<=55;d+=5){
      const terrain=world.height(pole+(start-pole)*d/65,s-d)
      crest=Math.max(crest,terrain-y-(eye-y)*d/65)
    }
  }
  return 30+4*Math.sin(s*.69)+34*smooth((crest+.87)/1.22)
}

// One small table per piste, shared by the near and far snow shaders. Mark
// the actual scoring interval rather than the outer sleeves of each flag.
export function courseDye(material,world){
  const {gates}=world
  if(!gates.length)return
  material.defines={...material.defines,GATE_COUNT:gates.length}
  const data=new Float32Array(gates.length*4)
  gates.forEach((gate,i)=>{
    const {x,s,r}=gate
    data.set([x,x-world.center(s),r,approach(world,gate)],4*i)
  })
  const spacing=gates.length>1?gates[1].s-gates[0].s:world.length
  const layout=new Float32Array([gates[0].s,spacing,gateWidth/2])
  return shader=>{
    shader.uniforms.gateData={value:data}
    shader.uniforms.gateLayout={value:layout}
    shader.fragmentShader=`
      uniform vec4 gateData[GATE_COUNT];
      uniform vec3 gateLayout;
    `+shader.fragmentShader.replace('// COURSE_DYE',spray)
  }
}

// Apply the dye to the snow itself so it follows slope tessellation,
// lighting, fog and carved tracks. Use the same grain as the snow crust.
const spray=`
  // Gates are evenly spaced. Switch to the next gate eight metres past
  // this one, after the short runout of overspray has faded.
  float gateIndex=clamp(ceil((-q.y-gateLayout.x-8.)/gateLayout.y),0.,float(GATE_COUNT-1));
  vec4 gate=gateData[int(gateIndex)];
  float ahead=gateLayout.x+gateLayout.y*gateIndex+q.y;
  vec2 footprint=fwidth(vec2(trail.x,q.y));
  float extent=gate.w;
  if(ahead>-7.&&ahead<extent&&dist<125.){
    // Approach along the curve of the piste, converging on the inner pins.
    float laneX=trail.x-gate.y*(1.-smoothstep(0.,max(46.,extent),ahead));
    float opening=gate.z+smoothstep(.4,34.,ahead)*2.;
    float fade=smoothstep(-6.,.2,ahead)*(1.-smoothstep(extent*.55,extent,ahead));
    float jitter=dune.r*.21+flake.w*.084+rind.b*.05;
    float grain=.6*dune.b+.76*flake.r+.55*rind.b+.46*tiny.b;
    float width=.157+dune.a*.084+flake.r*.042;
    float aa=min(.5,.5*length(vec2(footprint.x,.2*footprint.y)));
    float stroke=abs(abs(laneX)+jitter-opening);
    float wash=(1.-smoothstep(.018,.49+aa,stroke))*.31;
    float dye=(1.-smoothstep(.02,width*1.54+aa,stroke))*.69;
    dye=fade*(wash+dye)*width/(width+.52*aa);
    // The transverse stroke is broken up by the passing edges. Let it
    // settle more densely into the scuffed snow around the hinges.
    float pinX=abs(q.x-gate.x)-gate.z;
    float base=length(vec2(pinX,ahead));
    float stripe=abs(ahead+.31*jitter+.17*dune.g+.13*flake.g);
    float crossAA=min(1.,footprint.y*.5);
    float across=(1.-smoothstep(.0,.44+crossAA,stripe))*(1.-smoothstep(.27,1.6,pinX));
    dye=max(dye,.84*across*.36/(.36+crossAA));
    dye=max(dye,.97*(1.-smoothstep(.12,.79,base+jitter)));
    float reach=1.-smoothstep(76.,125.,dist);
    float hinge=length(vec2(abs(pinX-gateLayout.z)-gateLayout.z,ahead));
    result*=1.-.32*reach*(1.-smoothstep(.05,.39,hinge));
    float amount=reach*clamp(dye*(.65+grain),0.,.86);
    result*=1.-vec3(.99,.77,.074)*amount;
    if(weather==3.){
      vec3 pool=mod(gateIndex,2.)<1.?vec3(.174,.041,.012):vec3(.016,.084,.275);
      result+=pool*reach*exp(-.46*base*base)*(.93+.38*grain);
    }
  }
`
