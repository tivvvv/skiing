// In overcast light the edges soften rapidly as an object rises off the
// ground. Use the stored shadow depths to infer the distance to the caster.
export const snowShadows=`
  float snowShadow(){
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      if(weather==0.)return getShadowMask();
      vec3 s=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;
      float rim=max(abs(s.x-.5),abs(s.y-.5));
      if(rim>=.5||s.z>1.||!receiveShadow)return 1.;
      DirectionalLightShadow settings=directionalLightShadows[0];
      s.z+=settings.shadowBias;
      vec2 texel=1./settings.shadowMapSize;
      float count=0.,sum=0.;
      bool storm=weather==2.,moon=weather==3.;
      // Overlapping samples keep narrow shadows from falling between taps.
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec2 uv=s.xy+vec2(float(x),float(y))*texel*(storm?2.45:1.6);
        float gap=s.z-unpackRGBAToDepth(texture2D(directionalShadowMap[0],uv));
        count+=step(.00001,gap);
        sum+=max(gap,0.);
      }
      if(count<.5)return 1.;
      float gap=sum/count;
      float radius=storm?1.46+min(3.45,499.*gap):
        moon?1.46+min(1.31,123.*gap):.93+min(2.24,68.*gap);
      // Penumbra grows with the gap to the casting object.
      // Interleaved gradient noise rotates a Vogel disc per pixel. No
      // temporal jitter or extra render target is needed.
      float phi=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      vec2 spiral=vec2(cos(phi),sin(phi));
      float lit=0.;
      for(int i=0;i<24;i++){
        vec2 uv=s.xy+spiral*sqrt((float(i)+.5)/24.)*radius*texel;
        lit+=texture2DCompare(directionalShadowMap[0],uv,s.z);
        spiral=mat2(-.737369,.67549,-.67549,-.737369)*spiral;
      }
      float strength=settings.shadowIntensity*(1.-smoothstep(.443,.5,rim));
      // Let the polar sky fill the long shadows from roofs and treetops,
      // while preserving the darker contact patch under the boots.
      if(moon)strength*=1.-.47*smoothstep(.006,.024,sum/count);
      return 1.-strength*(1.-lit/24.);
    #else
      return 1.;
    #endif
  }
`

