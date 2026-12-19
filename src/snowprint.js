import * as THREE from 'three'
import {smooth} from './world.js'
import {trailArchive} from './trail.js'
import {basketOffset} from './poles.js'
import {compressionDepth} from './slopegeometry.js'

// A moving, toroidal height field. The address of a printed point never
// changes while the field scrolls. Only newly exposed rows/columns are erased.
// An R8 texel holds signed displacement around 128, at 25 mm spacing.
const size=1024, mask=size-1, ppm=40, span=size/ppm
const spacing=.045, approach=24
// A separate sliding patch keeps the other line intact when the racers
// are many metres apart. Both are sampled on the same snow triangles.
const playerFields=new WeakMap(),rivalFields=new WeakMap()
const {min,max,abs,sin,cos,floor,sqrt}=Math
const clamp=x=>max(0,min(1,x))
const mix=(a,b,t)=>a+(b-a)*t

function imprintField(scene,rival=false){
  const fields=rival?rivalFields:playerFields
  if(fields.has(scene))return fields.get(scene)
  const pixels=new Uint8Array(size*size).fill(128)
  const map=new THREE.DataTexture(pixels,size,size,THREE.RedFormat)
  map.magFilter=map.minFilter=THREE.LinearFilter
  map.wrapS=map.wrapT=THREE.RepeatWrapping
  const center=new THREE.Vector2()
  const pending=[]
  let full=true,x0=0,y0=0
  function rectangle(x,y,w,h,clear,backup){
    // A single edit can cross either seam, including at negative coordinates.
    for(let j=y;j<y+h;){
      const v=j&mask,rows=min(size-v,y+h-j)
      for(let i=x;i<x+w;){
        const u=i&mask,cols=min(size-u,x+w-i)
        if(clear)for(let row=v;row<v+rows;row++){
          pixels.fill(128,row*size+u,row*size+u+cols)
        }
        if(backup){
          const data=new Uint8Array(cols*rows)
          for(let j=0,k=v*size+u;j<rows;j++,k+=size)data.set(pixels.subarray(k,k+cols),j*cols)
          backup.push({u,v,cols,rows,data})
        }
        if(!full)pending.push(u,v,cols,rows)
        if(pending.length>=64)full=true
        i+=cols
      }
      j+=rows
    }
  }
  function reset(){
    full=true
    pixels.fill(128)
    pending.length=0
  }
  function follow(p){
    // Keep more history behind the rider than in front.
    const x=64*floor((p.x*ppm-size*.5+32)/64)
    const y=64*floor((p.s*ppm-size*.8+32)/64)
    if(abs(x-x0)>=size||abs(y-y0)>=size)reset()
    else{
      if(x!==x0)rectangle(x>x0?x0+size:x,y0,abs(x-x0),size,true)
      if(y!==y0)rectangle(x,y>y0?y0+size:y,size,abs(y-y0),true)
    }
    x0=x;y0=y
    center.set((x0+size/2)/ppm,(y0+size/2)/ppm)
  }
  function flush(renderer){
    if(!full&&!pending.length)return
    // The patches are one-channel, tightly packed CPU rows. A generic
    // texture copy queries five GL unpack parameters for every rectangle,
    // forcing the first few race frames to wait on the previous draw.
    const handle=!full&&renderer.properties?.get(map).__webglTexture
    if(!handle){
      map.needsUpdate=true
      full=false
    }else{
      const gl=renderer.getContext()
      renderer.state.bindTexture(gl.TEXTURE_2D,handle)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT,1)
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH,size)
      try{
        for(let i=0;i<pending.length;i+=4){
          const x=pending[i],y=pending[i+1]
          gl.texSubImage2D(gl.TEXTURE_2D,0,x,y,pending[i+2],pending[i+3],
            gl.RED,gl.UNSIGNED_BYTE,pixels,y*size+x)
        }
      }finally{
        gl.pixelStorei(gl.UNPACK_ROW_LENGTH,0)
        gl.pixelStorei(gl.UNPACK_ALIGNMENT,4)
        renderer.state.unbindTexture()
      }
    }
    pending.length=0
  }
  function dispose(){
    fields.delete(scene)
    field.archive.dispose()
    map.dispose()
  }
  const rider=new THREE.Vector4(0,1e5,0,0),stance=new THREE.Vector4(),bows=new THREE.Vector4()
  const snowPush=new THREE.Vector4()
  const baskets=[new THREE.Vector3(),new THREE.Vector3()]
  const field={map,center,pixels,rider,opacity:{value:1},stance,bows,snowPush,baskets,reset,follow,flush,rectangle,dispose}
  field.archive=trailArchive(field,size,ppm)
  fields.set(scene,field)
  return field
}

