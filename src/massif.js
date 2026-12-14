import {headwall} from './headwall.js'
import {lightCeiling,celestial} from './sunpath.js'
import * as T from 'three'
import dem from '../assets/massif.bin'
import {snowfallFog} from './mist.js'
import {hamlets} from './hamlets.js'

// The source raster contains the Mont Blanc massif and the Chamonix valley.
// Set the playable ridges in front of it, with different lines of sight.
// Positions in this layer are local metres relative to the start, +s south.
const width=1025,height=897
const views=[
  [8150,2980,3250,.91],
  [12100,2700,3100,.93],
  [5010,3730,3530,.91],
  [9460,1050,2700,.95],
]
function altitude(dem,i){return (dem[i*4]+256*dem[i*4+1])*.25}

// Precompute relief normals including sub-grid ambient shade. Keep the
// original sample density in the material even if the mesh is coarser.
let lower,upper,valley
function prepare(dem,width,height){
  const rgba=new Uint8Array(width*height*4)
  for(let j=0;j<height;j++){
    for(let i=0;i<width;i++){
      const c=j*width+i, z=altitude(dem,c)
      const x=altitude(dem,c+(i>0?-1:0))-altitude(dem,c+(i<width-1?1:0))
      const y=altitude(dem,c+(j<height-1?width:0))-altitude(dem,c-(j>0?width:0))
      const length=Math.hypot(x,50,y)
      let valley=0
      if(i>12&&i<width-12&&j>12&&j<height-12){
        for(const d of [3,12]){
          const sum=altitude(dem,c-d)+altitude(dem,c+d)+altitude(dem,c-d*width)+altitude(dem,c+d*width)
          valley+=(sum*.25-z)/d
        }
      }
      rgba.set([128+127*x/length,127.5+6375/length,128+127*y/length,
        Math.max(15,Math.min(255,185-valley*7))],4*c)
    }
  }
  const relief=filtered(rgba,width,height)
  const horizon=filtered(dem,width,height)
  const ceiling=new T.DataTexture(lightCeiling(dem,width,height,25),width,height)
  ceiling.minFilter=ceiling.magFilter=T.LinearFilter
  ceiling.needsUpdate=true
  return {dem,width,height,relief,horizon,ceiling}
}

function filtered(data,width,height){
  const texture=new T.DataTexture(data,width,height)
  texture.generateMipmaps=true
  texture.minFilter=T.LinearMipmapLinearFilter
  texture.magFilter=T.LinearFilter
  texture.needsUpdate=true
  return texture
}

export function massif(scene,world,weather,grain,clock){
  if(!lower){
    lower=prepare(dem,width,height)
    const floor=hamlets()
    valley=filtered(floor.data,floor.width,floor.height)
    valley.anisotropy=4
  }
  range(scene,world,weather,grain,clock,lower,views[world.index],false)
  if(world.freeride){
    if(!upper){
      const wall=headwall(dem,width)
      upper=prepare(wall.data,wall.width,wall.height)
      upper.view=wall.view
    }
    const back=new T.Group()
    range(back,world,weather,grain,clock,upper,upper.view,true)
    scene.add(back)
    return back
  }
}

