import { smooth } from './world.js'
import { lodgeSites } from './lodges.js'
import {lightSurface} from './headlamp.js'
import {mountainWind} from './wind.js'
import * as THREE from 'three'

// The same botanical silhouette is used at two scales. Nearby trees have a
// crown of bent, ridged branch cards; at distance each tree is one impostor.
function rng(seed) {
  let n = seed | 0
  return () => {
    n ^= n << 13; n ^= n >>> 17; n ^= n << 5
    return (n >>> 0) / 4294967296
  }
}

function atlas(w, h, paint) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  paint(ctx)
  return canvas
}

function stroke(c, x, y, u, v, w, color) {
  c.strokeStyle = color
  c.lineWidth = w
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(u, v)
  c.stroke()
}

// Merge overlapping pockets of snow before shading, so a pile has one
// rolling surface and a cool overhang where it ends above the needles.
// The height field is temporary. Both levels of detail use the same atlas.
export function branchSnow(caps,k) {
  const size=512
  const field=new Float32Array(size*size)
  // Keep a guard band for the warped height and slope samples below.
  const random=rng(883+k*419)
  for(const {u,v,r,a} of caps) {
    const dx=Math.cos(a),dy=Math.sin(a)
    const along=1/(r*(1.04+.46*random())),across=1/(r*(.74+.44*random()))
    const peak=(.54+.24*random())*r
    const minX=Math.max(9,Math.floor(u-2*r)),maxX=Math.min(size-10,Math.ceil(u+2*r))
    const minY=Math.max(9,Math.floor(v-2*r)),maxY=Math.min(size-10,Math.ceil(v+2*r))
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      const l=((x-u)*dx+(y-v)*dy)*along,w=((y-v)*dx-(x-u)*dy)*across
      const d=1-l*l-w*w
      if(d>0){
        const j=y*size+x
        const h=peak*Math.sqrt(d)
        field[j]=Math.max(field[j],h)+Math.max(0,3-Math.abs(h-field[j]))*.16
      }
    }
  }
  // Break the smooth ellipses at needle scale. Use the local slope to
  // round the lip and the height just behind it to cool recessed areas.
  const data=new Uint8ClampedArray(4*field.length)
  const noise=groveField(random)
  for(let pixel=0;pixel<field.length;pixel++) {
    if(!field[pixel])continue
    const x=(pixel%size)*.12,y=Math.floor(pixel/size)*.12
    const i=pixel+Math.round(4*noise(x,y)-2)+size*Math.round(4*noise(y+5,x)-2)
    const h=field[i]
    if(!h)continue
    const du=(field[i-2]-field[i+2])*.25
    const dv=(field[i-2*size]-field[i+2*size])*.25
    const round=(1+.22*du-.38*dv)/Math.sqrt(1+du*du+dv*dv)
    const shade=.17*Math.max(0,1-h/14)+.18*Math.max(0,(field[i-6*size-3]-h)/5)
    const light=Math.min(1,Math.max(.03,.34+.67*round-shade))
    const grain=22*random()-11
    data[pixel*4]=76+168*light+grain
    data[pixel*4+1]=103+147*light+grain
    data[pixel*4+2]=133+121*light+grain
    data[pixel*4+3]=Math.min(255,h*115)
  }
  return data
}