// The articulated rig is created after the terrain and its shared field.
export function bindPoleBaskets(scene,root,rival=false){
  const field=imprintField(scene,rival)
  const poles=['left','right'].map(side=>root.getObjectByName('pole-'+side))
  // Read the rendered pose, including intermediate slow-motion frames.
  field.basketPositions=()=>{
    if(rival)field.opacity.value=root.visible?poles[0].material.opacity:0
    for(let i=0;i<2;i++)field.baskets[i].set(0,-basketOffset,0).applyMatrix4(poles[i].matrixWorld)
  }
}

// The large, soft depression goes into the mesh itself. It rebounds behind
// the boots, leaving the narrower, persistent grooves in the height field.
const compression=`
  uniform vec4 rider,stance,rivalFoot,rivalStance;
  vec2 footSpace(vec2 q,vec4 rider,vec4 stance){
    vec2 delta=q-rider.xy;
    return vec2(dot(delta,stance.xy),dot(delta,vec2(stance.y,-stance.x)));
  }
  float pocket(vec2 foot){
    return length(foot*vec2(.98,.72));
  }
`

const color=`
  result*=vec3(1.)-(contact+(1.-rough)*hollow)*vec3(1.,.89,.71);
  // Flatten the corduroy where the edge has scraped through it.
  result*=1.-corduroy*smoothstep(.015,.13,printDepth);
  // Even a shallow cut exposes compacted, blue ice on a groomed piste.
  float scraped=(.18-.113*rough)*printDepth/(.066+printDepth);
  result*=vec3(1.)-(scraped+printDepth*(.92-.47*printDepth))*vec3(1.,.82,.59)
                   +printRim*(1.-.42*printRim)*vec3(.82,.74,.60)
                   -printShade*shade*vis*vec3(.37,.29,.18);
`

// A crossing takes the deeper of the two trenches. Adding the slopes
// or multiplying two contact shadows would leave a dark spot at every
// intersection. Keep the camera depth from the same surface as the light.
const shared=`
  uniform highp sampler2DArray rivalArchive;
  uniform vec2 rivalBounds;
  struct Cut {
    vec3 normal;
    float depth,rim,shade,hollow,contact,clip;
  };
`