function range(scene,world,weather,grain,clock,field,view,uphill){
  const {dem,width,height,relief,horizon,ceiling}=field
  const [east,north,datum,scale]=view
  const ridge=world.index===0
  const uniforms={relief:{value:relief},horizon:{value:horizon},weather,clock,grain:{value:grain}}
  uniforms.ceiling={value:ceiling}
  uniforms.valley={value:valley}
  uniforms.demGrid={value:new T.Vector4(1/(25*scale*width),-1/(25*scale*height),datum,scale)}
  const mat=new T.ShaderMaterial({side:T.BackSide,uniforms,
    defines:ridge?{CLOUD_RIDGE:1}:uphill?{HEADWALL:1}:{},
    vertexShader:`
      varying vec3 site;
      varying vec2 st;
      void main(){
        site=position;
        st=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D relief,horizon,grain,valley;
      uniform float weather,clock;
      uniform sampler2D ceiling;
      uniform vec4 demGrid;
      ${celestial}
      varying vec3 site;
      varying vec2 st;
      ${snowfallFog}
      vec4 details(vec2 p){return texture2D(grain,p/512.)-.5;}
      // Blend on the three local faces so strata stay sharp on cliffs
      // even when their fall line happens to line up with the camera.
      vec4 mineral(vec3 p,vec3 w){
        return w.x*details(p.zy)+w.y*details(p.xz)+w.z*details(p.xy);
      }
      // Light through the gaps between the distant peaks. Project cloud
      // shadows perpendicular to the key and integrate through the valley,
      // terminating the ray on the first visible mountainside.
      float sunsetAir(vec3 ray,float dist){
        float span=min(12750.,dist);
        vec2 slope=amberKey.xy/amberKey.z;
        vec2 drift=clock*vec2(5.1,-1.4);
        float sum=0.;
        for(int i=0;i<14;i++){
          float t=(float(i)+.5)*910.;
          float weight=smoothstep(-455.,455.,span-t);
          if(weight<=0.)break;
          vec3 p=cameraPosition+ray*t;
          vec2 uv=st+(p.xz-site.xz)*demGrid.xy;
          vec2 enc=textureLod(ceiling,uv,0.).rg;
          float block=(dot(enc,vec2(63.75,16320.))-demGrid.z)*demGrid.w;
          float clear=smoothstep(-65.,95.,p.y-block);
          vec2 s=(p.xy-p.z*slope-drift)*vec2(.0031,.0081);
          vec4 clouds=flurry(s);
          float mask=clouds.x+.51*flurry(s*2.81+clouds.yz).z;
          float glow=.1+.9*smoothstep(-.194,.22,mask);
          sum+=clear*glow*weight;
        }
        return (sum*910.)/max(3500.,span);
      }
      #ifdef CLOUD_RIDGE
      // A smooth random lattice. Marching stops on solid terrain and
      // at opaque banks, so don't use screen derivatives in the loop.
      vec4 billow(vec2 p){
        vec2 a=fract(p);
        return textureLod(grain,(floor(p)+a*a*(3.-2.*a)+.5)/512.,0.)-.5;
      }
      vec3 inversion(vec3 color,vec3 ray,vec3 light,float d){
        float pixel=length(dFdy(ray));
        float horiz=dot(ray.xz,ray.xz);
        if(d<785.||horiz<.09||ray.y>.14||min(cameraPosition.y,site.y)>-320.)return color;
        float offset=dot(ray.xz,cameraPosition.xz);
        float start=dot(cameraPosition.xz,cameraPosition.xz);
        bool amber=weather==1.,night=weather==3.;
        float densityScale=weather==2.?.96:.81;
        vec3 bright=amber?vec3(1.023,.58,.332):night?vec3(.093,.213,.396):vec3(.997,.993,.967);
        vec3 shadow=amber?vec3(.19,.139,.25):night?vec3(.014,.044,.103):vec3(.19,.33,.563);
        float transmission=1.;
        vec3 fog=vec3(0.);
        // Intersect concentric shells fixed around the ridge. Their arc
        // length parametrises the moving air in metres, even in side views.
        for(int i=0;i<8;i++){
          float k=float(i);
          float radius=2770.+k*(421.+k*32.);
          float dist=(sqrt(max(0.,offset*offset+horiz*(radius*radius-start)))-offset)/horiz;
          if(dist>d||transmission<.008)break;
          vec3 p=cameraPosition+ray*dist;
          float lift=smoothstep(2450.,6350.,radius);
          // The deck rises gently towards the far wall. A descending
          // ray below its base cannot cross it again.
          float height=(p.y+1120.-315.*lift)*.00359;
          if(height< -1.7&&ray.y<=0.)break;
          if(abs(height)>1.7)continue;
          // Reproject each sample onto the valley floor. The first two
          // channels store elevation in quarter metres, low byte first.
          vec2 uv=st+(p.xz-site.xz)*demGrid.xy;
          vec4 earth=textureLod(horizon,uv,2.);
          float terrain=(dot(earth.rg,vec2(63.75,16320.))-demGrid.z)*demGrid.w;
          float cover=smoothstep(7.,285.,p.y-terrain);
          if(cover<=0.)continue;
          float x=radius*atan(p.x,-p.z)-clock*(3.8+lift*2.8);
          vec2 q=vec2(x,p.y)*vec2(.00226,.00477)+vec2(.013,.0061)*radius;
          vec4 bank=billow(q*.31+clock*vec2(.00047,.00167));
          q+=.74*bank.xz;
          vec4 mass=billow(q);
          mat2 shear=mat2(2.42,-1.29,1.29,2.42);
          vec2 t=shear*q+.62*mass.zy;
          vec4 tuft=billow(t);
          vec2 f=shear*t+.69*tuft.gr+clock*.003;
          vec4 wisp=billow(f);
          // Thin wisps disappear below a pixel at wide angles.
          float detail=1.-smoothstep(6.,17.,dist*pixel);
          float fringe=detail>0.?billow(shear*f+wisp.bg*1.08).w*detail:0.;
          float base=.134-.25*height*height-.118*height+bank.y*.46;
          float body=.573*mass.x+.345*tuft.y+.204*wisp.b+.124*fringe;
          float density=smoothstep(-.08,.128,base+body)*(1.-smoothstep(1.09,1.7,abs(height)));
          float fade=smoothstep(0.,345.,d-dist)*smoothstep(785.,1550.,dist);
          float opacity=cover*density*fade*densityScale;
          if(opacity<=0.)continue;
          // Estimate self-shadow towards the sun and lift it as a cloud
          // rises above the ridgeline shadow recorded in the DEM.
          vec2 lightStep=vec2(dot(light.xz,vec2(-p.z,p.x)/radius),light.y)*vec2(.49,.72);
          float occlusion=.573*billow(q+lightStep).x;
          if(detail>0.)occlusion+=.345*detail*billow(t+shear*lightStep*.46).y;
          float ridge=(amber?earth.w-.424:earth.z-.665)-.00014*(p.y-terrain);
          float exposure=.374+.33*height+.781*(body-occlusion)+.242*bank.y;
          if(!night)exposure-=.29*smoothstep(-.09,.10,ridge);
          float rim=.149*(1.-smoothstep(.03,.18,base+body))*smoothstep(.3,.7,exposure);
          float lit=mix(smoothstep(-.074,.974,exposure),.524,.17*lift);
          vec3 shade=mix(shadow,bright,lit)+bright*rim;
          fog+=transmission*opacity*shade;
          transmission*=1.-opacity;
        }
        return mix(color,color*transmission+fog,.935);
      }
      #else
      // Inversion layers across the valley. Intersect two world-space
      // cross-sections and let each ridge occlude the fog behind it.
      float stratus(vec3 ray,float depth,float level,float speed){
        float span=-site.z-depth;
        if(span < -850.||ray.z>-.15)return 0.;
        vec3 pos=cameraPosition+ray*((-depth-cameraPosition.z)/ray.z);
        float x=(pos.x-clock*speed)*.0011+depth*.0061;
        float y=pos.y-level;
        if(abs(y)>810.)return 0.;
        vec4 bank=details(vec2(x*.43,depth*.003));
        y+=320.*bank.x;
        vec2 p=vec2(x,y*.0039);
        vec4 mass=details(p);
        vec4 eddy=details(p*2.71+mass.yz*.84+clock*.003);
        vec4 wisp=details(p*7.3+eddy.rg*.87);
        float field=mass.x*.70+eddy.y*.39+wisp.z*.21;
        field+=details(p*17.1+wisp.gb).x*.12;
        float thickness=1.-smoothstep(.04,1.,abs(y*.00185+mass.w*.29));
        return smoothstep(-850.,660.,span)*thickness*smoothstep(-.136,.357,field+.58*bank.z);
      }
      #endif
      void main(){
        bool amber=weather==1.;
        bool night=weather==3.;
        vec4 normalAO=texture2D(relief,st);
        vec4 tanElevation=texture2D(horizon,st);
        vec3 n=normalize(normalAO.rgb*2.-1.);
        vec3 light=night?polarKey:amber?amberKey:normalize(vec3(-.95,.71,-.24));
        vec3 blend=normalize(n*n);
        vec3 face=vec3(site.x,site.y+.22*site.z-.12*site.x,site.z);
        vec4 macro=mineral(face*.009,blend);
        vec4 slab=mineral(face*vec3(.04,.09,.051)+macro.rgb*2.3,blend);
        vec4 ice=mineral(face*vec3(.132,.077,.12)+slab.yxz*1.56,blend);
        vec4 scree=mineral(face*.38,blend);
        float cliff=1.-smoothstep(.56,.775,n.y+.44*macro.g+.32*slab.b+.21*ice.x+.16*scree.z);
        #ifdef HEADWALL
        float visibility=1.-smoothstep(.031,.69,tanElevation.z);
        #else
        float visibility=1.-smoothstep(.651,.676,tanElevation.z);
        #endif
        if(amber||night){
          vec4 h=texture2D(ceiling,st);
          float shadow=dot((night?h.ba:h.rg)-tanElevation.rg,vec2(63.75,16320.));
          visibility=1.-smoothstep(2.,44.,shadow);
        }
        #ifdef HEADWALL
        cliff*=1.-.68*smoothstep(.27,.64,n.y+macro.a*.39+slab.r*.32);
        #endif
        vec3 N=normalize(n+(.24+.42*cliff)*(slab.xyz+.81*ice.rgb+.47*scree.rgb));
        float direct=clamp(dot(N,light)*1.27+.085,0.,1.)*visibility;
        // Diffuse light along high, exposed ridges.
        direct+=smoothstep(310.,1550.,site.y)*max(0.,(night?.53:-.57)*N.x+N.y*.11)*.36;
        float lit=clamp(normalAO.w*1.18,.3,1.16);
        float strat=clamp(.42+macro.y+.78*slab.y+.41*ice.a,.0,1.);
        vec3 sky=vec3(.087,.186,.385);
        vec3 sun=vec3(1.18,.88,.58);
        vec3 fog=vec3(.52,.709,.899);
        if(amber){sky=vec3(.148,.148,.31);sun=vec3(1.85,.79,.294);fog=vec3(.555,.296,.389);}
        if(weather==2.){sky=vec3(.339,.432,.561);sun=vec3(.314,.34,.371);fog=vec3(.55,.67,.79);}
        if(night){
          sky=vec3(.036,.064,.144)+vec3(.001,.042,.023)*smoothstep(-.32,.51,-N.x);
          sun=vec3(.245,.41,.621);
          fog=vec3(.055,.129,.231);
        }
        vec3 rock=vec3(.088,.118,.163)*(.37+strat*1.29);
        vec3 albedo=mix(vec3(.98,1.,1.),rock,cliff);
        vec3 color=albedo*(sky*(.71+n.y*.32)+sun*direct)*lit;
        float d=distance(cameraPosition,site);
        #ifndef HEADWALL
        // Share a single valley floor between all four approaches. Keep
        // the lamps on their terraces even in off-axis replay shots.
        float altitude=dot(tanElevation.rg,vec2(63.75,16320.));
        vec2 xy=(st*vec2(${width}.,${height}.)-.5)*25.-vec2(6000.,3300.);
        vec2 uv=(mat2(.8,-.6,.6,.8)*xy+vec2(0.,1200.))/vec2(12800.,3200.);
        vec2 gx=dFdx(uv),gy=dFdy(uv);
        float clearing=0.;
        if(altitude<2150.){
          vec4 town=textureGrad(valley,uv,gx,gy);
          clearing=town.g;
          // The treeline breaks up on bare rock and in gullies.
          float trees=1.-smoothstep(1470.,1850.,altitude-410.*macro.g-180.*slab.b);
          trees*=smoothstep(.68,.87,n.y)*(1.-clearing);
          float grove=slab.g*.28+macro.x*.45+ice.w*.16+scree.r*.21+macro.z*.52;
          float canopy=smoothstep(-.24,-.062,grove)*clamp(.82+.35*ice.w+.27*scree.y,.24,1.);
          vec3 shade=mix(vec3(1.),vec3(.07,.15,.19),trees*canopy);
          color*=mix(shade*(1.-town.r*.88),vec3(.14,.36,.49),town.b);
          if(night||amber){
            // Coarser levels integrate lantern light scattered by the mist.
            float lamps=town.a*4.1+textureLod(valley,uv,2.).a*1.19+textureLod(valley,uv,4.).a*2.74;
            vec3 warm=mix(vec3(1.,.411,.07),vec3(1.,.83,.48),smoothstep(.36,1.75,lamps));
            color+=warm*lamps*(night?1.91:1.08);
          }
        }
        #endif
        float air=1.-exp(-.000038*d);
        float mist=1.-smoothstep(-1600.,210.,site.y+.52*(d-9500.)*.09+macro.x*65.);
        color=mix(color,fog,clamp(.37*air+.46*mist,0.,.95));
        #ifdef HEADWALL
        float haze=.08+.38*(1.-smoothstep(260.,3560.,site.y));
        float plume=1.-smoothstep(.19,1.1,abs((site.y-2345.)*.0031+macro.g*.39+slab.z*.16));
        float frost=smoothstep(-.26,.18,macro.b*.79+slab.r*.39+ice.g*.3);
        haze+=.105*plume*frost;
        color=mix(color,fog,haze);
        #else
        color*=1.-.19*(1.-smoothstep(1180.,1720.,altitude))*(1.-.54*clearing);
        #endif
        vec3 ray=normalize(site-cameraPosition);
        #ifdef CLOUD_RIDGE
        color=inversion(color,ray,light,d);
        #else
        float high=stratus(ray,7040.,-82.,9.5);
        float low=stratus(ray,4870.,-670.,6.);
        vec3 cloud=night?vec3(.091,.23,.37):amber?vec3(.972,.486,.376):vec3(.91,.98,1.04);
        color=mix(color,cloud,.49*low+.32*high);
        #endif
        if(amber){
          float r=length(ray-amberKey);
          float shafts=sunsetAir(ray,d);
          float luminous=(.031+1.94*shafts)*(.767*exp(-4.7*r)+.081);
          color+=vec3(1.,.479,.157)*(luminous+.17*exp(-7.4*r)+.6*exp(-37.*r));
        }
        if(night){
          float r=length(ray-polarKey);
          color+=lit*vec3(.023,.044,.061)*pow(max(0.,dot(N,polarKey)),.68);
          color+=vec3(.42,.73,1.)*(.146*exp(-7.3*r)+.51*exp(-35.*r));
        }
        if(weather==2.)color=snowfall(color,ray,d,clock);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  })
  // Independent frustum culling of each tile, with identical edge samples.
  const tile=128, step=2
  for(let y=0;y<height-1;y+=tile){
    for(let x=0;x<width-1;x+=tile){
      const geometry=new T.PlaneGeometry(1,1,tile/step,tile/step)
      const {position,uv}=geometry.attributes
      let k=0
      for(let j=y;j<=y+tile;j+=step){
        for(let i=x;i<=x+tile;i+=step){
          const X=(i*25-east)*scale,S=(j*25-north)*scale
          let Y=(altitude(dem,j*width+i)-datum)*scale
          if(!uphill){
            const d=Math.hypot(X,Math.max(0,S-world.length),Math.min(S,0))
            const cut=T.MathUtils.smoothstep(d,640,2850)
            Y=T.MathUtils.lerp(Math.min(-420-world.drop*.86,Y),Y,cut)
          }
          position.setXYZ(k,X,Y,-S)
          uv.setXY(k++,(i+.5)/width,(j+.5)/height)
        }
      }
      const mesh=new T.Mesh(geometry,mat)
      // Let the opaque foreground reject hidden cloud samples early.
      if(ridge)mesh.renderOrder=1
      scene.add(mesh)
    }
  }
}