// Ground shading in linear colour. The basis is fixed in world coordinates;
// the snow ripples and tiny ice facets must stay put when the view changes.
export const snowFragment=`
  vec2 q=skiP.xz;
  float dist=length(skiP-cameraPosition);
  vec3 ray=normalize(skiP-cameraPosition);
  vec3 L=lightDir;
  vec4 dune=grit(q*.21);
  vec4 flake=grit(q*1.41);
  vec4 rind=grit(q*vec2(7.,2.5)+flake.rg*.8);
  vec4 tiny=grit(q*vec2(52.,33.));
  float rough=max(isBasin,smoothstep(.71,1.04,abs(trail.x)/trail.y+dune.z*.14+flake.w*.018));
  float farShade=1.-smoothstep(22.,65.,dist);

  // Groomer comb teeth and a broader, shallow seam between adjacent passes.
  // Filter the seam as well as the fine grooves at grazing view angles.
  float drag=trail.x*.875+q.x*.125;
  float ridge=drag*91.1+.64*dune.y;
  float hatch=(.21*cos(ridge*2.)+.79*sin(ridge))*(1.-smoothstep(.76,3.6,fwidth(ridge)));
  float lane=fract(drag*.23);
  float gap=abs(lane-.5);
  float tracks=smoothstep(.473,.499,gap)*(1.-smoothstep(.06,.38,fwidth(drag)));
  float corduroy=(.068*hatch-.084*tracks+.042*smoothstep(.48,.491,gap)*(1.-tracks)
    +sin(drag*5.6+.06*flake.x)*.016+sin(drag*19.4)*.014)*farShade*(1.-rough);

  // Long, swept banks, small lee lips and patches of grain. Rotate the
  // gradients back into ground space before applying the light direction.
  mat2 windFrame=mat2(.788,-.616,.616,.788);
  vec2 scour=windFrame*q;
  vec4 w=grit(q*.051);
  vec4 bank=texture2D(reliefMap,scour*.026+w.xy*.037)-.5;
  vec4 lip=texture2D(reliefMap,scour*.174+bank.ba*.054+dune.xy*.14)-.5;
  // A single pixel can cover metres of snow near the horizon. Filter the
  // tilted facets before the narrow reflection lobe magnifies their slope.
  vec2 snowDx=dFdx(q),snowDy=dFdy(q);
  float facetWidth=max(length(snowDx),length(snowDy));
  float coarse=smoothstep(.063,.424,facetWidth);
  float broad=smoothstep(.41,1.89,facetWidth);
  lip*=1.-coarse;
  rind*=1.-smoothstep(.06,.28,facetWidth);
  tiny*=1.-smoothstep(.029,.104,facetWidth);
  flake*=1.-broad;
  bank.rg*=1.-.64*broad;
  float pack=smoothstep(-.34,.32,w.r+.26*dune.g);
  vec2 rip=(.074+.089*rough)*dune.xy+(.061+.048*rough)*flake.xy+.084*rind.xy+.095*tiny.xy;
  rip+=((bank.rg*.84+lip.rg*.38)*windFrame)*(.13+rough*(.51+.47*pack));
  rip.x+=(1.-rough)*(.055*hatch+.067*tracks);
  vec3 N=normalize(skiN+vec3(rip.x,0.,rip.y));
  // IMPRINT_NORMAL
  #ifdef VALLEY
    // Shallow, wind-scoured patches hold sharper crests. Softer deposits
    // veil the relief. Read the same depth as the ski's planing model.
    float crust=1.-smoothstep(.29,.72,looseSnow);
    float exposed=(.47+.68*crust)*(.92+.72*w.b)*(weather==3.?.68:1.);
    float scoured=exposed*(1.-smoothstep(33.,87.,dist))*smoothstep(.57,.84,skiN.y);
    mat2 direction=mat2(.933,-.36,.36,.933);
    vec2 scale=vec2(1./32.,1./23.);
    vec2 windUV=(direction*q+2.6*w.xy+.38*bank.ba)*scale;
    vec4 wave=texture2D(drifts,windUV,.41);
    #ifdef NEAR_SLOPE
      // Resolve the leading face at grazing angles without pushing the
      // whole slope into the running surfaces of the board and skis.
      vec2 eyeStep=-(direction*ray.xz)*scale*(.137*scoured*farShade*skiN.y/max(.47,dot(-ray,skiN)));
      windUV+=eyeStep*(wave.b-.13);
      wave=texture2D(drifts,windUV,.49);
    #endif
    scoured*=1.-smoothstep(.024,.24,printDepth+printRim);
    vec4 slivers=texture2D(drifts,scour*scale*2.17+.26*w.xy+.026*bank.xy,.68);
    vec2 facetSlope=(wave.rg-.502)*direction+.34*(slivers.rg-.502)*windFrame;
    vec2 raise=facetSlope*scoured*.84*(1.-smoothstep(.021,.174,facetWidth)*.82);
    N=normalize(N+vec3(raise.x,0.,raise.y));
    scoured*=1.-.87*smoothstep(.063,.264,facetWidth);
    float crestShade=(wave.a-.502+.38*(slivers.a-.502))*scoured;
    // Sample towards the light for a narrow cast shadow under the brow.
    vec2 lightStep=(direction*L.xz)*scale*.35;
    float nearRim=.2*(texture2D(drifts,windUV+lightStep,.49).b-wave.b);
    float falloff=.35*max(.0,dot(skiN,L))/max(.5,skiN.y);
    float lee=smoothstep(-.014,.062,nearRim*scoured-.74*falloff)*scoured;
    float deposition=(wave.b+.45*slivers.b-.13)*scoured;
  #endif

  // Broad variation of direct sunlight under broken cloud, independent of
  // the repeating terrain strips. Diffuse sky light keeps shaded snow blue.
  vec2 slowWind=q-vec2(1.15,.41)*skiTime;
  vec4 high=grit(slowWind*.007+vec2(9.41,3.6));
  vec4 low=grit(slowWind*.019+high.rb*.8);
  float cloud=smoothstep(-.19,.165,high.g+.49*low.a+.17*w.g-.015);
  float vis=mix(.08+.92*cloud,.66+.34*cloud,1.-rough*.87);
  vec2 coverUV=(vec2(q.x,-q.y+96.)/(1.+3.*isBasin)+vec2(.5*size.x,0.))/size;
  vec4 coverMap=texture2D(canopy,coverUV);
  float blocked=weather==1.?coverMap.b:weather==3.?coverMap.a:coverMap.g;
  #ifdef VALLEY
    blocked*=weather==2.?.26:.93;
  #elif defined(USE_SHADOWMAP)
    blocked*=smoothstep(17.,44.,dist);
  #endif
  #ifdef ICEFALL
    vec2 cliffUV=(vec2(q.x,96.-q.y)*.25+vec2(.5*cliffSize.x,0.))/cliffSize;
    vec4 wall=texture2D(cliffMap,cliffUV);
    float shadow=weather==1.?wall.b:weather==3.?wall.a:wall.g;
    blocked=max(blocked,shadow*(weather==2.?.26:.93));
    coverMap.r=max(coverMap.r,wall.r);
  #endif
  float shade=min(snowShadow(),1.-blocked);
  float incidence=dot(N,L);
  float normalSun=max(0.,incidence);
  float slope=clamp((1.35+.45*isBasin)*normalSun+.05,0.,1.12);
  float openLight=(1.-.125*rough)*(.966+.095*dune.a);
  float indirect=openLight*(.67+.34*N.y)*(.97+.18*(N.x*.59+N.z*.46));
  float direct=shade*vis*slope;
  vec3 ambient=vec3(.215,.354,.59)*indirect;
  vec3 sun=vec3(.612,.468,.302);
  if(weather==1.){
    ambient=vec3(.169,.187,.377)*indirect;
    sun=vec3(.811,.451,.238);
    direct=shade*vis*clamp(normalSun*1.32,.0,1.);
  }else if(weather==2.){
    ambient=vec3(.399,.499,.644)*indirect*(.91+.18*cloud);
    sun=vec3(.245,.229,.204);
    direct=shade*slope*(.61+.39*cloud);
  }else if(weather==3.){
    // Cool moonlight and a broader green sky return on the opposite slopes.
    float north=smoothstep(-.32,.51,-N.x+.59*high.g+.37*low.r);
    ambient=(vec3(.017,.032,.095)+north*vec3(.001,.049,.022))*indirect;
    sun=vec3(.149,.241,.365);
    direct=shade*mix(.71,1.,vis)*clamp(normalSun*1.62+.063,.0,1.);
  }
  #ifdef VALLEY
    // Sky return under the thin lips remains cool even in full shade.
    ambient*=1.+vec3(2.61,2.16,1.56)*crestShade+.254*deposition;
    direct*=1.+1.34*crestShade-.34*lee;
  #endif
  vec3 result=ambient+sun*direct;
  #ifdef LAMPLIGHT
    if(weather==3.)result+=vec3(.94,.435,.135)*texture2D(lamplight,vec2(q.x/192.+.5,coverUV.y)).r;
  #endif
  if(weather==3.){
    float beam=beamAt(skiP);
    if(beam>0.){
      // Let the fine ridges and the walls of a ski cut catch the light
      // separately. A little scattered light reaches the lee side.
      vec3 toLamp=normalize(lampOrigin-skiP);
      float facing=max(0.,dot(N,toLamp));
      float returnLight=.17+.96*facing/(.31+facing);
      result+=beam*vec3(.76,.646,.47)*returnLight;
    }
  }
  float fine=dot(tiny.rgb,vec3(.12,.076,.166))+.043*rind.a+.042*flake.z;
  float relief=rough*(bank.b*.212+lip.b*.129+lip.a*.061+.025*pack);
  result*=.937+fine+corduroy+relief+.083*smoothstep(-.4,.4,flake.w+rind.a*.4);

  // Grazing sheen from the snow crust, with finer ice catching the key light.
  float spec=max(dot(reflect(ray,N),L),0.);
  float scatter=pow(max(dot(ray,L),0.),7.);
  float facet=1.-smoothstep(.019,.23,facetWidth);
  float mantle=pow(spec,11.)*(.16-.05*rough)+pow(spec,56.)*.095*facet;
  float glint=0.;
  if(facetWidth<.055&&farShade>0.){
    // Integrate the area covered by a pixel and a short length of travel.
    // Keep the narrow transverse footprint so points become tiny streaks
    // along the line of travel without blurring grain, corduroy or ski tracks.
    vec2 along=grainTravel.xy,across=vec2(-along.y,along.x);
    mat2 axes=mat2(across,along);
    vec2 grainDx=snowDx*axes,grainDy=snowDy*axes;
    float travel=min(grainTravel.z,dist*grainTravel.w);
    vec2 shutterSize=sqrt(grainDx*grainDx+grainDy*grainDy+vec2(0.,travel*travel));
    const float crystalScale=1./2.56;
    vec2 crystalUV=q*crystalScale+.033*flake.xy;
    vec4 ice=textureGrad(iceGrains,crystalUV,across*shutterSize.x*crystalScale,along*shutterSize.y*crystalScale);
    // Each channel catches light in a different direction, around the
    // local normal of the wind ripple or the wall of a fresh ski cut.
    vec3 halfRay=normalize(L-ray+vec3(0.,.0001,0.));
    vec3 delta=halfRay-N;
    vec4 lobe=exp2(6.1*vec4(delta.x,-delta.x,delta.z,-delta.z)-9.*(dot(delta,delta)+.115));
    // Sheltered pockets of powder catch less light than the hard ridges.
    float crustLight=smoothstep(-.31,.31,.81*rind.b+.84*lip.b+.39*flake.g+.12*bank.a);
    float grainCover=(.35+.88*crustLight)*(1.-smoothstep(.008,.055,facetWidth));
    float sparkle=dot(ice,(weather==0.?.36:.17)+1.09*lobe)*grainCover;
    // Soften isolated flashes when a close lens resolves a whole flake.
    glint=sparkle/(1.+2.*sparkle);
  }
  float frost=glint*farShade*facet*(.63+2.22*spec);
  if(weather==3.){
    // The moon sits very low. Its reflection breaks into a path on the
    // small facets facing the camera, widening on the ungroomed banks.
    float silver=spec;
    float shine=.164*pow(silver,17.)+mix(.071*pow(silver,11.),.248*pow(silver,71.),facet);
    float stars=glint*farShade*facet*(.26+2.87*silver*silver);
    result+=vec3(.49,.754,.975)*shade*(stars+.061*scatter+shine*(.82-.117*rough));
  }else{
    result+=shade*mix(.33,1.,vis)*(sun+vec3(.18,.25,.35))*(mantle+.126*scatter+frost);
  }
  if(weather==1.){
    float west=pow(max(dot(normalize(ray.xz),normalize(L.xz)),0.),16.);
    result+=shade*west*vis*vec3(.235,.104,.027)*(.34+.66*spec);
  }

  #ifdef VALLEY
    result*=1.+.134*(.59-crust)*scoured-.103*lee;
  #endif
  #ifdef ICEFALL
    float sheer=smoothstep(39.,71.,abs(trail.x));
  #else
    float sheer=smoothstep(64.,125.,abs(trail.x));
  #endif
  if(sheer>0.){
    // Tilt the bedding planes into the slope. Tri-planar noise keeps
    // the same scale on a vertical wall as on a snow-covered shelf.
    vec3 weight=normalize(skiN*skiN);
    vec3 p=vec3(skiP.x-.19*q.y,skiP.y+.27*q.y-.17*q.x,q.y);
    vec4 mass=mineral(p*vec3(.023,.048,.034),weight);
    vec4 strata=mineral(p*vec3(.096,.28,.124)+mass.xyz*2.4,weight);
    vec4 ledge=mineral(p*vec3(.45,1.18,.44)+strata.zxy*1.73,weight);
    vec4 gritRock=mineral(p*1.15,weight);
    float breakage=.53*mass.x+.41*strata.w+.31*ledge.x+.24*gritRock.z;
    float occlusion=clamp(.8+.38*mass.z+.34*strata.g+.27*ledge.w,.36,1.22);
    #ifdef VALLEY
      vec3 face=normalize(skiN+.36*strata.xyz+.19*ledge.xyz+.092*gritRock.xyz);
      float dark=smoothstep(.31,.54,1.-face.y+breakage);
      float ridgeLight=shade*clamp(dot(face,L)*1.27+.08,0.,1.);
      float grain=clamp(.86+.51*strata.z+.54*ledge.y+.42*gritRock.r,.23,1.53);
      vec3 stone=(ambient*vec3(.36,.295,.25)+sun*ridgeLight*.22)*grain;
      vec3 cover=ambient*(.81+.31*face.y)+sun*ridgeLight*vis;
      vec3 crag=mix(cover,stone,dark)*occlusion;
    #else
      // The cliff faces rise a hundred metres. Expose broken foliation
      // here, with snow collecting on its upward-facing edges.
      vec3 slabN=normalize(cross(dFdx(skiP),dFdy(skiP)));
      vec4 fleck=mineral(p*vec3(2.65,3.21,2.23)+.34*gritRock.zxy,weight);
      vec3 chips=normalize(.72*skiN+.28*slabN+.56*strata.xyz+.55*ledge.xyz+.32*gritRock.xyz+.27*fleck.xyz);
      float firstLight=clamp(dot(chips,L)*1.39+.074,.0,1.);
      float exposed=smoothstep(.18,.48,chips.y+.34*mass.x+.41*strata.w+.38*ledge.z+.26*gritRock.w);
      float crack=smoothstep(.23,.51,abs(.75*strata.g+.5*ledge.b+.32*gritRock.a));
      float granules=clamp(.91+.71*ledge.w+.51*gritRock.g+.46*strata.z+.61*fleck.r-.38*crack,.27,1.5);
      vec3 slate=granules*(ambient*vec3(.34,.30,.284)+sun*vec3(.27,.25,.22)*firstLight*shade);
      vec3 chalk=ambient+sun*shade*vis*firstLight;
      vec3 crag=mix(slate,chalk,exposed)*occlusion;
    #endif
    #ifdef ICEFALL
      // Blue transmission in steep ice, white powder on the upper shelves.
      // Sediment bands follow the bed, independent of the joint direction.
      if(iceDepth>.001){
        vec2 plane=vec2(q.y+.59*q.x,p.y)+.86*mass.rg;
        vec4 fracture=grit(plane*vec2(.42,.089)+.39*strata.yz+.22*ledge.xw);
        vec4 ribbon=grit(plane*vec2(.19,1.4)+.78*mass.xy+.95*fracture.zw);
        float fissure=1.-smoothstep(.01,.067,abs(fracture.x+.12*ledge.z+.08*gritRock.y+.035*fleck.g));
        fissure*=smoothstep(-.22,.21,fracture.y+.41*mass.y+.24*strata.x);
        float band=1.-smoothstep(.03,.097,abs(ribbon.a-.07*ledge.w));
        float glaze=smoothstep(.16,.51,1.-chips.y+breakage*.91);
        vec3 blue=vec3(.34,.693,.826)+.28*strata.r+.34*ledge.r+.11*ribbon.x;
        vec3 translucence=max(blue,vec3(.15,.41,.52))*(ambient+sun*shade*firstLight*.88)+vec3(.04,.14,.15)*ambient;
        vec3 serac=translucence*(1.-.52*fissure+.13*band+.39*fracture.w+.29*gritRock.w+.31*fleck.b);
        vec3 frozen=mix(chalk,serac,glaze);
        crag=mix(crag,frozen*occlusion,smoothstep(.02,.64,iceDepth));
      }
    #endif
    float blend=smoothstep(.08,.32,1.-skiN.y+.18*breakage)*rough*sheer;
    result=mix(result,crag,blend);
  }
  // COURSE_DYE
  // IMPRINT_COLOR
  outgoingLight=result*(1.-coverMap.r*vec3(.92,.78,.65));
  if(weather==2.)outgoingLight=snowfall(outgoingLight,ray,dist,skiTime);
  #include <opaque_fragment>
`