const nearPrint=`
  uniform mat4 projectionMatrix;
  uniform sampler2D printMap,rivalMap;
  uniform vec2 printCenter,rivalCenter;
  uniform vec4 bows,rivalBows,snowPush,rivalPush;
  uniform vec3 baskets[2],rivalBaskets[2];
  uniform float rivalOpacity;
  struct TrackPose {
    vec4 rider,stance,bows,push;
  };
  // A temporary channel under the blades keeps the noses and tails
  // free to lift out of the snow without printing ahead of the rider.
  float imprint(sampler2D printMap,TrackPose pose,vec2 pt,vec3 snow){
    vec4 rider=pose.rider,stance=pose.stance,bows=pose.bows,snowPush=pose.push;
    float pressure=snow.x;
    float stamp=(texture2D(printMap,pt/${span.toFixed(1)}).r-128./255.)*2.;
    if(pressure<=0.)return stamp;
    vec2 at=footSpace(vec2(pt.x,-pt.y),rider,stance);
    float course=at.y-sign(at.x)*bows.y;
    float offset=max(0.,stance.z-stance.w*.25*at.y);
    float side=abs(abs(at.x)-offset);
    // Blend the permanent cut into the live running surfaces along
    // travel, even when a board is almost sideways during a stop.
    vec2 forward=vec2(-bows.w,snowPush.w);
    float behind=-dot(at,forward);
    stamp*=mix(1.,smoothstep(.12,snowPush.x,behind),snowPush.z);
    float a=smoothstep(-bows.z,-bows.z+.304,course)*(1.-smoothstep(bows.z-.205,bows.z+.058,course));
    float width=stance.z>.01?.082:.156;
    float trough=1.-smoothstep(width*.58,width+.075,side);
    float lip=1.-smoothstep(.0,.082,abs(side-width-.083));
    float height=pressure*a*(.132*lip-trough);
    // The passing tails push a raised bank down progressively.
    float cut=stamp<0.?min(height,stamp):
      mix(max(stamp,height),height,smoothstep(0.,.042,pressure*a*trough));
    if(snow.y>0.){
      // A submerged boot parts the powder ahead of it. Turn the
      // pressure face into the motion, even during a sideways stop.
      vec2 boot=stance.z>.01?sign(at.x)*vec2(stance.z,bows.y):
        vec2(-.024,sign(at.y)*.279);
      vec2 rel=at-boot;
      float ahead=dot(rel,forward);
      rel-=.028*forward;
      vec2 mound=rel*(stance.z>.01?vec2(5.3,3.85):vec2(3.48,5.05));
      float d=dot(mound,mound)*snow.z;
      float crest=smoothstep(.08,.77,d)*(1.-smoothstep(.77,3.55,d));
      float split=smoothstep(.01,.16,abs(stance.z>.01?at.x:at.y));
      cut+=snow.y*crest*split*smoothstep(-.143,.154,ahead);
    }
    return cut;
  }
  float nearTrack(sampler2D printMap,vec2 printCenter,vec4 rider,vec4 stance,
                  vec4 bows,vec4 snowPush,vec3 baskets[2],float opacity,
                  vec3 skiP,vec3 skiN,vec3 ray,vec3 L,float facetWidth,
                  vec4 flake,vec4 rind,vec4 tiny,inout Cut cut){
    vec2 printP=vec2(skiP.x,-skiP.z);
    float age=skiP.z-rider.y;
    float edge=max(abs(printP.x-rider.x)/11.64,age/19.4);
    if(edge>=1.||age<=-4.)return 0.;
    // Interpolated replays can be almost one render interval ahead
    // of the last stamp. Never sample the opposite side of its tile.
    vec2 tile=abs(printP-printCenter);
    float printFade=(1.-smoothstep(.61,1.,edge))*(1.-smoothstep(2.6,4.,-age));
    printFade=min(printFade,1.-smoothstep(11.3,12.54,max(tile.x,tile.y)));
    // Once a pixel spans several ice grains, the prefiltered height
    // field is more stable than a parallax ray tracing a single groove.
    printFade*=1.-smoothstep(.023,.073,facetWidth)*smoothstep(2.05,4.,age);
    vec2 foot=footSpace(skiP.xz,rider,stance);
    float r=pocket(foot);
    float contact=0.;
    if(r<1.8){
      // Soft contact occlusion follows the converging skis in a wedge,
      // or the full running edge of a board. It fades as either lifts.
      float board=1.-step(.01,stance.z);
      float x=abs(foot.x);
      float lengthAlong=abs(foot.y);
      float offset=max(0.,stance.z-stance.w*.25*foot.y);
      float side=max(0.,abs(x-offset)-mix(.036,.12,board));
      float tip=max(0.,lengthAlong-mix(.69,.6,board));
      float under=exp(-side*side*84.-tip*tip*41.);
      float body=exp(-2.9*dot(foot,foot));
      contact=(.36*under+.115*body)*rider.w;
      // The small rings block skylight even on an overcast run. The
      // three-dimensional distance fades their shadow on the upswing.
      if(board<.5){
        for(int i=0;i<2;i++){
          vec3 delta=skiP-baskets[i];
          contact+=.31*exp(-292.*dot(delta,delta))*rider.w;
        }
      }
      if(rider.z>.001){
        float t=clamp((r-.32)/.94,0.,1.);
        vec2 grad=foot*vec2(.96,.518)/max(r,.01);
        vec2 slope=grad.x*stance.xy+grad.y*vec2(stance.y,-stance.x);
        cut.normal=normalize(cut.normal-vec3(slope.x,0.,slope.y)*rider.z*(6.38*t*(1.-t)));
        contact+=rider.z*.54*(1.-smoothstep(.24,1.25,r));
      }
    }
    if(printFade>0.){
      // Even at a standstill the sunken boots compress a little snow
      // under the bindings. Do not stamp this pocket into the trail.
      vec3 tip=vec3(0.);
      if(r<1.35){
        tip.x=max(bows.x,.33*rider.z)*(1.+.26*rind.x+.27*tiny.y+.16*flake.g);
        // Use the same clump for the ray, its depth and both slope
        // samples. A moving boot collects different clumps as it travels.
        tip.y=snowPush.y*(1.+.47*rind.b+.5*flake.r+.21*tiny.x);
        tip.z=1.+.29*rind.x+.24*flake.z;
      }
      vec3 eyeDir=-ray;
      float eyeCos=dot(eyeDir,skiN);
      vec3 offset=eyeDir*(.172*printFade*skiN.y/max(.34,eyeCos));
      // At a low camera angle the curved depression can occlude its
      // own far wall. Let the mesh provide that silhouette instead
      // of tracing a long, flat ray through the other boot.
      if(r<1.34&&rider.z>.04){
        float grazing=1.-smoothstep(.08,.39,eyeCos);
        offset*=1.-.91*grazing*smoothstep(.04,.245,rider.z)*(1.-smoothstep(.6,1.34,r));
      }
      vec2 slope=vec2(offset.x,-offset.z);
      TrackPose pose=TrackPose(rider,stance,bows,snowPush);
      float h0=imprint(printMap,pose,printP,tip);
      // Between the lip and the cut, filtered height crosses zero
      // on a steep wall. Check both signs along the ray so a row
      // of pinholes cannot show the untouched piste through it.
      float neighbour=texture2D(printMap,(printP+slope*.26)/${span.toFixed(1)}).r-128./255.;
      if(abs(h0)>.0001||abs(neighbour)>.002||(tip.y>0.&&r<.82)){
        // Trace the topmost surface of the groove from the eye. Correct
        // depth lets the tail of a board stay visible inside deep snow.
        float h=.91,hit=1.;
        for(int layer=0;layer<12;layer++){
          float rise=h-imprint(printMap,pose,printP+slope*h,tip);
          if(rise<=0.){
            float adjust=.18*rise/(rise-hit);
            h+=adjust;
            // Refine once inside the crossing to resolve steep banks.
            float residual=h-imprint(printMap,pose,printP+slope*h,tip);
            if(residual>0.)h-=adjust*residual/(residual-rise);
            else h+=(.18-adjust)*residual/(residual-hit);
            break;
          }
          h-=.18;
          hit=rise;
        }
        vec2 texel=vec2(${(1/ppm).toFixed(3)},0.);
        vec2 at=printP+slope*h;
        vec2 positive=vec2(imprint(printMap,pose,at+texel,tip),imprint(printMap,pose,at+texel.yx,tip));
        vec2 negative=vec2(imprint(printMap,pose,at-texel,tip),imprint(printMap,pose,at-texel.yx,tip));
        vec2 grad=positive-negative;
        cut.hollow=printFade*cutOcclusion(positive,negative,h);
        // The wall towards the sun can shade a narrow trench. A broad
        // scraped floor still sees the sky and stays closer to snow white.
        float wall=imprint(printMap,pose,at+vec2(L.x,-L.z)*.094,tip)-h;
        float rise=(.094/.172)*max(0.,dot(skiN,L))/max(.34,skiN.y);
        cut.shade=printFade*smoothstep(.055,.43,wall*printFade-rise);
        cut.depth=max(-h,0.)*printFade;
        cut.rim=max(h,0.)*printFade;
        vec3 bank=vec3(-grad.x,0.,grad.y);
        cut.normal=normalize(cut.normal+bank*(printFade*3.3/(1.+3.7*length(bank))));
        vec4 clip=projectionMatrix*viewMatrix*vec4(skiP+offset*h,1.);
        cut.clip=clip.z/clip.w*.5+.5;
      }
    }
    cut.contact=contact*opacity;
    return printFade;
  }
`