// Draw the same fan in three snow loads. Grow sprays from a bent spine,
// leaving gaps between them. Powder collects in broken clumps on the
// sheltered side of each spray rather than forming a single white sheet.
let texture
function branchMap() {
  if(texture)return texture
  const rnd = rng(7397)
  const foliage=atlas(1024, 1024, c => {
    const layer=document.createElement('canvas')
    layer.width=layer.height=512
    const cover=layer.getContext('2d')
    const needles = ['#233a37','#2b4642','#405c53','#557264','#6c846e','#466462']
    for (let k = 0; k < 3; ++k) {
      c.save()
      c.translate(k%2*512, k<2 ? 0 : 512)
      c.beginPath(); c.rect(0,0,512,512); c.clip()
      // Leave room for the tips, including the alpha-tested mip levels.
      c.translate(8,22); c.scale(.945,.913)
      const caps=[]
      const center=x=>256+11*Math.sin(x*.016+k)
      for(let i=0;i<28;i++) {
        const x=5+i*17
        stroke(c,x,center(x),x+17,center(x+17),21-.51*i,'#534c36')
      }
      for(let i=0;i<33;i++){
        const side=i%2?1:-1
        const t=(i+.58*rnd())/33
        const x=5+428*t,y=center(x)
        const spread=(.53+.47*rnd())*(1-t)**.64
        const dx=40+123*spread, dy=side*(15+spread*209)
        const angle=Math.atan2(dy,dx)
        stroke(c,x,y,x+dx,y+dy,6,'#293929')
        const load=k===0?.16:k===1?.49:.86
        const snowy=rnd()<load+.16*Math.sin(t*18+side)
        const start=.43*rnd(),tip=.67+.42*rnd()
        for(let j=0;j<14;j++){
          const q=(j+rnd()*.6)/14, u=x+dx*q, v=y+dy*q
          const l=Math.min(494-u,12+(18+32*rnd())*(1-t*.75))
          const a=angle+(j%2?-1:1)*(.42+rnd()*.69)
          const X=u+Math.cos(a)*l,Y=v+Math.sin(a)*l
          stroke(c,u,v,X,Y,6,'#253831')
          const shade=Math.min(5,Math.floor(4.8*rnd()+q))
          for(let m=0;m<14;m++){
            const f=m/14, px=u+(X-u)*f, py=v+(Y-v)*f
            const b=a+(m%2?-1:1)*(.45+rnd()*.88)
            const h=9+9*rnd()
            stroke(c,px,py,px+h*Math.cos(b),py+h*Math.sin(b),3,needles[shade])
          }
          if(snowy && q>start && q<tip && rnd()<.84) {
            const r=(13+17*rnd())*(1-q*.16)*(1-t*.22)
            caps.push({u:u+.24*(X-u),v:v+.24*(Y-v),r,a})
            if(rnd()<.61)caps.push({u:X,v:Y,r:r*.54,a})
          }
        }
      }
      cover.putImageData(new ImageData(branchSnow(caps,k),512),0,0)
      c.drawImage(layer,0,0)
      c.restore()
    }
    // Full-height ridged bark in the fourth tile. Preserve thin vertical
    // fissures when the trunk is reduced to a few pixels in the distance.
    c.fillStyle='#59463c'
    c.fillRect(512,512,512,512)
    c.beginPath();c.rect(512,512,512,512);c.clip()
    const bark=['#483938','#775e47','#322d2a','#806550','#564339','#977e63']
    for(let i=0;i<2400;i++){
      const x=519+rnd()*499,y=511+rnd()*516
      stroke(c,x,y,x+rnd()*13-6,y+6+rnd()*42,2+rnd()*11,bark[i%bark.length])
    }
  })
  const map = new THREE.CanvasTexture(foliage)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 2
  texture=map
  return map
}

// The four ten-metre models share the collision scale. Vary the habit of
// the whole tree, from low snow-laden firs to wind-pruned, open crowns.
const species = [
  {base:1.04,radius:1.92,tiers:20,snow:.79,taper:.74,droop:.27,curl:.1},
  {base:1.5, radius:1.47,tiers:22,snow:.55,taper:.59,droop:.55,curl:.05},
  {base:.67, radius:2.22,tiers:19,snow:.95,taper:.9, droop:.34,curl:.08},
  {base:2.83,radius:2.02,tiers:16,snow:.38,taper:.49,droop:.21,curl:.12}
]

function branches(variant) {
  const {base,radius,tiers,snow,taper,droop,curl}=species[variant]
  const rnd=rng(319+variant*3629)
  const boughs=[]
  for(let i=0;i<tiers;i++) {
    const t=(i+.67*rnd())/tiers
    const n=Math.floor(5.5+2.6*rnd()-2.1*t)
    const height=base+(10-base)*t
    const reach=(.78+.4*rnd())*radius*(1-t)**taper
    for(let j=0;j<n;j++) {
      const angle=2*Math.PI*(i*.382+(j+.67*rnd())/n)
      const x=Math.cos(angle), z=Math.sin(angle)
      const y=height+(.5-rnd())*(.87-.73*t)
      const shelter=.5+.29*x+.18*Math.sin(3*angle+height*.9)
      const length=Math.min(radius*1.13,.11+reach*(.59+.38*shelter+.4*rnd()))
      const tile=rnd()<snow+.33*(shelter-.4)+.12*t?(rnd()<snow?2:1):0
      const drop=length*(droop+.1*tile+.29*(rnd()-.5)-.17*t*t)
      const width=length*(.35+.21*rnd())
      const light=(.78+.36*rnd())*(.77+.32*t)
      const bend=length*(rnd()-.5)*.23
      boughs.push({x,z,y,length,drop,width,light,tile,bend,curl})
    }
  }
  // Short, upright shoots around the leader close its silhouette at distance.
  for(let i=0;i<9;i++){
    const a=2.4*i,t=i/9
    boughs.push({x:Math.cos(a),z:Math.sin(a),y:9.32+t*.65,length:.32-.23*t,
      width:.16-.09*t,drop:-.16*t,light:1.2,tile:i%3,bend:0,curl:.05})
  }
  return boughs
}

