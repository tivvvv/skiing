import {lightSurface} from './headlamp.js'

// A struck panel can spring back up between the skier and the chase
// camera. Use the fixed hinge line so the cloth, both rods and the light
// clear together, even when the top of a rod swings downhill.
export const panelGLSL=`
  uniform vec4 racer;
  float panelOpacity(vec2 hinge){
    float passed=hinge.y-racer.z;
    vec2 arm=cameraPosition.xz-racer.xz;
    if(racer.w<.5||passed<=0.||arm.y<2.)return 1.;
    vec2 delta=hinge-racer.xz;
    float side=abs(dot(delta,vec2(arm.y,-arm.x)))/length(arm);
    float overlap=1.-smoothstep(1.6,3.6,side);
    return 1.-overlap*smoothstep(.85,min(6.65,.58*arm.y),passed);
  }
`

// Open a small sightline to the skier as an object passes the chase camera.
// This affects only the colour pass. The bent rods still cast their shadows.
export const visibilityGLSL=`
  vec3 target=-(viewMatrix*vec4(racer.xyz,1.)).xyz;
  float visibility=target.z>1.?smoothstep(2.,4.1,vViewPosition.z):smoothstep(.55,1.85,vViewPosition.z);
  if(racer.w<-.5)visibility*=smoothstep(3.9,5.2,length(vViewPosition-target));
  if(target.z>1.&&vViewPosition.z<target.z+.65){
    float scale=vViewPosition.z/target.z;
    vec2 offset=vViewPosition.xy/max(.05,scale)-target.xy;
    float clear=smoothstep(.69,1.17,length(offset*vec2(1.,.64)));
    visibility*=mix(clear,1.,smoothstep(-.25,.65,vViewPosition.z-target.z));
  }
`

export function sightline(material,focus,night,beam){
  material.transparent=true
  material.depthWrite=!material.map
  material.onBeforeCompile=shader=>{
    shader.uniforms.racer=focus
    lightSurface(shader,beam)
    shader.uniforms.night=night
    const panel='varying float panelAlpha;\n'
    shader.vertexShader=panelGLSL+panel+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          // Individual boundary stakes have no panel.
          panelAlpha=1.;
        #else
          panelAlpha=panelOpacity(modelMatrix[3].xz);
        #endif`)
    shader.fragmentShader=panel+'uniform vec4 racer;uniform float night;\n'+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        ${visibilityGLSL}
        visibility*=panelAlpha;
        if(visibility<.01)discard;
        diffuseColor.a*=visibility;`)
      .replace('#include <map_fragment>',`
        #ifdef TWO_PRINTS
          vec2 uv=gl_FrontFacing?vMapUv:vec2(1.-vMapUv.x,vMapUv.y);
          diffuseColor*=texture2D(map,uv);
        #else
          #include <map_fragment>
        #endif
        #ifdef TAKEOFF
          // The reflective arrows also face uphill in the shade.
          totalEmissiveRadiance+=.58*diffuseColor.rgb;
        #elif defined(GATE)
          totalEmissiveRadiance+=.32*diffuseColor.rgb;
        #elif defined(USE_MAP)
          totalEmissiveRadiance+=.2*diffuseColor.rgb;
        #endif`)
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        // Reflective print on the opening and sleeves on the poles.
        #ifdef GATE
          float tape=.40+.19*smoothstep(12.,54.,vViewPosition.z);
        #elif defined(USE_MAP)
          float tape=.31+.14*smoothstep(.45,.92,diffuseColor.g);
        #else
          float tape=.094+.53*smoothstep(.59,.91,diffuseColor.g);
        #endif
        totalEmissiveRadiance+=diffuseColor.rgb*(tape*night);`)
  }
}