function snowTracks(detail){
  return `
    vec2 printP=vec2(skiP.x,-skiP.z);
    vec2 px=dFdx(printP),py=dFdy(printP);
    Cut a=Cut(N,0.,0.,0.,0.,0.,gl_FragCoord.z),b=a;
    float localA=0.,localB=0.;
    ${detail?`
      localA=nearTrack(printMap,printCenter,rider,stance,bows,snowPush,baskets,1.,
                       skiP,skiN,ray,L,facetWidth,flake,rind,tiny,a);
      localB=nearTrack(rivalMap,rivalCenter,rivalFoot,rivalStance,rivalBows,rivalPush,rivalBaskets,rivalOpacity,
                       skiP,skiN,ray,L,facetWidth,flake,rind,tiny,b);
    `:''}
    oldTrack(archive,archiveBounds,printP,L,skiN,skiP.z-rider.y,1.-localA,px,py,
             a.normal,a.depth,a.rim,a.shade,a.hollow);
    oldTrack(rivalArchive,rivalBounds,printP,L,skiN,skiP.z-rivalFoot.y,1.-localB,px,py,
             b.normal,b.depth,b.rim,b.shade,b.hollow);
    float contact=max(a.contact,b.contact);
    // A passing pole shades the surface without switching its depth.
    bool second=b.depth>a.depth||(b.depth==a.depth&&b.rim>a.rim);
    if(a.depth+b.depth+a.rim+b.rim==0.)second=b.contact>a.contact;
    Cut pick=a;
    if(second)pick=b;
    float printDepth=pick.depth,printRim=pick.rim,printShade=pick.shade,hollow=pick.hollow;
    N=pick.normal;
    ${detail?'gl_FragDepth=pick.clip;':''}
  `
}