function crown(boughs) {
  const pos=[], uv=[], colors=[], idx=[]
  function vertex(x,y,z,tile,u,v,l) {
    pos.push(x,y,z)
    uv.push(.5*(tile%2)+.006+.488*u,(tile<2?.5:0)+.006+.488*v)
    colors.push(l,l,l)
  }
  function quad(a,b,c,d) { idx.push(a,b,c,c,d,a) }
  const sides=7
  for(const [y,r,l,v] of [[-.9,.21,.32,0],[.045,.19,.42,.43],[.36,.156,.91,.66],[.93,.15,.89,1],
    [2.35,.127,.75,0],[4.1,.096,.7,1],[10,.012,1,0]]) {
    for(let i=0;i<=sides;i++) {
      const a=i*Math.PI*2/sides, n=pos.length/3
      vertex(r*Math.cos(a),y,r*Math.sin(a),3,i/sides,v,l)
      if(i && n>sides)quad(n-sides-2,n-1,n,n-sides-1)
    }
  }
  // Trunk vertices have zero leverage. Each fan and its side spray share
  // one load centre so their tips respond together without tearing apart.
  const flex=new Array(pos.length/3*4).fill(0)
  // A sagging central rib with curled side sprays and a smaller hanging
  // fan on one flank, so the outline stays ragged even seen edge-on.
  for(const {x,z,y,length,drop,width,light,tile,bend,curl} of boughs) {
    const reach=.66*length,sweep=.66*.66*bend
    const weight=(.72+.14*tile)*Math.min(1,.34+.46*length)
    function point(t,offset,dy,k,u,v,l) {
      const d=length*t
      const h=y-drop*t-4*t*(1-t)*length*curl
      offset+=bend*t*t
      vertex(x*d+offset*z,h+dy,z*d-offset*x,k,u,v,l*light)
      flex.push(x*reach+sweep*z,y-.66*drop-.9*length*curl,z*reach-sweep*x,t*weight)
    }
    let n=pos.length/3
    // Stagger the lobes along the rib. Reverse the texture with the bend
    // so neighbouring snow loads do not all have the same outline.
    const flank=bend>0?1:-1,lean=bend/length
    for(let a=0;a<=2;a++) {
      const t=a*.5
      for(let side=-1;side<=1;side++,n++) {
        const offset=side*width*(a===0?.34:a===1?1:.6)
        const dy=-Math.abs(offset)*(.49+side*lean*1.35)
        const elbow=a===1?(side===0?.058*tile:-.07*side*x):0
        point(t+elbow,offset,dy,tile,t,(side*flank+1)*.5,(.5+.83*t)*(side?.91:1.17))
        if(a && side!==-1)quad(n-4,n-1,n,n-3)
      }
    }
    // A drooping side spray catches some of the load. Keep its outward
    // face on the outside for either bend and sample the whole silhouette.
    const cover=tile===2?1:0
    for(const t of [0,1]){
      const offset=flank*width*(.2+.56*t)
      point(.16+.83*t,offset,width*(.15-.31*t),cover,t,1,1.04)
      point(.12+.74*t,offset+flank*width*(.14+.19*t),-width*(.68+.54*t),cover,t,0,.66)
    }
    if(flank>0)quad(n,n+2,n+3,n+1)
    else quad(n,n+1,n+3,n+2)
  }
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  g.setAttribute('bough',new THREE.Float32BufferAttribute(flex,4))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export function forestGeometry(){
  return species.map((_,i)=>crown(branches(i)))
}

// Seen from below, a spray shows more of its evergreen underside through
// the translucent snow fringe. Apply the same response when baking cards.
function boughShade(shader){
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    if(!gl_FrontFacing){
      float snow=smoothstep(.085,.51,sampledDiffuseColor.g);
      diffuseColor.rgb*=mix(vec3(.96),vec3(.32,.4,.46),snow);
    }`)
}

// A passing sleeve deflects the loaded spray. A trunk strike also excites
// the surrounding tiers. The same vertices cast the alpha-tested shadow.
function flexBoughs(shader){
  shader.vertexShader=`
    attribute vec4 bough;
    attribute mat4 boughWave;
    attribute vec4 crownWind;
    vec3 bendBough(vec4 touch,vec4 impulse){
      vec3 d=bough.xyz-touch.xyz;
      float r2=dot(d,d);
      float gain=touch.w>0. ? .76/(1.+.46*r2)+.24/(1.+.13*d.y*d.y)
                           : 1.-smoothstep(.09,2.65,r2);
      vec2 axis=bough.xz*inversesqrt(max(.02,dot(bough.xz,bough.xz)));
      // Unloading lifts the drooping rib along a shallow arc. Limit
      // stretching along the rib while preserving the sideways push.
      float along=dot(axis,impulse.xz);
      vec3 move=impulse.xyz;
      move.y+=.12*along+impulse.w*dot(axis,vec2(.8,.6));
      move.xz+=(.41*move.y-.96*along)*axis;
      return move*(gain*bough.w);
    }
  `+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    // The trunk bows above the contact zone. Its outer sprays catch
    // shorter pulses, with opposite lift on opposite sides of the crown.
    float exposed=smoothstep(1.45,3.8,position.y*instanceMatrix[1].y);
    float h=clamp((position.y-1.7)/8.3,0.,1.);
    transformed.xz+=crownWind.xy*(exposed*h*h);
    transformed.y+=exposed*(dot(bough.xz,crownWind.zw)*bough.w
      -.22*h*dot(position.xz,crownWind.xy));
    if(boughWave[0].w!=0.&&bough.w>0.){
      transformed+=bendBough(boughWave[0],boughWave[1]);
      if(boughWave[2].w!=0.)transformed+=bendBough(boughWave[2],boughWave[3]);
    }`)
}

