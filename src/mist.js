// Light scattered by wind-blown snow. Use the same air column for the
// playable hillside and the much more distant DEM. Coordinates in metres.
export const snowfallFog=`
  vec4 flurry(vec2 p){
    vec2 a=fract(p);
    return textureLod(grain,(floor(p)+a*a*(3.-2.*a)+.5)/512.,0.)-.5;
  }
  vec3 snowfall(vec3 sceneColor,vec3 ray,float range,float t){
    float low=1.-smoothstep(-.24,.21,ray.y);
    // A finite bank of falling snow. The high peaks project above most
    // of the suspended crystals but the valley floor nearly disappears.
    float column=1.-exp(-range*.00232);
    float depth=(.961+1.56*low)*column*column;
    float veil=0.;
    // Accumulate broad gusts along the sightline. A rock occludes all
    // sheets behind it. Drift the noise in world space, never on screen.
    for(int i=0;i<4;i++){
      float k=float(i);
      float r=94.+k*(87.+k*49.);
      float through=smoothstep(.48*r,1.25*r,range);
      if(through<=0.)break;
      vec3 p=cameraPosition+ray*r-vec3(2.4,0.,.58)*t;
      vec2 q=vec2(p.x+.37*p.z,p.y-.19*p.x-.48*p.z)*vec2(.012,.019);
      vec4 roll=flurry(q*.76);
      vec4 cloud=flurry(q*2.14+roll.rg*.91);
      vec4 wisp=flurry(q*5.4+cloud.xy*.75);
      float field=roll.z+.54*cloud.w+.261*wisp.r;
      veil+=through*smoothstep(.024,.413,field)*(.19+.149*k);
    }
    depth+=veil*(.79+.52*low);
    vec3 haze=mix(vec3(.55,.67,.79),vec3(.341,.452,.59),smoothstep(.0,.38,ray.y));
    haze+=vec3(.11,.1,.085)*min(veil,1.);
    return mix(sceneColor,haze,1.-exp(-depth));
  }
`