// Both racers carve the terrain itself, including distant replay shots.
// Only the two close patches need parallax, pole contact and boot pressure.
export function bindImprint(material,scene,detail=true){
  const field=imprintField(scene),other=imprintField(scene,true)
  const render=material.onBeforeRender,compile=material.onBeforeCompile
  const key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+(detail?'-snowprint':'-archive')
  material.onBeforeRender=function(renderer){
    render.apply(this,arguments)
    if(!detail)return
    field.flush(renderer)
    other.flush(renderer)
    field.basketPositions?.()
    other.basketPositions?.()
  }
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer)
    Object.assign(shader.uniforms,field.archive.uniforms,{
      rivalArchive:other.archive.uniforms.archive,rivalBounds:other.archive.uniforms.archiveBounds,
      rivalFoot:{value:other.rider}
    })
    shader.fragmentShader=shader.fragmentShader
      .replace('// IMPRINT_COLOR',color).replace('// IMPRINT_NORMAL',snowTracks(detail))
    if(!detail){
      shader.fragmentShader='uniform vec4 rider,rivalFoot;\n'+field.archive.glsl+shared+shader.fragmentShader
      return
    }
    Object.assign(shader.uniforms,{
      printMap:{value:field.map},printCenter:{value:field.center},stance:{value:field.stance},
      bows:{value:field.bows},snowPush:{value:field.snowPush},baskets:{value:field.baskets},
      rivalMap:{value:other.map},rivalCenter:{value:other.center},rivalStance:{value:other.stance},
      rivalBows:{value:other.bows},rivalPush:{value:other.snowPush},rivalBaskets:{value:other.baskets},
      rivalOpacity:other.opacity
    })
    if(shader.vertexShader)shader.vertexShader=compression+`
      float pressSnow(vec2 pos,vec4 rider,vec4 stance){
        if(rider.z<=.001)return 0.;
        float d=pocket(footSpace(pos,rider,stance));
        float press=1.-smoothstep(.32,1.26,d);
        float rim=1.-smoothstep(0.,.42,abs(d-1.2));
        return rider.z*(press-.119*rim);
      }
    `+shader.vertexShader.replace('// IMPRINT_VERTEX',`
      float playerPress=pressSnow(transformed.xz,rider,stance);
      float otherPress=pressSnow(transformed.xz,rivalFoot,rivalStance);
      transformed.y-=max(playerPress,otherPress)>0.?max(playerPress,otherPress):min(playerPress,otherPress);
    `)
    shader.fragmentShader=compression+field.archive.glsl+shared+nearPrint+shader.fragmentShader
  }
}

// The legs open out of the tuck when the skis roll up on edge. Keep the
// tips, running surfaces and the swept grooves on the same pair of lines.
function stanceWidth(p){
  const edge=abs(p.carve),race=p.tuck*(1-.53*edge)
  return p.board?0:.185+.145*p.brake-.034*race+.012*edge
}
function footprint(p,side){
  const board=p.board,slip=sin(p.slip),skid=abs(slip)
  const powder=clamp(p.snowDepth/.65),turn=p.carve
  const pressure=clamp((.38+.52*p.load)*(1-.38*side*turn))
  const stance=side*((p.skiStance??stanceWidth(p))+.047*p.brake)
  const stagger=side*turn*.076,back=.11*(1-skid)-stagger
  const sx=sin(p.boardYaw),sz=cos(p.boardYaw)
  const bite=abs(turn)*(1-skid)*(1-.57*powder)
  const width=board ? .135+.61*skid-.059*bite : .061+.182*skid+.124*p.brake-.019*bite
  const hard=1-smooth((p.snowDepth-.025)/.16)
  const sheet=p.ice||0
  const depth=(.022+.016*pressure+.011*skid+.067*powder+.43*p.sink)*(1-.73*sheet)
  return {
    x:(p.x+sz*stance-sx*back)*ppm, y:(p.s-sx*stance-sz*back)*ppm,
    half:(width+.041*powder)*ppm*(1-.48*sheet),
    bank:(.097+.143*powder+.066*skid)*ppm*(1-.8*sheet),
    cut:min(127,depth*(385+290*pressure)),
    // Signed half-spacing projected across travel. A board has no neighbour.
    lane:(stance*cos(p.slip)+stagger*slip)*ppm,
    buried:smooth((p.sink-.12)/.15),
    // A hard piste resolves the loaded steel edge. In powder the
    // entire base sinks into the same soft-sided channel.
    hard,lean:turn*(1-skid)**2,berm:hard*(.089+.245*bite+.26*skid),
    bias:.29*turn+.55*slip,bite,skid
  }
}

// Hash unwrapped world texels so patches of compacted snow stay put as
// the field scrolls. Two scales give irregular banks without periodic ribs.
function grain(x,y){
  const key=Math.imul(x,0x6c8e9cf5)^Math.imul(y,0x5bc653bf)
  return Math.imul(key^(key>>>16),0x45d9f3b)/2147483648
}
function patch(x,y){
  const i=floor(x),j=floor(y),u=x-i,v=y-j
  const t=u*u*(3-2*u)
  return mix(mix(grain(i,j),grain(i+1,j),t),
             mix(grain(i,j+1),grain(i+1,j+1),t),v*v*(3-2*v))
}