// Distant trees share four views of each model. Rebuild the atlas only
// when the weather changes the intensity of the main light.
function cardAtlas(scene,models,material,focus) {
  const target=new THREE.WebGLRenderTarget(1024,512*models.length,{
    generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter
  })
  const stage=new THREE.Scene()
  const sun=new THREE.DirectionalLight()
  const sky=new THREE.HemisphereLight()
  const light=scene.children.find(m=>m.isDirectionalLight)??sun
  const ambient=scene.children.find(m=>m.isHemisphereLight)??sky
  const branches=material.clone()
  branches.alphaToCoverage=false
  branches.onBeforeCompile=boughShade
  stage.add(sun,sky)
  const width=8,height=14
  const camera=new THREE.OrthographicCamera(-width/2,3.5*width,models.length*height-3,-3,.1,22)
  camera.position.z=10
  for(const [i,g] of models.entries())for(let column=0;column<4;column++) {
    const tree=new THREE.Mesh(g,branches)
    tree.position.set(column*width,i*height,0)
    tree.rotation.y=column*Math.PI/2
    stage.add(tree)
  }
  const previous=scene.onBeforeRender
  let intensity
  scene.onBeforeRender=function(renderer,root,view,output){
    previous.call(this,renderer,root,view,output)
    // Bake under open sky so the skier crossing a mountain shadow does
    // not dim the entire forest. Each tree gets its own local shade.
    const daylight=scene.userData.sunlight??light.intensity
    if(intensity===daylight)return
    intensity=sun.intensity=daylight
    sun.color.copy(light.color)
    sun.position.subVectors(light.position,light.target.position)
    sky.color.copy(ambient.color)
    sky.groundColor.copy(ambient.groundColor)
    sky.intensity=ambient.intensity
    const alpha=renderer.getClearAlpha()
    renderer.setClearAlpha(0)
    renderer.setRenderTarget(target)
    try{
      renderer.render(stage,camera)
    }finally{
      renderer.setRenderTarget(output)
      renderer.setClearAlpha(alpha)
    }
  }
  const mat=new THREE.MeshBasicMaterial({map:target.texture,alphaTest:.29,side:THREE.DoubleSide})
  mat.addEventListener('dispose',function dispose(){
    mat.removeEventListener('dispose',dispose)
    scene.onBeforeRender=previous
    target.dispose()
    branches.dispose()
  })
  transition(mat,true,focus)
  return index=>{
    // Crop into the margins so that coarse mip levels do not sample
    // the branches extending below the neighbouring row's snow line.
    const g=new THREE.PlaneGeometry(7,12).translate(0,4.5,0)
    const uv=g.attributes.uv
    for(let i=0;i<uv.count;i++)uv.setXY(i,(uv.getX(i)*7+.5)/width,(index+(uv.getY(i)*12+1.5)/height)/models.length)
    return [g,mat]
  }
}

