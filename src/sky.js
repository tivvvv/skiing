import {celestial,solarRadius} from './sunpath.js'
// The sky uses angular coordinates. High clouds have a little parallax.
// Night curtains and stars share a fixed compass with the terrain.
export const skyFragment = `
  ${celestial}
  varying vec3 d;
  uniform sampler2D pano,grain;
  uniform float turn,descent,weather,clock;
  const vec3 gold=vec3(1.,.465,.126);
  // A smooth lattice for the broad strokes. Finer threads use the mip chain
  // directly so they disappear naturally as they approach the horizon.
  vec4 softNoise(vec2 p){
    vec2 a=fract(p);
    return texture2D(grain,(floor(p)+a*a*(3.-2.*a)+.5)/512.)-.5;
  }

  // Each angular cell is a stable point source. Widen the bright
  // sources by their pixel footprint to keep them steady in a turn.
  vec3 stars(vec2 sky,float pixel,float freq,float threshold,float gain){
    vec2 p=sky*freq+freq*.073;
    vec4 h=textureLod(grain,(floor(p)+.5)/512.,0.);
    float mag=smoothstep(threshold,1.,h.z);
    vec2 uv=fract(p)-.192-.616*h.xy;
    float footprint=pixel*freq;
    float size=min(.115,footprint*(.61+.47*h.a));
    mag*=1.-smoothstep(.157,.445,footprint);
    float r=dot(uv,uv)/(size*size);
    vec3 tint=mix(vec3(.63,.76,1.),vec3(1.,.771,.514),smoothstep(.62,1.,h.x));
    return tint*gain*mag*mag*(.48+.72*h.a)*(exp(-r)+.067*exp(-.105*r));
  }

  // Model a gibbous moon on its tangent plane. Roughen the edges of
  // the dark maria and let a little earthshine reach the unlit limb.
  vec3 lunar(vec2 p,float pixel){
    float z=sqrt(max(0.,1.-dot(p,p)));
    vec3 n=vec3(p,z);
    vec4 basins=textureLod(grain,(p*4.1+vec2(9.4,27.6))/512.,0.)-.5;
    vec4 veins=textureLod(grain,(p*12.6+basins.zw*2.2)/512.,log2(max(1.,14.*pixel)))-.5;
    vec4 dust=textureLod(grain,(p*27.6+veins.zy*2.)/512.,log2(max(1.,27.6*pixel)))-.5;
    vec2 q=p*(1.+.14*(1.-z))+.248*basins.zy+.144*veins.gb;
    float sea=min(length((q+vec2(.48,-.22))*vec2(2.25,1.91)),
                  length((q-vec2(.32,.27))*vec2(2.86,2.97)));
    sea=min(sea,length((q-vec2(.565,-.08))*vec2(5.2,4.7)));
    float maria=1.-smoothstep(.62,1.14,sea+basins.x*.57+veins.a*.49);
    float surface=.868-.338*maria+.266*basins.x+.186*veins.y+.113*dust.z;
    float sun=dot(n,normalize(vec3(-.747,.22,.631)))+.067*veins.x;
    vec3 day=vec3(1.,.997,.961)*surface*(.816+.348*max(0.,sun));
    vec3 night=vec3(.157,.264,.395)*surface;
    return mix(night,day,smoothstep(-.143,.15,sun))+vec3(.057,.083,.121)*(1.-z);
  }

  // A narrow lower edge, rising green rays and a diffuse violet top.
  vec3 drape(float u,float strength,float beam,float energy){
    float height=max(0.,u);
    float core=smoothstep(-.01,.016,u)*exp(-height*(14.1-energy*7.8));
    float fringe=exp(-abs(u+.004)*78.);
    float haze=exp(-abs(u)*18.4);
    vec3 color=mix(vec3(.011,.861,.407),vec3(.022,.465,.51),smoothstep(.006,.087,height));
    color=mix(color,vec3(.478,.039,.62),smoothstep(.04,.143,height+energy*.046));
    vec3 body=color*core*beam+vec3(.003,.133,.121)*haze;
    return strength*(body+vec3(.154,.185,.193)*fringe);
  }
  vec3 curtains(vec2 p){
    float t=clock*.046;
    // Let the shafts converge towards a common point overhead.
    float z=p.y-.125;
    float x=p.x+z*(.265+.77*p.x)+.45*z*z;
    vec4 drift=softNoise(vec2(x*4.2-t*.42,8.43+t*.31));
    vec4 fold=softNoise(vec2(x*12.6+drift.x*.74-t*.83,16.+t*.42));
    // Looking through a folded curtain gives up to three intersections.
    // Ease the two turnarounds over a finite width to soften their tips.
    float centre=-.233+.114*sin(t*.77)+.039*drift.y;
    float width=.076+.031*sin(t*.72+2.3)+.014*drift.w;
    float f=(x-centre+.013*fold.x)/width;
    float h=.196+.026*sin(4.*x+t*.72)+.073*drift.y+.033*fold.w;
    float rise=.039+.013*cos(t*.65);
    vec2 slope=vec2(1.-f,1.+f);
    vec2 root=sqrt(.5*(slope+sqrt(slope*slope+.025)));
    float lobe=min(0.,x+.411);
    float lower=h-rise-.054*root.x/(1.+root.x)+.334*lobe*lobe;
    float mid=h-rise*.871*atan(f*2.46);
    float upper=h+rise+.073*root.y/(1.+root.y)+.114*max(x-centre,0.);
    // Mostly vertical filaments ride the slower motion of the sheet.
    float dx=x-t*.018+.031*drift.r+.021*fold.z;
    vec4 bank=texture2D(grain,vec2(dx*39.,.54*t+4.5)/512.)-.5;
    vec4 fine=texture2D(grain,vec2(dx*248.+.81*bank.y,1.13*t+3.7)/512.)-.5;
    vec4 silk=texture2D(grain,vec2(dx*439.+1.15*bank.b,t*.43+15.7)/512.)-.5;
    float ray=max(0.,fine.x+silk.b*.47);
    float beam=.611+.349*bank.y+1.38*ray*ray+.228*fold.r+.188*silk.x;
    float kink=.0077*bank.b+.0021*fine.w;
    float gain=.72+.65*fold.b+.694*drift.z;
    float tail=exp(-2.4*(x+.39)*(x+.39));
    float spread=1.+5.*abs(p.y-h);
    float left=1.-smoothstep(.22,1.38*spread,f);
    float right=smoothstep(-1.36*spread,-.079,f);
    vec3 glow=drape(p.y-lower+kink,left*gain*tail,beam,drift.g);
    float veil=lower+.072+.027*drift.x+.089*fold.y;
    float lift=exp(-24.*(x+.53)*(x+.53))*(.212+.29*bank.g);
    glow+=drape(p.y-veil,lift*left,beam*.76+.41*bank.r,fold.y);
    glow+=drape(p.y-mid-kink*.61,.531*(1.-smoothstep(.31,1.63,abs(f))),.7+.5*fine.g,drift.r);
    glow+=drape(p.y-upper+kink,.785*right*exp(-8.7*(x+.153)*(x+.153)),.773+.62*fine.y,drift.x);
    float east=.117+.202*(x-.93)*(x-.93)+.118*drift.g+.046*fold.y;
    glow+=drape(p.y-east,(.53+.49*fold.g)*exp(-5.7*(x-1.028)*(x-1.028)),.83+.33*bank.b+.53*fine.z,drift.z);
    return glow;
  }

  // The compass has a cut directly uphill and its meridians converge
  // overhead. Cover both with a Lambert equal-area map centred 30 degrees
  // behind the zenith. Both charts are fixed in world space. The overlap
  // ends before the longitude cut reaches the visible hemisphere.
  vec3 skyCap(vec3 ray){
    float depth=.8660254*ray.y+.5*ray.z;
    vec2 p=vec2(ray.x,.5*ray.y-.8660254*ray.z);
    return vec3(p*sqrt(2./(1.+depth)),smoothstep(.193,.416,depth));
  }

  void nightLayer(vec2 p,float pixel,bool cap,out vec4 vapor,out float haze,out vec3 points){
    // Viewed from beneath, the upper wisps span a rounder area. Their
    // projected shape gradually flattens towards the downhill horizon.
    vec2 wind=p*(cap?vec2(7.8,11.6):vec2(5.,19.))+vec2(-clock*.016,11.);
    vapor=softNoise(wind);
    vec4 veil=softNoise(wind*2.53+.92*vapor.zy);
    haze=smoothstep(.012,.432,vapor.r+.63*veil.a);
    if(cap){
      vec4 ice=softNoise(wind*5.52+veil.gb*.82);
      haze=.82*smoothstep(-.07,.488,vapor.r+.62*veil.a+.28*ice.x);
    }
    points=stars(p,pixel,35.,.908,1.24)+stars(p,pixel,84.,.906,.436)
          +stars(p,pixel,141.,.941,.174);
  }

  vec3 polar(vec3 ray){
    float elevation=asin(ray.y);
    float pixel=max(.0001,length(dFdy(ray)));
    // Match the azimuth of the terrain light, low in the downhill view.
    vec3 moon=polarKey;
    float r=length(ray-moon);
    vec3 sky=mix(vec3(.041,.089,.174),vec3(.002,.004,.021),smoothstep(-.083,.295,elevation));
    if(elevation<-.055)return sky;
    vec3 horizon=sky;
    vec3 cap=skyCap(ray);
    vec4 vapor=vec4(0.);
    float haze=0.;
    vec3 points=vec3(0.),aurora=vec3(0.);
    if(cap.z<1.){
      vec2 p=vec2(atan(ray.x,-ray.z),elevation);
      nightLayer(p,pixel,false,vapor,haze,points);
      aurora=curtains(p)*smoothstep(.015,.102,elevation)*(1.-cap.z);
    }
    if(cap.z>0.){
      vec4 mist;
      float cloud;
      vec3 field;
      nightLayer(cap.xy+vec2(6.,2.),pixel,true,mist,cloud,field);
      vapor=mix(vapor,mist,cap.z);
      haze=mix(haze,cloud,cap.z);
      points=mix(points,field,cap.z);
    }
    // Extinction near the horizon and in the lunar halo hides the
    // fainter points. Distant starlight collects in an oblique band.
    float clarity=smoothstep(-.037,.167,elevation)*smoothstep(.041,.178,r);
    float band=dot(ray,normalize(vec3(-.585,.96,-.18)))+.034*vapor.x;
    float dust=exp(-band*band*88.)*(.44+.53*vapor.a);
    sky+=clarity*(points*(1.+dust)+vec3(.021,.028,.053)*dust);
    sky+=aurora*(1.-.82*exp(-r*6.));
    float bloom=.337*exp(-18.*r)+.816*exp(-65.*r)+.049*exp(-4.*r);
    sky+=vec3(.454,.677,1.)*bloom*(.981+.24*vapor.z);
    sky=mix(sky,vec3(.096,.178,.287)+vec3(.65,.843,1.)*bloom,.108*haze*smoothstep(.04,.13,elevation));
    // Compensate for lens stretch near the wide helmet view's corners.
    // The centre and the orientation of the lunar surface stay in world space.
    if(r<.038){
      vec3 eye=mat3(viewMatrix)*ray;
      vec3 centre=mat3(viewMatrix)*moon;
      vec2 focus=centre.xy/max(.02,-centre.z);
      vec2 offset=eye.xy/max(.02,-eye.z)-focus;
      vec3 axis=mat3(viewMatrix)*cross(moon,vec3(0.,1.,0.));
      vec2 right=normalize(axis.xy+axis.z*focus);
      float radius=.0245;
      vec2 uv=vec2(dot(right,offset),dot(vec2(-right.y,right.x),offset))/radius;
      float aa=pixel/max(.24,-centre.z);
      sky=mix(sky,lunar(uv,aa/radius),1.-smoothstep(radius-aa,radius+aa,length(offset)));
    }
    return mix(horizon,sky,smoothstep(-.055,.038,elevation));
  }

  float stormLayer(vec2 p){
    vec2 q=p*vec2(2.88,8.4)-vec2(.009,.0012)*clock;
    vec4 layer=softNoise(q);
    vec4 bank=softNoise(q*2.62+layer.xy*.83+clock*.003);
    vec4 fleck=softNoise(q*6.28+bank.zy*.74);
    return layer.r*.626+bank.g*.381+fleck.b*.146;
  }

  vec3 overcast(vec3 ray){
    // Both projections carry the cloud deck toward world +X.
    vec3 horizon=vec3(.55,.67,.79);
    if(ray.y<.006)return horizon;
    vec3 cap=skyCap(ray);
    float depth=0.;
    if(cap.z<1.)depth=stormLayer(vec2(atan(ray.x,-ray.z),ray.y));
    if(cap.z>0.)depth=mix(depth,stormLayer(cap.xy*vec2(1.78,.83)),cap.z);
    float light=smoothstep(-.215,.376,depth);
    vec3 shade=mix(vec3(.492,.582,.712),vec3(.342,.458,.602),smoothstep(.095,.52,ray.y));
    vec3 sky=mix(shade,vec3(.718,.796,.86),light);
    return mix(horizon,sky,smoothstep(.006,.269,ray.y));
  }

  vec2 cirrus(vec3 ray,float az){
    // Intersect a shallow curved layer. Perspective compresses wind rows
    // toward the horizon without a crease at the panorama's side seams.
    float depth=length(ray.xz)/(sqrt(ray.y*ray.y+.154)+ray.y);
    vec2 p=vec2((az-.325)*1.71,-depth*(.764+.236*cos(1.765*az-.82)));
    p+=cameraPosition.xz*.000023-vec2(.00174,.00052)*clock+vec2(6.4*turn,13.27);
    vec4 gust=softNoise(p*1.32);
    vec4 shear=softNoise(p*vec2(2.34,3.94)+gust.xy*.72+clock*vec2(.00061,-.0004));
    p+=gust.rg*vec2(.148,.228)+shear.gb*vec2(.059,.072);
    vec2 thread=p*vec2(3.32,14.71);
    vec4 bank=softNoise(thread);
    vec4 lace=texture2D(grain,(thread*vec2(2.52,3.04)+bank.zy*.72)/512.)-.5;
    vec4 hair=texture2D(grain,(thread*vec2(5.74,8.18)+lace.rg*.86+bank.xy)/512.)-.5;
    float mass=.42*gust.a+.261*shear.r+.237*bank.b;
    float fibers=.41*bank.r+.304*lace.g+.226*hair.b;
    float veil=smoothstep(-.094,.32,mass+fibers*.37);
    float wisp=smoothstep(.048,.332,mass*.69+fibers);
    wisp*=.76+.49*smoothstep(-.18,.25,bank.y*.34+lace.r*.33+hair.a*.26);
    float view=smoothstep(-.125,.042,ray.y)*(1.-smoothstep(.49,.963,ray.y));
    return vec2(veil,wisp)*view*(1.-smoothstep(2.37,3.14,abs(az)));
  }
  vec3 daylight(vec3 ray,bool dusk){
    vec3 base=dusk?vec3(.34,.127,.172):vec3(.42,.621,.82);
    if(ray.y<-.184)return base;
    float az=atan(ray.x,-ray.z);
    float el=asin(ray.y);
    float altitude=.5*(el+sqrt(el*el+.003));
    // Keep the artwork's skyline behind the live terrain. Let the upper
    // air take over smoothly before the texture reaches its top or sides.
    float u=(dusk?.47:turn)+.343*az*inversesqrt(1.+.25*az*az);
    float summit=smoothstep(.324,.623,u);
    float v=dusk ? .687+.059*summit+.638*altitude
                 : .707+.034*summit+.771*altitude-.009*descent;
    float coverage=smoothstep(-.067,.156,el)*(1.-smoothstep(.866,.991,v));
    coverage*=smoothstep(.002,.085,u)*(1.-smoothstep(.892,.991,u))*(1.-smoothstep(1.34,2.12,abs(az)));
    vec3 photo=texture2D(pano,vec2(u,min(v,.996))).rgb;
    vec2 ice=weather==2.?vec2(0.):cirrus(ray,az);
    vec3 sky;
    if(dusk){
      float r=length(ray-amberKey);
      float warm=exp(-1.73*r);
      vec3 horizon=mix(vec3(.632,.209,.16),vec3(1.02,.501,.146),warm);
      vec3 upper=mix(vec3(.084,.114,.278),vec3(.014,.027,.106),smoothstep(.21,.93,el));
      sky=mix(horizon,upper,smoothstep(-.012,.447,el));
      sky=mix(sky,photo,coverage*.69);
      vec3 lit=mix(vec3(.919,.239,.226),vec3(1.28,.634,.246),warm);
      sky=mix(sky,mix(vec3(.308,.168,.29),lit,.36),ice.x*.24);
      sky=mix(sky,lit,ice.y*.435);
      // Measure the solar disc on the sphere and roll off the brightest halo.
      float beam=.76*exp(-6.4*r)+1.87*exp(-42.*r);
      float aa=max(.00068,fwidth(r)*.73);
      sky+=gold*beam*(1.-.16*ice.y);
      vec3 peak=max(sky-.88,0.);
      sky-=peak*peak/(peak+.12);
      sky+=vec3(1.26,1.07,.91)*(1.-smoothstep(${solarRadius}-aa,${solarRadius}+aa,r));
    }else{
      sky=mix(vec3(.419,.628,.852),vec3(.017,.136,.42),1.-exp(-7.2*altitude));
      sky=mix(sky,vec3(.005,.044,.185),smoothstep(.19,.97,el));
      sky=mix(sky,photo,coverage*.91);
      sky=mix(sky,vec3(.795,.86,.981),ice.x*.051+ice.y*.179);
      float glow=exp(-3.2*length(vec2(az+.62,(el-.16)*1.8)));
      sky+=vec3(.245,.154,.075)*glow;
    }
    return mix(base,sky,smoothstep(-.184,-.032,el));
  }
  void main(){
    vec3 dir=normalize(d);
    vec3 sky=weather==3. ? polar(dir)
            : weather==2. ? overcast(dir)
            : daylight(dir,weather==1.);
    gl_FragColor=vec4(sky,1.);
    #include <colorspace_fragment>
    // Add about one display step of static noise after conversion to sRGB.
    float pixel=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
    gl_FragColor.rgb+=pixel/220.;
  }`