// Sweep one ski or the breadth of a skidding board from a to b. A cut
// wins over piled snow at intersections. Retracing a point cannot keep
// adding height, so the result does not depend on the render frame rate.
function sweep(field,a,b,bend=0,backup){
  const dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy
  if(len2<.01)return
  const length=sqrt(len2)
  const r=max(a.half+a.bank,b.half+b.bank)+1+length*abs(bend)/8
  const x0=floor(min(a.x,b.x)-r),x1=Math.ceil(max(a.x,b.x)+r)
  const y0=floor(min(a.y,b.y)-r),y1=Math.ceil(max(a.y,b.y)+r)
  field.rectangle(x0,y0,x1-x0,y1-y0,false,backup)
  const {pixels}=field
  for(let y=y0;y<y1;y++){
    const v=y+.5-a.y,row=(y&mask)*size
    for(let x=x0;x<x1;x++){
      const u=x+.5-a.x,projection=(u*dx+v*dy)/len2
      const t=clamp(projection)
      // Snow is swept laterally. Stamping a full circular bank at every
      // sample leaves transverse scallops spaced one frame apart.
      const overhang=abs(projection-t)*length
      if(overhang>3)continue
      // Follow the arc between sparse frames. For a small heading change,
      // the midpoint lies one eighth of length x bend off the chord.
      const normal=(u*dy-v*dx)/length+.5*length*bend*t*(1-t)
      const dist=sqrt(normal*normal+overhang*overhang)
      const half=mix(a.half,b.half,t),bank=mix(a.bank,b.bank,t)
      if(dist>half+bank)continue
      const side=max(-1,min(1,normal/half))
      const pressure=mix(a.cut,b.cut,t)
      const bias=side*mix(a.bias,b.bias,t)
      const drift=patch(x*.051,y*.051)
      const clump=.61*patch(x*.245,y*.245),dust=.25*grain(x,y)
      const lump=.58*drift+clump+dust
      // In deep powder the blade packs a continuous face. Keep the full
      // grain on the bed and crest without shifting the whole wall with it.
      const buried=mix(a.buried,b.buried,t)
      const wall=mix(lump,.74*drift+.29*clump+.05*dust,buried)
      const edge=(dist-half)/bank+.15*wall*pressure/127
      const index=row+(x&mask)
      if(edge<.16){
        // An edged ski cuts a narrow line. A board sweeping sideways
        // presses wider flutes into the bed and pushes up a stronger lip.
        const lip=clamp(1-abs(edge+.08)*4)
        const bite=mix(a.bite,b.bite,t)
        const skid=mix(a.skid,b.skid,t)
        // A swinging tail packs the outside of the skid. Pressure tapers
        // towards the upturned nose, leaving lengthwise scratches.
        const flute=patch(normal*.41+.21*lump,.72*drift)
        const bed=.85-.11*lump+(.14+.18*bite)*lip+.29*skid*flute
        const weight=max(.22,1-.27*skid-.58*bias-.15*side*side)
        let cut=pressure*bed*weight
        const hard=mix(a.hard,b.hard,t)
        if(hard>0){
          // Roll the base off the unloaded side. Concentrate the cut
          // in a narrow slot just inside the engaged steel edge.
          const lean=mix(a.lean,b.lean,t)
          const rail=clamp(1-abs(dist-half+.72)*.58)
          const slot=rail*(.085+1.16*max(0,lean*side)+.35*skid*(1-bias))
          cut+=hard*(pressure*slot-cut*(.50*abs(lean)-.38*side*lean))
        }
        const depth=cut*clamp(.5-edge*3.125)*clamp(1-overhang*.34)
        pixels[index]=min(pixels[index],max(0,128-Math.round(depth)))
      }else if(pixels[index]>=128){
        let mound=clamp(1-abs(edge-.46)*(edge<.46?3.33:1.85))
        if(buried>0&&normal*a.lane<0){
          // Ease the inner pile across the midline before the other ski
          // slices through it. A full-height overlap leaves a serrated lip.
          const across=abs(normal)-abs(mix(a.lane,b.lane,t))
          mound*=1-.8*buried*clamp(.38+3.6*across/bank)
        }
        const berm=mix(a.berm,b.berm,t)*(1+1.38*lump)
        const height=pressure*(.44-.335*bias+.29*lump+berm)*mound*mound*(3-2*mound)*clamp(1-overhang*.52)
        pixels[index]=max(pixels[index],min(255,128+Math.round(height)))
      }
    }
  }
}