// Use multisample coverage to soften both needles and the change to a
// billboard. Retain complementary screen-door masks on single-sample GPUs.
const lodStart=24, lodScale=16, lodSpan=12
function transition(material,card,focus,beam) {
  material.alphaToCoverage=true
  material.onBeforeCompile=(shader,renderer)=>{
    const msaa=renderer.getContextAttributes().antialias
    shader.uniforms.forestCenter=focus
    const column=card?'attribute float azimuth;':''
    const common='uniform vec4 forestCenter; varying float blend;\n'+(card?'':'varying float screenTree;\n')
    shader.vertexShader=column+common+shader.vertexShader.replace('#include <project_vertex>',`
      vec3 trunk=instanceMatrix[3].xyz;
      float range=length(trunk.xz-forestCenter.xz);
      float start=${lodStart}.+${lodScale}.*instanceMatrix[1].y;
      blend=smoothstep(start,start+${lodSpan}.,range);
      ${card?`
        // Retire a card before it reaches the outer edge of the pool.
        // The pool can be up to a few metres ahead or behind on a seek.
        blend*=1.-smoothstep(484.,542.,range);
        vMapUv.x=.25*(vMapUv.x+azimuth);
        vec3 axis=normalize(vec3(cameraPosition.z-trunk.z,0.,trunk.x-cameraPosition.x));
        vec3 vertex=trunk+axis*transformed.x*length(instanceMatrix[0].xz)+instanceMatrix[1].xyz*transformed.y;
        vec4 mvPosition=modelViewMatrix*vec4(vertex,1.);
        gl_Position=projectionMatrix*mvPosition;`:`
        #include <project_vertex>
        screenTree=1.;
        if(abs(forestCenter.w)>.5&&range<22.){
          vec2 arm=forestCenter.xz-cameraPosition.xz;
          float reach=max(.1,length(arm));
          vec2 direction=arm/reach,relative=trunk.xz-cameraPosition.xz;
          float along=dot(relative,direction);
          float across=length(relative-along*direction);
          if(forestCenter.w<0.){
            // In a photo keep the trunk and its crown together if the
            // trunk itself crosses the sight line. Preserve side trees.
            float t=clamp(along/reach,0.,1.);
            float height=mix(cameraPosition.y,forestCenter.y,t)-trunk.y;
            float zone=smoothstep(-1.,.2,along)*(1.-smoothstep(reach-1.2,reach-.1,along));
            float radius=.19*length(instanceMatrix[0].xz)+.42*max(.25,t);
            if(height>-.3&&height<10.*instanceMatrix[1].y)
              screenTree=1.-zone*(1.-smoothstep(radius-.13,radius+.15,across));
            // The main fan and drooping sprays share a centre. Clear a
            // whole spray in front of the rider without cutting its rib.
            if(bough.y>0.){
              vec3 rider=-(viewMatrix*vec4(forestCenter.xyz,1.)).xyz;
              vec3 spray=-(modelViewMatrix*(instanceMatrix*vec4(bough.xyz,1.))).xyz;
              float depth=spray.z/max(1.,rider.z);
              float gap=length((spray.xy-rider.xy*depth)*vec2(1.,.64))/max(.58,depth);
              float behind=smoothstep(-.38,.31,spray.z-rider.z);
              screenTree*=mix(smoothstep(.9,1.42,gap),1.,behind);
            }
          }else{
            // Chase cameras need a wider margin for fast passes.
            float zone=smoothstep(-3.,.5,along)*(1.-smoothstep(reach-3.2,reach-.3,along));
            float radius=1.35+1.1*length(instanceMatrix[0].xz);
            screenTree=1.-zone*(1.-smoothstep(radius-.65,radius+1.4,across));
          }
          if(screenTree<.005)gl_Position=vec4(2.,2.,2.,1.);
        }`}`)
    shader.fragmentShader=common+shader.fragmentShader.replace('#include <alphatest_fragment>',`
      ${card?'diffuseColor.rgb*=.75/max(.75,diffuseColor.a);':''}
      if(diffuseColor.a<alphaTest)discard;
      float threshold=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
      float coverage=${card?'blend':'1.-blend'};
      float mask=(${card?'threshold':'1.-threshold'})*${msaa?'.14':'.69'};
      if(coverage<=mask)discard;
      diffuseColor.a=${msaa?'smoothstep(mask,mask+.54,coverage) * smoothstep(.25,.65,diffuseColor.a)':'1.'};
      ${card?'':`
        // Peel away needles between the lens and the skier. Never
        // remove a trunk ahead of the skier from the steering view.
        if(vViewPosition.z<20.){
          bool photo=forestCenter.w<0.;
          vec3 rider=-(viewMatrix*vec4(forestCenter.xyz,1.)).xyz;
          float show=smoothstep(.72,1.72,vViewPosition.z);
          if(rider.z>1.5&&vViewPosition.z<rider.z+.25){
            float depth=vViewPosition.z/rider.z;
            vec2 offset=vViewPosition.xy-rider.xy*depth;
            float distance=length(offset*vec2(1.,.63))/max(.58,depth);
            float center=min(screenTree,smoothstep(.79,photo?1.22:1.55,distance/(1.+max(0.,forestCenter.w))));
            show*=mix(center,1.,smoothstep(photo?-.14:-.45,.25,vViewPosition.z-rider.z));
          }
          if(photo){
            // The live pixel mask is conspicuous in a still. Use sample
            // coverage at the remaining tips or clip on single-sample GPUs.
            show=min(show,screenTree);
            if(show<.32)discard;
            if(${msaa})diffuseColor.a*=smoothstep(.32,.77,show);
            else if(show<.54)discard;
          }else if(${msaa}&&forestCenter.w>.5){
            if(show<.15)discard;
            diffuseColor.a*=smoothstep(.15+.15*threshold,.85+.15*threshold,show);
          }else if(show<=threshold)discard;
        }
      `}`)
    // Keep thin sunlit boughs distinct as the card starts mipmapping.
    if(card)shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
      'diffuseColor*=texture2D(map,vMapUv,-.43);')
    else{
      flexBoughs(shader)
      boughShade(shader)
      lightSurface(shader,beam)
    }
  }
}

// Smoothly varying shelter across the mountainside sets the boundaries of
// glades. Jitter individual trunks independently within each patch of forest.
function groveField(random) {
  const table=Float32Array.from({length:4096},random)
  const at=(x,y)=>table[(x&63)+64*(y&63)]
  return (x,y)=>{
    const i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j)
    return ((1-u)*at(i,j)+u*at(i+1,j))*(1-v)+((1-u)*at(i,j+1)+u*at(i+1,j+1))*v
  }
}

