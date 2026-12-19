// In overcast light the edges soften rapidly as an object rises off the
// ground. Use the stored shadow depths to infer the distance to the caster.
export const snowShadows=`
  float snowShadow(){
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      #ifndef EXPLORE
        if(weather==0.)return getShadowMask();
      #endif
      vec3 s=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;
      float rim=max(abs(s.x-.5),abs(s.y-.5));
      if(rim>=.5||s.z>1.||!receiveShadow)return 1.;
      #ifdef EXPLORE
        // Soften the moving shadow boundary across broad viaduct arches
        // and chalet roofs, especially when seen from the lifts.
        if(weather==0.)return mix(getShadowMask(),1.,smoothstep(.34,.5,rim));
      #endif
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

// A fine white fissure seen through clear ice casts a second, refracted
// outline below it. Fade each hairline by its projected area before it
// becomes smaller than a pixel.
export const frozenLake=`
  uniform vec4 glacialLake;
  uniform sampler2D lakeSky,lakeFrost;
  uniform mat4 lakeView;
  uniform float lakeLight;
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
  #ifdef EXPLORE
    vec2 lakePos=(vec2(q.x,-q.y)-glacialLake.xy)/glacialLake.zw;
    float shore=dot(lakePos,lakePos);
    float lake=1.-smoothstep(.855,1.024,shore+.085*dune.x);
    float margin=trail.y-13.+dune.z*.84+flake.w*.31;
    float rough=max(lake,smoothstep(-1.08,1.46,margin));
    float farShade=1.-smoothstep(21.,51.,dist);
  #else
    float rough=smoothstep(.71,1.04,abs(trail.x)/trail.y+dune.z*.14+flake.w*.018);
    float farShade=1.-smoothstep(22.,65.,dist);
  #endif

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
  #ifdef EXPLORE
    // The windrows follow the blade of the groomer, even on the two
    // outside descents. Interrupt them where the pistes meet the ice.
    float rolled=1.-smoothstep(.14,1.1+facetWidth,abs(margin-.7));
    rolled*=1.-smoothstep(1.8,5.4,facetWidth);
    float windrow=rolled*sign(margin-.7)*sign(trail.x)*(1.-lake);
    rip.x+=windrow*.19;
    float snowPatch=smoothstep(.312,.498,bank.b*.55+.31*w.z+.37*dune.w+.16*lip.w+.195*shore);
    float sheet=lake*(1.-snowPatch);
    rip=mix(rip,.008*bank.rg+.012*dune.xy+.0047*flake.rg+.002*lip.rg,sheet);
  #endif
  vec3 N=normalize(skiN+vec3(rip.x,0.,rip.y));
  // IMPRINT_NORMAL

  // Broad variation of direct sunlight under broken cloud, independent of
  // the repeating terrain strips. Diffuse sky light keeps shaded snow blue.
  vec2 slowWind=q-vec2(1.15,.41)*skiTime;
  vec4 high=grit(slowWind*.007+vec2(9.41,3.6));
  vec4 low=grit(slowWind*.019+high.rb*.8);
  float cloud=smoothstep(-.19,.165,high.g+.49*low.a+.17*w.g-.015);
  float vis=mix(.08+.92*cloud,.66+.34*cloud,1.-rough*.87);
  vec2 coverUV=(vec2(q.x,-q.y+96.)+vec2(.5*size.x,0.))/size;
  vec4 coverMap=texture2D(canopy,coverUV);
  #ifdef EXPLORE
    vec2 border=min(coverUV,1.-coverUV)*size;
    coverMap*=smoothstep(0.,18.,min(border.x,border.y));
  #endif
  float blocked=weather==1.?coverMap.b:weather==3.?coverMap.a:coverMap.g;
  #ifdef USE_SHADOWMAP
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
  float slope=clamp(1.35*normalSun+.05,0.,1.12);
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
  vec3 result=ambient+sun*direct;
  #ifdef LAMPLIGHT
    if(weather==3.)result+=vec3(.94,.435,.135)*texture2D(lamplight,vec2(q.x/192.+.5,coverUV.y)).r;
  #endif
  if(weather==3.){
    float primary=snowBeam(skiP-lampOrigin,lampAxis,N);
    float other=snowBeam(skiP-rivalOrigin,rivalAxis,N);
    // Roll off bright returns when the beams overlap or a flip sweeps
    // the lamp straight down. Preserve the grain even at close range.
    float beam=max(primary,other)+.55*min(primary,other);
    float peak=max(0.,beam-.44);
    beam=min(beam,.44)+peak/(1.+3.3*peak);
    result+=vec3(.76,.646,.47)*beam;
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

  #ifdef EXPLORE
    // On the traverse, the shelf beyond the pistes is still skiable.
    // Save exposed rock for the high banks outside the patrol boundary.
    float sheer=smoothstep(678.,820.,abs(q.x));
    float curbs=rolled*(1.-lake)*(.35+.65*shade);
    result*=1.+curbs*(.045+.065*sign(windrow));
    float clean=(1.-rough)*(1.-smoothstep(190.,510.,dist));
    result*=1.+vec3(.026,.043,.071)*clean;
    if(sheet>.001){
      vec2 pos=q-vec2(glacialLake.x,-glacialLake.y);
      vec3 iceN=normalize(vec3(rip.x,1.,rip.y-.015));
      vec3 refracted=refract(ray,iceN,.762);
      vec2 under=refracted.xz/max(.36,-refracted.y);
      vec2 depthUV=pos+.86*under;
      vec4 deep=textureLod(grain,(depthUV*.105+93.2)/512.,0.)-.5;
      vec4 frostBed=textureLod(reliefMap,windFrame*depthUV*.049+.027*deep.gb,
                              max(0.,log2(max(.01,facetWidth*25.))))-.5;
      float depth=smoothstep(-.36,.29,deep.g+.48*deep.b+.47*frostBed.b+.23*w.b);
      float cracks=0.,below=0.,airPockets=0.;
      if(facetWidth<1.1){
        const float scale=1./54.;
        vec2 p=pos+.83*w.xz+.067*dune.rg+.032*flake.rg;
        vec2 dx=snowDx*scale,dy=snowDy*scale;
        vec2 fissure=p*scale+vec2(.19,.74);
        float crack=textureGrad(lakeFrost,fissure,dx,dy).r;
        vec2 pair=textureGrad(lakeFrost,fissure+(under*(.22+.21*depth)+.053*bank.ba)*scale,dx,dy).rg;
        vec2 fine=textureGrad(lakeFrost,1.93*fissure.yx-.1,1.93*dx.yx,1.93*dy.yx).rg;
        float fade=(1.-smoothstep(.33,1.1,facetWidth))*(.79+.59*w.z);
        cracks=(1.31*crack+.61*fine.r)*fade;
        below=pair.r*fade;
        airPockets=(.98*pair.g+.44*fine.g)*fade;
      }
      // Bubbles and pale deposits sit on separate planes so parallax
      // survives a turn. Snow clings first at pressure seams and shores.
      float bubbles=smoothstep(.22,.39,.76*frostBed.b+.41*frostBed.a+.35*deep.a);
      float haze=smoothstep(.43,1.09,shore+.16*w.y+.13*bank.a);
      float frostwork=smoothstep(.159,.422,.61*lip.b+.44*rind.z+.34*bank.g+.29*tiny.z+.12*dune.b);
      vec3 water=mix(vec3(.008,.156,.257),vec3(.031,.414,.52),depth);
      vec3 ice=result*water*(.88+.27*deep.r+.37*frostBed.a);
      ice+=result*vec3(.31,.57,.68)*(.27*bubbles+.97*below+airPockets);
      vec3 bounce=reflect(ray,iceN);
      vec4 projected=lakeView*vec4(bounce,0.);
      vec2 uv=projected.xy/max(.001,projected.w)*.5+.5;
      float rim=max(abs(uv.x-.5),abs(uv.y-.5));
      float mirrored=lakeLight*(1.-smoothstep(.45,.499,rim));
      vec3 horizon=ambient*vec3(.54,.83,1.)+sun*shade*(.14+.23*cloud);
      if(mirrored>0.){
        float blur=.66+.97*(.5+dune.w)+.67*haze+1.14*frostwork;
        horizon=mix(horizon,textureLod(lakeSky,uv,blur).rgb,mirrored);
      }
      float skim=1.-clamp(dot(-ray,iceN),0.,1.);
      float fresnel=.072+.695*pow(skim,3.);
      float scratch=smoothstep(.003,.078,printDepth+printRim);
      vec3 skyTint=weather==0.?vec3(.53,.81,.84):vec3(.88,.94,.99);
      float gloss=fresnel*(1.-.62*scratch)*(.5+.5*shade);
      ice=mix(ice,horizon*skyTint,gloss);
      ice+=sun*shade*vis*(.28*pow(spec,282.)+.066*pow(spec,39.));
      float lines=clamp(cracks+.18*bubbles+.38*haze+.37*frostwork+.46*scratch,0.,1.);
      result=mix(result,mix(ice,result*vec3(.81,.95,1.055),lines),sheet);
    }
  #elif defined(ICEFALL)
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
    #ifdef ICEFALL
      // The hanging glaciers flow across the valley. Project the joints
      // along each exposed face and let the bedding follow the slope.
      if(iceDepth>.001){
        float side=sign(trail.x);
        vec2 plane=vec2(q.y+.53*side*q.x+.083*skiP.y,skiP.y-.26*q.y+.099*side*q.x);
        vec2 warp=3.4*mass.rg+.51*strata.zy+.088*ledge.xw;
        float span=max(length(dFdx(skiP)),length(dFdy(skiP)));
        float fineIce=1.-smoothstep(.073,.47,span);
        vec4 fault=texture2D(iceWall,(plane+warp)/vec2(94.,128.),.98-.43*fineIce);
        vec4 shard=texture2D(iceWall,(plane-.7*warp+vec2(-.27,.23)*plane.yx)/vec2(26.,43.),1.);
        vec4 ribbon=grit(plane*vec2(.19,1.45)+.84*mass.xy+.43*strata.yz);
        float cavity=clamp(fault.b+.31*shard.b-.126,0.,1.);
        float rim=fault.a+.38*shard.a;
        vec2 bend=(fault.rg-.5)+(.14+.16*fineIce)*(shard.rg-.5);
        vec3 offset=vec3(side*(.53*bend.x+.099*bend.y),bend.y+.083*bend.x,bend.x-.26*bend.y);
        vec3 wallN=normalize(.73*skiN+.27*slabN+.17*strata.xyz+.15*ledge.xyz);
        vec3 face=normalize(wallN+(1.25+.35*fineIce)*(offset-wallN*dot(wallN,offset))+.042*fleck.zxy);
        float light=clamp(dot(face,L)*1.28+.09,0.,1.);
        // Clear blue cores, compressed cloudy bands and crushed white
        // ice along the sun-facing lip. A deep split admits less sky.
        // Follow a short refracted ray to a second layer of trapped air.
        // Only the buried layer moves relative to the surface fractures.
        vec3 inside=refract(ray,wallN,.76);
        vec2 shift=vec2(inside.z+.53*side*inside.x,inside.y-.26*inside.z);
        vec2 bed=plane+warp*.61+shift*(.94+.86*mass.x);
        vec4 buried=texture2D(iceWall,bed/vec2(61.,83.)+.394,1.35);
        float pockets=(buried.a-.72*buried.b)*(.31+.37*mass.r);
        float band=.29*strata.r+.22*ledge.r+.19*ribbon.x+.18*gritRock.g+.15*fleck.b;
        float milk=smoothstep(-.25,.74,band+.46*rim-.44*cavity+.073+pockets);
        vec3 blue=mix(vec3(.073,.397,.66),vec3(.735,.926,.995),milk);
        vec3 sky=ambient*vec3(.89,1.15,1.03);
        vec3 glow=vec3(.009,.096,.11)*(.42+.58*vis)*(weather==3.?.29:1.);
        vec3 serac=(blue*(sky+sun*shade*light)+glow)*(1.-.6*cavity+.12*rim+.3*band);
        // Reflections increase at grazing angles. Suppress small glints
        // where a pixel covers more than one fracture.
        float fresnel=pow(1.-clamp(dot(face,-ray),0.,1.),4.);
        vec3 bounce=reflect(ray,face);
        float shine=pow(max(dot(bounce,L),0.),23.);
        float clear=(1.-cavity)*(.41+.53*fineIce);
        serac+=sky*fresnel*(.33+.21*milk)+sun*shade*.71*shine*clear;
        if(weather==3.){
          // A rough facet reflects a band of the night sky, blurring
          // individual streamers but retaining the motion of the arc.
          float height=bounce.y-.185-.04*sin(4.*bounce.x+skiTime*.033);
          float arc=(1.-smoothstep(.018,.29,abs(height)))*smoothstep(-.08,.74,-bounce.z);
          vec3 veil=mix(vec3(.004,.16,.095),vec3(.077,.017,.142),smoothstep(.04,.24,height));
          serac+=clear*(veil*arc+vec3(.013,.043,.087)*smoothstep(-.16,.48,bounce.y));
        }
        float glaze=smoothstep(.19,.61,1.-chips.y+breakage*.83+.24*cavity-.21*rim);
        vec3 frozen=mix(chalk,serac,glaze);
        // Windblown snow fills recesses between rock and the glacier toe.
        float drift=smoothstep(.002,.098,iceDepth)*(1.-smoothstep(.22,.49,iceDepth));
        crag=mix(crag,chalk*occlusion,drift*(.48+.43*skiN.y));
        crag=mix(crag,frozen*occlusion,smoothstep(.06,.56,iceDepth));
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