// The point punches a small cup. Loose snow displaced by the basket
// settles around it. Never refill a ski cut that crosses the rim.
function plant(field,tip,powder){
  const u=tip.x*ppm,v=tip.s*ppm
  const radius=(.027+.021*tip.strength+.012*powder)*ppm
  const force=tip.strength*(24+17*powder)
  const r=Math.ceil(1.9*radius),x0=floor(u)-r,y0=floor(v)-r
  const {pixels}=field
  for(let y=y0;y<=y0+2*r;y++)for(let x=x0;x<=x0+2*r;x++){
    const dx=x+.5-u,dy=y+.5-v
    const d=sqrt(dx*dx+dy*dy)*(1+.07*grain(x,y))/radius
    const index=(y&mask)*size+(x&mask)
    if(d<1){
      const cut=Math.round(force*smooth(1-d*d))
      if(cut)pixels[index]=min(pixels[index],128-cut)
    }else if(d<1.7&&pixels[index]>=128){
      const lip=force*(.14+.08*powder)*smooth(1-abs(d-1.32)*2.9)
      pixels[index]=max(pixels[index],128+Math.round(lip))
    }
  }
  field.rectangle(x0,y0,2*r+1,2*r+1,false)
}

// A trailing point skips over patches of crust. Walk texel centres on
// the longer axis so a slow frame leaves the same broken hairline.
function scratch(field,a,b){
  const u=a.x*ppm,v=a.s*ppm,dx=b.x*ppm-u,dy=b.s*ppm-v
  const vertical=abs(dy)>abs(dx)
  const start=vertical?v:u,span=vertical?dy:dx
  if(abs(span)>3.6*ppm||!span)return
  let changed=false
  for(let j=Math.ceil(min(start,start+span)-.5);j+.5<max(start,start+span);j++){
    const t=(j+.5-start)/span
    const at=(vertical?u+dx*t:v+dy*t)-.5
    const force=mix(a.strength,b.strength,t)
    for(let i=floor(at);i<=floor(at)+1;i++){
      const x=vertical?i:j,y=vertical?j:i
      const index=(y&mask)*size+(x&mask)
      const soft=clamp((patch(x*.16,y*.16)+.28*force-.19)*2.8)
      const cut=Math.round((3.6+6*force)*soft*(1-abs(i-at)))
      if(cut&&field.pixels[index]<=128&&field.pixels[index]>128-cut){
        field.pixels[index]=128-cut
        changed=true
      }
    }
  }
  if(changed)field.rectangle(floor(min(u,u+dx))-1,floor(min(v,v+dy))-1,
    Math.ceil(abs(dx))+3,Math.ceil(abs(dy))+3,false)
}