export function forestLayout(world) {
  const random=rng(1736012 ^ world.seed)
  const field=groveField(random)
  const trees=[], obstacles=[]
  const sites=world.explore?[]:lodgeSites(world)
  const icefall=world.index===1
  const bed=world.pisteBed??world.height
  const surface={}
  function plant(x,s,size,variant,ground=bed(x,s)) {
    if(s<250 && s>-50 && Math.abs(x+32)<5.8)return
    for(const lot of sites)if(Math.abs(x-lot.x)<8 && Math.abs(s-lot.s)<8)return
    const scale=size*.1
    const width=scale*(.78+random()*.42)
    const angle=random()*Math.PI*2
    const lean=scale*(random()-.44)*.092
    const shade=.67+random()*.58
    const tint=new THREE.Color(shade,shade*(1+.06*random()),shade*(.97+.15*random()))
    // Sample the original bed for shelter, then reject cliffs *after* the
    // final random draw. A new ridge must not reshuffle trees on the run.
    let y=ground
    if(world.explore&&world.clearing(x,s))return
    const margin=world.explore?Math.abs(world.trail(x,s))-13:Math.abs(x-world.center(s))-world.width(s)
    if(world.index===0 && bed!==world.height && margin>23) {
      // Leave the view over the exposed side of the saddle open. Probe
      // below the crest so this follows either side as the ridge winds.
      const flank=world.center(s)+Math.sign(x-world.center(s))*(world.width(s)+96)
      const open=smooth((bed(flank,s)-world.height(flank,s)-18)/49)
      if(field(x/12,s/19)<.88*open)return
    }
    if(bed!==world.height && margin>28){
      y=world.height(x,s,surface)
      if(surface.ice>0 || y-world.base(s)>25)return
      const dx=world.height(x+1,s)-world.height(x-1,s)
      const ds=world.height(x,s+1)-world.height(x,s-1)
      if(dx*dx+ds*ds>4)return
    }
    // Shorter lateral growth on the very edge keeps the longest sprays
    // clear of skiers on the inside of a bend. Keep the collision radius.
    let spread=width
    if(margin<7&&!world.explore) {
      const side=Math.sign(x-world.center(s))
      const edge=d=>world.center(s+d)+side*world.width(s+d)
      const normal=Math.hypot(1,(edge(4)-edge(-4))/8)
      spread=Math.min(spread,(margin-.13)/(normal*1.32*species[variant].radius))
    }
    const matrix=new THREE.Matrix4().makeRotationY(angle)
    matrix.scale(new THREE.Vector3(spread,scale,spread)).setPosition(x,y,-s)
    matrix.elements[4]=lean
    // The pool updates in 3 m steps along two axes. Overlap by 5 m so the
    // shader always has both representations during the transition.
    const change=lodStart+lodScale*scale
    // Bake in the nearest view from the normal downhill approach. Changing
    // this angle per frame would flip the crown while the skier turns.
    const lateral=world.explore?world.trail(x,s):x-world.center(s)
    const ahead=5+Math.sqrt(Math.max(0,(change+lodSpan*.5)**2-lateral**2))
    const bearing=Math.atan2(world.explore?-lateral:world.center(s-ahead)-x,ahead)
    const azimuth=(4+Math.round(2*(angle-bearing)/Math.PI))%4
    trees.push({x,s,matrix,variant,tint,azimuth,near:(change+lodSpan+5)**2,far:(change-5)**2})
    obstacles.push({x,s,r:.15*width+.08,y,height:size,crown:width*species[variant].radius})
  }
  if(world.index===0) {
    // An open saddle at the start, framed by two small clumps.
    for(const [s,side,gap,size,variant] of [
      [27,-1,2.6,10,0],[33,-1,3,4,2],[45,1,3,7,3],[49,1,5,4.5,2]
    ])plant(world.center(s)+side*(world.width(s)+gap),s,size,variant)
  }
  if(world.explore){
    // Keep open glades between stands. Vegetation follows altitude and
    // exposure instead of an artificial strip along each groomed path.
    const grid=7.4,sites=[...world.places,...world.stops]
    for(let row=-160;row<world.length+285;row+=grid){
      const nearby=sites.filter(o=>Math.abs(o.s-row)<74)
      for(let col=-815;col<815;col+=grid){
        const x=col+grid*random(),s=row+grid*random()
        if(s>world.length+7&&s<world.length+165&&Math.abs(x)<308)continue
        if(Math.abs(world.trail(x,s))<18||world.lakeRadius(x,s)<1.65)continue
        if(nearby.some(o=>Math.abs(x-o.x)<(o.kind==='viaduct'?178:o.kind?62:80)&&
          Math.abs(s-o.s)<(o.kind==='viaduct'?12:o.kind?62:38)))continue
        const grove=.65*field(x/65,s/95)+.35*field(x/21,s/32)
        const cover=smooth((grove-.32)*2.7)
        const zone=.21+.79*smooth((s+310*(grove-.5)-70)/1800)
        if(random()>zone*(.033+.6*cover))continue
        const y=bed(x,s)
        if(y-world.base(s)>23&&s<world.length+165)continue
        const size=(3+12*random()**.82)*(.55+.45*zone)*(.8+.2*cover)
        plant(x,s,size,size<4.5?2:Math.floor(random()*species.length),y)
      }
    }
    trees.sort((a,b)=>a.s-b.s)
    return {trees,obstacles}
  }
  const grid=5.1
  for(let s0=-75;s0<world.length+245;s0+=grid) {
    for(let x0=-269;x0<269;x0+=grid) {
      const x=x0+grid*(.11+.78*random()),s=s0+grid*(.11+.78*random())
      const dx=Math.abs(x-world.center(s))-world.width(s)
      if(dx<1.7 || dx>184)continue
      const grove=field(x/47,s/67)*.66+field(x/16,s/21)*.34
      const cover=smooth((grove-.28)*2.55)
      // At Icefall the exposed headwall gives way to sheltered trees lower
      // down.
      const descent=icefall?smooth((s-135+110*(grove-.5))/715):1
      const opening=world.index===0?(1-smooth((s-105)/155))*(1-smooth((Math.abs(x)-32-.13*s)/33)):0
      const band=1-smooth((dx-62+40*(.5-grove))/68)
      const density=.045+.71*cover
      if(random()>=density*descent*band*(1-opening))continue
      const y=bed(x,s)
      const altitude=y-world.base(s)
      const shelter=1-smooth((altitude-12+13*(.5-grove))/16)
      if(random()>=shelter)continue
      const size=(2.8+12.4*random()**.88)
        *(.38+.62*descent)*(.52+.48*shelter)*(.81+.19*cover)
      if(dx<Math.max(1.7,size*.22))continue
      const variant=size<4.5?2:Math.floor(random()*species.length)
      plant(x,s,size,variant,y)
    }
  }
  trees.sort((a,b)=>a.s-b.s)
  return {trees,obstacles}
}