export function tracks(scene,rival=false){
  const field=imprintField(scene,rival)
  let last=null,poles=null,saved=null,cursor=0
  // Between recorded poses a fast ski can travel farther than its own
  // tail. Extend its cut up to the shutter, then undo just those patches
  // in reverse order before the next seek. Never commit a partial frame.
  const partial=[]
  function undo(){
    while(partial.length){
      const {u,v,cols,rows,data}=partial.pop()
      for(let j=0;j<rows;j++)field.pixels.set(data.subarray(j*cols,(j+1)*cols),(v+j)*size+u)
      field.rectangle(u,v,cols,rows,false)
    }
  }
  function contact(p){
    const angle=p.boardYaw+(p.board&&p.idle?.48:0)
    const body=clamp(1-p.air*2.8)
    const depth=compressionDepth(p)
    const spread=p.skiStance??stanceWidth(p)
    field.rider.set(p.x,-p.s,depth,body)
    field.stance.set(cos(angle),sin(angle),spread,p.board?0:p.brake)
    const plane=clamp(((p.speed||0)-2)*.11)*body*clamp(p.load*1.45)
    const press=min(.64,.049+4.12*p.sink)*plane
    field.bows.set(press,p.board?0:.076*p.carve,p.board?.867:1.021,sin(p.slip))
    // Restore the permanent cut as the soft depression rebounds. In
    // deep powder the mesh is already well below the original surface
    // under the bindings, so recovering the full track there cuts twice.
    const buried=smooth((depth-.015)/.225)
    const push=.265*buried*clamp((p.speed||0)*.35)*clamp(p.load*1.25)
    const blend=max(smooth(press/.049),min(.8,7.5*depth))
    field.snowPush.set(.54+.60*buried,push,blend,cos(p.slip))
    return angle
  }
  function stamp(p){
    const angle=contact(p)
    const previous=poles
    poles=null
    if(p.idle){last=null;return}
    field.follow(p)
    if(p.air>.015||p.load<=0){last=null;return}
    // A stationary skier can plant while the skis have barely moved.
    if(!p.board&&p.poleContacts){
      poles=p.poleContacts
      for(const tip of poles){
        if(tip.hit&&!(p.ice>.5))plant(field,tip,clamp(p.snowDepth/.65))
        else if(previous)for(const a of previous)if(a.side===tip.side)scratch(field,a,tip)
      }
    }
    draw(p,angle)
  }
  function draw(p,angle,backup){
    const dist=last ? Math.hypot(last.x-p.x,last.s-p.s) : Infinity
    if(dist<spacing)return
    const yaw=p.yaw??angle
    const feet=p.board ? [footprint(p,0)] : [footprint(p,-1),footprint(p,1)]
    if(dist<3.6&&feet.length===last.feet.length){
      feet.forEach((foot,i)=>sweep(field,last.feet[i],foot,yaw-last.yaw,backup))
    }else if(!last&&p.speed>1){
      // Start a fresh track under the tails on touchdown. The short ramp
      // is independent of the airborne distance and never joins the takeoff.
      const reach=ppm*(.6-.32*abs(sin(p.slip)))
      const dx=reach*sin(yaw),dy=reach*cos(yaw)
      for(const foot of feet){
        sweep(field,{...foot,x:foot.x-dx,y:foot.y-dy,half:.46*foot.half,cut:0},foot)
      }
    }
    if(!backup)last={x:p.x,s:p.s,yaw,feet}
  }
  // If the racer stops, the poses that drew the approach can age out
  // while their grooves are still in view. Keep a starting patch for
  // that case. Only a slow stretch needs a copy, never an ordinary run.
  // Sample every 1.5 s, at most once every four samples. The 8 s before
  // the oldest replay frame then always contain a key or 24 m of travel.
  const keys=[]
  let sampleAt=0,sampleS=0,samples=0,keyAt=null
  function checkpoint(p,t){
    if(t==null)return
    samples++
    if(t<sampleAt)return
    sampleAt=t+1.5
    keyAt??=t+6
    // At very high frame rates even fast skiers can move less than
    // one stroke per frame. Preserve their exact spacing as well.
    const slow=p.s-sampleS<max(approach,spacing*samples)
    samples=0
    sampleS=p.s
    if(!slow||t<keyAt)return
    keyAt=t+6
    const pixels=keys.length===3?keys.shift().pixels:new Uint8Array(field.pixels.length)
    pixels.set(field.pixels)
    keys.push({at:t,x:p.x,s:p.s,pixels,last,poles})
  }
  function record(p,t=p.time){
    stamp(p)
    // Only live motion appends to the archive. A seek needs to rebuild
    // the fine patch alone, irrespective of the length of the old trail.
    if(!p.idle){
      field.archive.advance(p)
      checkpoint(p,t)
    }
  }
  // Snapshot once on entry. Rewind only the visible patch, then continue
  // stamping recorded poses incrementally, even at quarter playback speed.
  function seek(p,t,frames){
    // A slider fraction can put an exact tick a few ulps in the past.
    // Include that tick's discrete pole contacts in the printed surface.
    const target=frames.find(t+1e-9)
    if(target<0)return
    undo()
    if(!saved){
      saved={pixels:field.pixels.slice(),last,poles,live:frames.at(frames.length-1)}
      cursor=Infinity
    }
    if(target<cursor||p.s-frames.at(cursor).s>approach){
      field.reset()
      last=poles=null
      cursor=target
      while(cursor>0&&frames.at(cursor).s>p.s-approach)cursor--
      // At low speeds several rendered poses make up a single stroke.
      // Begin at a known full step so rewinding cannot shift every cut
      // by a fraction of the spacing, even after a long traverse.
      while(cursor>0&&frames.at(cursor).s-frames.at(cursor-1).s<spacing)cursor--
      const key=keys.findLast(k=>k.at<=frames.time(target)&&k.at>=frames.time(cursor))
      if(key){
        cursor=frames.find(key.at)
        field.follow(key)
        field.pixels.set(key.pixels)
        last=key.last
        poles=key.poles
      }else stamp(frames.at(cursor))
    }
    while(cursor<target)stamp(frames.at(++cursor))
    const angle=contact(p)
    if(last&&t>frames.time(cursor)&&!p.idle&&p.air<=.015&&p.load>0)draw(p,angle,partial)
  }
  function resume(){
    if(!saved)return
    partial.length=0
    field.follow(saved.live)
    field.reset()
    field.pixels.set(saved.pixels)
    contact(saved.live)
    last=saved.last
    poles=saved.poles
    saved=null
  }
  function reset(){
    partial.length=0
    keys.length=0
    keyAt=null
    sampleAt=sampleS=samples=0
    last=poles=saved=null
    field.reset()
    field.archive.reset()
    field.rider.set(0,1e5,0,0)
  }
  return {stamp:record,seek,resume,reset,dispose:field.dispose}
}