// The colour atlas needs a canvas, so prepare it on the main thread
// while the workers are sampling the snow and distant mountain light.
export function prepareForest(world){
  return {...forestLayout(world),map:branchMap(),models:forestGeometry()}
}

export function createForest(scene,world,prepared=prepareForest(world)) {
  const {trees,obstacles,map,models}=prepared
  const mat=new THREE.MeshLambertMaterial({
    map, vertexColors:true, alphaTest:.27, side:THREE.DoubleSide,
    shadowSide:THREE.DoubleSide
  })
  const focus={value:new THREE.Vector4()}
  transition(mat,false,focus,scene.userData.beam)
  const depth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking})
  depth.onBeforeCompile=flexBoughs
  mat.addEventListener('dispose',function dispose(){
    mat.removeEventListener('dispose',dispose)
    depth.dispose()
  })
  const near=[],far=[]
  const group=new THREE.Group()
  group.name='Spruce glades'
  scene.add(group)
  function pool(g,m,capacity,close) {
    const mesh=new THREE.InstancedMesh(g,m,capacity)
    mesh.frustumCulled=false
    mesh.castShadow=mesh.receiveShadow=close
    mesh.setColorAt(0,new THREE.Color())
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
    if(close){
      mesh.customDepthMaterial=depth
      mesh.userData.trees=[]
      // Two pairs of vec4 per instance. A brush can still be ringing
      // when the skier reaches the trunk a fraction of a second later.
      g.setAttribute('boughWave',new THREE.InstancedBufferAttribute(
        new Float32Array(capacity*16),16).setUsage(THREE.DynamicDrawUsage))
      g.setAttribute('crownWind',new THREE.InstancedBufferAttribute(
        new Float32Array(capacity*4),4).setUsage(THREE.DynamicDrawUsage))
    }else g.setAttribute('azimuth',new THREE.InstancedBufferAttribute(
      new Float32Array(capacity),1).setUsage(THREE.DynamicDrawUsage))
    mesh.count=0
    group.add(mesh)
    return mesh
  }
  const distant=cardAtlas(scene,models,mat,focus)
  for(const [i,model] of models.entries()) {
    near.push(pool(model,mat,160,true))
    far.push(pool(...distant(i),2500,false))
  }
  const {shadowAt}=scene.userData
  const shaded=new THREE.Color()
  let weather
  function add(mesh,tree) {
    if(mesh.count>=mesh.instanceMatrix.count)return
    mesh.setMatrixAt(mesh.count,tree.matrix)
    if(mesh.castShadow)mesh.userData.trees.push(tree)
    mesh.geometry.attributes.azimuth?.setX(mesh.count,tree.azimuth)
    let tint=tree.tint
    if(shadowAt && !mesh.castShadow) {
      const shade=shadowAt(tree.x,tree.s,weather)
      // The ambient sky still reaches needles that lose direct sunlight.
      tint=shaded.setRGB(1-.48*shade,1-.39*shade,1-.28*shade).multiply(tint)
    }
    mesh.setColorAt(mesh.count++,tint)
  }
  const all=[...near,...far]
  let lastZ=-Infinity,lastX=-Infinity,first=0,lastBehind
  function update(s,x=world.center(s),y=world.height(x,s),behind=105,view=false) {
    focus.value.set(x,y+.87,-s,view==='photo'?-1:view?1:0)
    // Pool membership also selects the shadow casters. Anchor its cells
    // to the slope so seeking from either direction selects the same set.
    s=Math.round(s/3)*3
    x=Math.round(x/3)*3
    if(s===lastZ&&x===lastX&&weather===scene.userData.weather&&behind===lastBehind)return
    weather=scene.userData.weather
    lastZ=s; lastX=x; lastBehind=behind
    for(const m of all)m.count=0
    for(const m of near)m.userData.trees.length=0
    while(first>0 && trees[first-1].s>=s-behind)first--
    while(first<trees.length && trees[first].s<s-behind)first++
    for(let i=first;i<trees.length;i++) {
      const tree=trees[i],ds=tree.s-s
      if(ds>550)break
      const d2=(x-tree.x)**2+ds*ds
      if(d2<tree.near)add(near[tree.variant],tree)
      if(d2>tree.far && d2<550**2)add(far[tree.variant],tree)
    }
    for(const m of all)if(m.count) {
      for(const a of [m.instanceMatrix,m.instanceColor,m.geometry.attributes.azimuth]){
        if(!a)continue
        a.clearUpdateRanges()
        a.addUpdateRange(0,m.count*a.itemSize)
        a.needsUpdate=true
      }
    }
  }
  // Resolve wind once per nearby tree. The atlas is still, so bring each
  // crown back to rest before its silhouette starts blending into a card.
  const gust={}
  function sway(mesh,t){
    const wind=mesh.geometry.attributes.crownWind
    for(let i=0;i<mesh.count;i++){
      const {x,s,matrix}=mesh.userData.trees[i]
      const e=matrix.elements,scale=e[5]
      const range=Math.sqrt((x-focus.value.x)**2+(s+focus.value.z)**2)
      const weight=smooth((lodStart+lodScale*scale-range)/lodSpan)
      if(!weight){wind.setXYZW(i,0,0,0,0);continue}
      mountainWind(t-.18*scale,weather,x,s,gust)
      // Convert the displacement to local axes, undoing tree width.
      const phase=1.78*x+.81*s+t*(2.1-.47*scale)
      const gain=(.071+.018*Math.sin(phase))*weight*scale/(e[0]**2+e[2]**2)
      const flutter=.068*weight*gust.power
      wind.setXYZW(i,gain*(e[0]*gust.x+e[2]*gust.z),gain*(e[8]*gust.x+e[10]*gust.z),
        flutter*Math.sin(phase*2.37),flutter*Math.cos(phase*2.83))
    }
    wind.clearUpdateRanges()
    wind.addUpdateRange(0,mesh.count*4)
    wind.needsUpdate=true
  }
  // Rebuild the active impulses from absolute time, including on a seek.
  // Tree identity survives changes to the near pool's order and membership.
  const inverse=new THREE.Matrix4(),point=new THREE.Vector3(),push=new THREE.Vector3()
  let active=0
  function shake(events,t){
    for(const mesh of near)if(mesh.count)sway(mesh,t)
    const previous=active
    active=0
    for(let i=0;i<near.length;i++)if(previous&(1<<i))near[i].geometry.attributes.boughWave.array.fill(0)
    for(let i=events.length-1;i>=0;i--){
      const event=events[i],age=t-event.time
      if(age>=1.6)break
      if(age<=0||!event.strength)continue
      const {tree,hit,dx,dz,x,y,z,seed}=event
      const mesh=near[tree.variant],slot=mesh.userData.trees.indexOf(tree)
      if(slot<0)continue
      const data=mesh.geometry.attributes.boughWave.array
      let j=slot*16
      if(data[j+3])j+=8
      if(data[j+3])continue
      active|=1<<tree.variant
      inverse.copy(tree.matrix).invert()
      point.set(x,y,z).applyMatrix4(inverse).toArray(data,j)
      data[j+3]=hit?1:-1
      const phase=age*((hit?15:19)+1.7*Math.sin(seed*11.3))
      const decay=event.strength*Math.exp(-(hit?2.9:3.9)*age)*smooth((1.6-age)/.32)
      push.set(dx,0,dz).transformDirection(inverse).multiplyScalar(.49*decay*Math.sin(phase))
      push.y=.34*decay*Math.sin(phase*1.21)
      push.toArray(data,j+4)
      data[j+7]=.15*decay*Math.sin(phase*1.62)
    }
    for(let i=0;i<near.length;i++)if((previous|active)&(1<<i))near[i].geometry.attributes.boughWave.needsUpdate=true
  }
  update(0)
  return {obstacles,update,trees,models,shake}
}
