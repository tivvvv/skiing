import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {lampAt} from './lamplight.js'
import {goggles,mirror,buckle} from './goggles.js'
import {createHistory} from './history.js'
import {basketOffset,gripPitch,poleLength,poleRig} from './poles.js'

// Dimensions are in metres. Each rigid piece is batched once, including its
// trim. Only the hem and the gathers at the knees and elbows bend.
const V = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z)
const up = V(0,1,0), pi = Math.PI
const black=0x101920, ink=0x182b38, navy=0x2a4052, blue=0x3a5669
const orange=0xff5017, red=0xac2a16, ember=0xe43913, light=0xff791d
const frost=0xfff9e9, grey=0x8b9ba6, lime=0xffda62
const {clamp,lerp,smoothstep}=THREE.MathUtils

function detailTexture(data,w,h) {
  const map=new THREE.DataTexture(data,w,h)
  map.minFilter=THREE.LinearMipmapLinearFilter
  map.magFilter=THREE.LinearFilter
  map.generateMipmaps=true
  map.anisotropy=4
  map.needsUpdate=true
  return map
}

// Tangent-space nylon with broad crushed fibres, fine twill and a square
// reinforcement every 9 mm. One mipmapped sample carries relief and dye.
let weave
function ripstop(){
  const size=256
  if(!weave){
    const pix=new Uint8Array(size*size*4)
    const heights=new Float32Array(size*size)
    let seed=32767
    const rand=()=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      return seed/4294967296-.5
    }
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const u=x*2*pi/size,v=y*2*pi/size
      const long=Math.sin(u*4+v*7+Math.sin(v*3)+1.3*Math.cos(u*3-v*4))
      const twist=Math.cos(u*8-v*10+.86*Math.cos(v*4+u*3))
      const thread=Math.sin((x+2*y)*pi*.5)
      const rib=x%16===0||y%16===0
      const k=y*size+x
      heights[k]=.51*long+.32*twist+.07*thread+(rib?.21:0)+.43*rand()
      pix[4*k+3]=clamp(229+rand()*80+22*thread+(rib?26:0)+4*long+3*twist,0,255)
    }
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const k=(y*size+x)*4
      const a=heights[y*size+(x+size-1)%size]-heights[y*size+(x+1)%size]
      const b=heights[(y+size-1)%size*size+x]-heights[(y+1)%size*size+x]
      const w=127/Math.sqrt(1+a*a+b*b)
      pix[k]=128+w*a;pix[k+1]=128+w*b;pix[k+2]=128+w
    }
    weave=pix
  }
  const map=detailTexture(weave,size,size)
  map.wrapS=map.wrapT=THREE.RepeatWrapping
  return map
}

// Stations are [longitudinal position, half-width, camber] in metres.
// Both the steel edges and the ink follow this sidecut through the rocker.
const skiStations=[[-1.01,.014,.156],[-1.005,.031,.147],[-.987,.05,.119],
  [-.965,.061,.089],[-.938,.065,.062],[-.895,.067,.041],[-.85,.067,.029],
  [-.748,.065,.014],[-.6,.06,.011],[-.205,.05,.015],[.147,.05,.015],[.59,.058,.011],
  [.666,.058,.014],[.717,.056,.026],[.741,.054,.037],[.747,.046,.039]]
const boardStations=[[-.864,.009,.094],[-.86,.041,.091],[-.851,.066,.085],
  [-.838,.091,.076],[-.822,.113,.067],[-.802,.131,.056],[-.777,.145,.044],
  [-.751,.152,.032],[-.724,.155,.023],[-.64,.156,.011],[-.55,.153,.01],
  [-.37,.144,.013],[0,.134,.021],[.38,.144,.012],[.55,.151,.01],
  [.64,.153,.012],[.718,.148,.027],[.745,.137,.037],[.765,.12,.045],
  [.78,.098,.052],[.79,.072,.056],[.797,.04,.059],[.799,.013,.061]]

// A pair of original top-sheet prints share a single mipmapped atlas.
// The skis mirror each other. Unprinted parts sample the white left margin.
const printScale=1/.0015,printW=320,printH=1280,printStart=-1.08
const skiAxis=56,boardAxis=211
// A tile fits ahead of the snowboard graphic, with a gutter for filtering.
const crystalX=112,crystalY=4,crystalSize=128

// Approximate the signed distance to the rails along each scan line. Projecting
// onto the inclined edge keeps the pinstripe narrow around a rounded nose.
function sidecut(rows,z) {
  let i=1
  while(i<rows.length-1&&z>rows[i][0])i++
  const [a,w]=rows[i-1],[b,v]=rows[i]
  const slope=(v-w)/(b-a),width=w+(z-a)*slope
  const end=Math.min(z-rows[0][0],rows.at(-1)[0]-z)
  const normal=1/Math.hypot(1,slope)
  return x=>Math.min(end,(width-Math.abs(x))*normal)
}

let graphics
function topPrint(){
  if(!graphics){
    graphics=new Uint8Array(printW*printH*4)
    // Three scales of granular snow pack into the rim and around the
    // bindings. Bake the coverage into the spare alpha channel, once.
    const seeds=new Float32Array(128*128)
    let state=7123
    for(let i=0;i<seeds.length;i++){
      state=(Math.imul(1664525,state)+1013904223)>>>0
      seeds[i]=state/4294967296
    }
    function noise(x,y,period=128){
      const mask=period-1
      const i=Math.floor(x),j=Math.floor(y),a=(j&mask)*128,b=((j+1)&mask)*128
      const l=i&mask,r=(i+1)&mask
      return lerp(lerp(seeds[a+l],seeds[a+r],x-i),lerp(seeds[b+l],seeds[b+r],x-i),y-j)
    }
    for(let j=0;j<printH;j++){
      const z=(j+.5)/printScale+printStart,front=z<0,d=Math.abs(z)
      const ski=sidecut(skiStations,z),snowboard=sidecut(boardStations,z)
      graphics.fill(255,j*printW*4,(j*printW+8)*4)
      for(let i=8;i<printW;i++){
        const board=i>=104,x=(i+.5-(board?boardAxis:skiAxis))/printScale
        const edge=(board?snowboard:ski)(x),k=(j*printW+i)*4
        // Leave a full guard band for the mipmaps outside each cutout.
        if(edge<-.012)continue
        const u=x/(board?.155:.066),span=board?(front?.65:.6):(front?.824:.573)
        const accent=board?(front?0x18d4c8:0x76e0ee):orange
        const base=board?0x076374:0x193446
        const fade=board?0x008499:0x295166
        const line=d-span+.059*u
        // Offset contour lines, cap protector, racing stripe and pinstripes.
        const dx=x*.83-.11,dz=d-.48
        const contour=56*(Math.sqrt(dx*dx+dz*dz)+.01*Math.sin(31*d+22*x))
        let color=contour%1<.09?fade:base
        if(line>-.176&&line<-.153)color=ink
        if(u>.38&&u<.63&&d>.13)color=accent
        if(u>.286&&u<.33&&d>.23)color=frost
        if(line>-.132)color=ink
        if(line>-.107&&line<-.081)color=accent
        if(line>-.073&&line<-.063)color=frost
        if(line>-.057&&line<-.048)color=board?orange:lime
        if(line>-.018)color=accent
        // Snowy summit over two half-tone faces, aligned with the pack patch.
        const peak=d-span-(board?.137:.124)+.084*Math.abs(u)
        const facet=line>-.018&&peak<-.043&&Math.abs(u)<.62
        if(facet)color=board?(u>0?0x10bfbf:0x0a98a0):(u>0?0xe34818:0xc73915)
        if(peak<0&&peak>-.044&&Math.abs(u)<.62){
          color=peak>-.016?frost:u>0?base:ink
        }
        if(board&&peak<-.035&&peak>-.042&&u>.32&&u<.62)color=orange
        if(d<span-.2&&d>span-.29&&Math.abs(u+.47)<(j%12<2?.155:.09)&&j%4<2)color=grey
        // Graphite perimeter, inset foil, nose guard and a fine herringbone
        // under clear varnish. Small hard crystals interrupt the reflection.
        if(edge<.0055)color=edge>.003?0xadcad2:ink
        if(board&&edge>.007&&edge<.011&&d>(front?.762:.716))color=orange
        if(!board&&z<-.961+.01*u*u)color=z<-.968+.01*u*u?ink:0x778d9a
        const fine=seeds[(j&127)*128+(i&127)],coarse=noise(i/21,j/29),flake=noise(i/5,j/6)
        const ridges=(Math.abs(i-(board?boardAxis:skiAxis))+j)%6
        const relief=facet&&contour%1<.16?.17:0
        const gloss=.89+.14*fine+.11*coarse+(ridges<2?.052:-.025)+.051*Math.sin(i*.16+j*.013)+relief
        const rim=1-smoothstep(edge,.002,board?.04:.024)
        const boot=1-smoothstep(board?Math.abs(d-.279):d,board?.079:.22,board?.177:.35)
        const clumps=.49*coarse+.36*flake+.35*fine+.36*rim+.22*boot
        const dust=smoothstep(clumps,.89,1.19)
        graphics[k]=Math.min(255,(color>>16)*gloss)
        graphics[k+1]=Math.min(255,((color>>8)&255)*gloss)
        graphics[k+2]=Math.min(255,(color&255)*gloss)
        graphics[k+3]=255*dust
      }
    }
    // The boot and gaiter share the board's granular pattern. Store a
    // seamless mix of clumps, flakes and specks in the linear alpha channel.
    for(let j=-4;j<crystalSize+4;j++)for(let i=-4;i<crystalSize+4;i++){
      const k=((j+crystalY)*printW+i+crystalX)*4
      const x=i&127,y=j&127
      const mass=noise(x/16,y/16,8),flake=noise(x/4,y/4,32),speck=seeds[y*128+x]
      graphics[k]=255*Math.sqrt(mass)
      graphics[k+1]=255*Math.sqrt(speck)
      graphics[k+2]=255*Math.sqrt(flake)
      graphics[k+3]=255*(.41*mass+.32*flake+.27*speck)
    }
  }
  const map=detailTexture(graphics,printW,printH)
  map.colorSpace=THREE.SRGBColorSpace
  return map
}

// Thin rim from the snowy surroundings and a warmer glint on the sunward
// fabric. Use the scene light so the fill follows the time of day.
function makeMaterial(hard,night,spill,icing,drift,sky) {
  const mat=new THREE.MeshPhongMaterial({
    vertexColors:true,specular:hard?0x4e5360:0x221e1e,shininess:hard?50:13
  })
  if(sky)mat.customProgramCacheKey=()=>'rider-goggles'
  mat.onBeforeCompile=shader=>{
    shader.uniforms.rim={value:hard?.105:.044}
    shader.uniforms.moonlit=night
    shader.uniforms.spill=spill
    if(icing)shader.uniforms.icing=icing
    shader.fragmentShader='uniform float rim;uniform bool moonlit;uniform vec3 spill;uniform float icing;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #ifdef USE_MAP
          vec4 ink=texture2D(map,vMapUv);
          float printed=step(.01,vMapUv.y);
          float powder=printed*min(1.,ink.a*icing);
          diffuseColor.rgb*=mix(ink.rgb,vec3(.73,.83,.94),powder);
        #endif`)
      .replace('#include <specularmap_fragment>',`
        #include <specularmap_fragment>
        #ifdef USE_MAP
          specularStrength*=1.-.92*powder;
        #endif`)
      .replace('#include <normal_fragment_maps>',`
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec4 woven=texture2D(normalMap,vNormalMapUv);
          vec3 grain=woven.xyz*2.-1.;
          grain.xy*=.225+.118*dust.w;
          normal=normalize(tbn*grain);
          diffuseColor.rgb*=woven.a;
        #endif`)
      .replace('#include <opaque_fragment>',`
        vec3 view=normalize(vViewPosition);
        float grazing=pow(1.0-saturate(dot(view,normal)),3.0);
        vec3 bounce=reflectedLight.indirectDiffuse / max(diffuseColor.rgb,vec3(.012));
        vec3 sheen=bounce*vec3(.7,.86,1.);
        #if NUM_DIR_LIGHTS > 0
          vec3 sun=directionalLights[0].direction;
          float key=smoothstep(-.28,.8,dot(sun,normal));
          sheen+=directionalLights[0].color * key * (.5+saturate(-dot(sun,view)));
          if(moonlit){
            // Snow bounce preserves the jacket's warm dye in a blue valley.
            // A narrow key along the moonward contour separates the pack.
            float wrap=smoothstep(-.84,.76,dot(normal,normalize(vec3(-.36,.58,.74))));
            outgoingLight+=diffuseColor.rgb*vec3(.276,.284,.296)*(.31+.69*wrap);
            float edge=pow(1.-saturate(dot(view,normal)),1.68);
            outgoingLight+=directionalLights[0].color*edge*(.037+.59*key);
            if(spill.y>0.){
              vec3 source=mat3(viewMatrix)*normalize(spill);
              float light=.26+.98*saturate(dot(source,normal));
              outgoingLight+=spill.y*vec3(1.,.48,.16)*(light*diffuseColor.rgb+.53*edge);
            }
          }
        #endif
        #ifdef USE_MAP
          // Smooth clearcoat picks up a cool sky and the brighter snowfield.
          vec3 ray=inverseTransformDirection(reflect(-view,normal),viewMatrix);
          vec3 sky=mix(vec3(1.),vec3(.22,.52,1.),smoothstep(.02,.58,ray.y));
          outgoingLight+=bounce*sky*(.048+.36*grazing)*(printed-powder);
        #endif
        outgoingLight+=rim*grazing*sheen;
        #include <opaque_fragment>
      `)
    if(sky)mirror(shader,sky)
    if(drift){
      shader.uniforms.drift=drift.level
      shader.uniforms.crystals=drift.texture
      const layer='varying vec4 dust; varying vec3 face;\n'
      shader.vertexShader=layer+'attribute float gaiter;\n'+(shader.vertexShader||'')
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          // The height datum is the running surface. Boots are in deck
          // space and the gaiters start at the ankle, 156 mm higher.
          float rise=abs(gaiter)==1. ? .156 : 0.;
          face=normal;
          dust=vec4(position+vec3(gaiter*.126,rise,gaiter*.081),abs(gaiter));
        `)
      shader.fragmentShader=layer+`
        uniform float drift;
        uniform sampler2D crystals;
        vec4 sampleCrust(vec2 uv){
          vec2 tile=vec2(${crystalSize/printW},${crystalSize/printH});
          vec2 st=vec2(${crystalX/printW},${crystalY/printH})+fract(uv)*tile;
          return textureGrad(crystals,st,dFdx(uv)*tile,dFdy(uv)*tile);
        }
      `+shader.fragmentShader
        .replace('#include <lights_phong_fragment>',`
          if(dust.w>0.&&drift>.01){
            // Blend three projections to avoid streaking across the seams.
            vec3 weights=face*face;
            weights*=weights;
            weights/=max(.0001,weights.x+weights.y+weights.z);
            vec3 p=dust.xyz*3.36;
            vec4 grains=weights.x*sampleCrust(p.yz)+weights.y*sampleCrust(p.zx)+weights.z*sampleCrust(p.xy);
            float height=.152+.285*drift+.07*(grains.r-.5);
            float close=1.-smoothstep(height-.116,height+.102,dust.y);
            float hem=1.-smoothstep(.003,.033,abs(dust.y-.187));
            float exposed=.47+.58*face.y-.14*face.z;
            float coverage=grains.a+.393*drift*close+.173*exposed+.108*hem;
            // Stiff shell plastic sheds more of the fine crystals.
            float boot=step(1.5,dust.w);
            float coat=smoothstep(.884,1.155,coverage-.025*boot)*(.46+.43*grains.g)*(1.-.22*boot);
            coat*=(1.-smoothstep(height+.06,height+.143,dust.y))*smoothstep(.01,.15,drift);
            vec3 ice=vec3(.64,.77,.91)*(.74+.27*grains.b);
            diffuseColor.rgb*=1.-.18*close*drift;
            diffuseColor.rgb=mix(diffuseColor.rgb,ice,coat);
            specularStrength*=1.-coat*.87;
          }
          #include <lights_phong_fragment>
        `)
    }
  }
  return mat
}

// Rings follow a rounded rectangular cross-section. Offsets and small
// irregular waves in the weave give the fabric its gathered, seamed profile.
function loft(rows, power=.86, weave=0, n=20) {
  const positions=[],indices=[]
  const sq = a => Math.sign(a)*Math.pow(Math.abs(a),power)
  for (let i=0;i<rows.length;i++) {
    const [y,rx,rz,z=0,x=0,puff=1]=rows[i]
    const k=i*n
    for(let j=0;j<n;j++) {
      const a=j*2*pi/n, f=weave*puff
      const r=1+f*(Math.sin(5*a+y*12)+.45*Math.cos(3*a-y*26)+.35*Math.sin(7*a-y*35))
      positions.push(x+rx*sq(Math.cos(a))*r, y+f*(.18*Math.sin(3*a+y*23)+.15*Math.sin(2*a-y*17)), z+rz*sq(Math.sin(a))*r)
      const a1=k+j,b=k+(j+1)%n
      if(i) indices.push(a1-n,a1,b,b,b-n,a1-n)
    }
  }
  // Separate end caps keep flat end normals off the side of a helmet, cuff or ski.
  for(const first of [true,false]){
    const base=(first?0:rows.length-1)*n*3,k=positions.length/3
    positions.push(...positions.slice(base,base+n*3))
    for(let j=1;j<n-1;j++) {
      if(first)indices.push(k,k+j,k+j+1)
      else indices.push(k,k+j+1,k+j)
    }
  }
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

// Wrinkled panels have bias folds running diagonally between the seams. The
// soft valleys are tinted at build time, so the detail still reads in shade.
const columns=24
function fabric(rows,fit=.86,fold=.04,hinge,panel) {
  const rings=[]
  for(let i=0;i<rows.length;i++){
    const [y,rx,rz,z=0]=rows[i],next=rows[i+1]
    rings.push([y,rx,rz,z])
    if(!next)continue
    const steps=Math.ceil((next[0]-y)/.012)
    for(let j=1;j<steps;j++){
      const t=j/steps
      rings.push([lerp(y,next[0],t),lerp(rx,next[1],t),lerp(rz,next[2],t),lerp(z,next[3]||0,t)])
    }
  }
  const n=columns,g=loft(rings,fit,fold*.64,n)
  const pos=g.attributes.position,shade=new Float32Array(pos.count).fill(1)
  const bent=hinge===undefined?null:g.clone()
  let first=pos.count,last=0
  for(let i=1;i<rings.length-1;i++){
    const [y,,,z]=rings[i]
    const gather=bent?1-smoothstep(Math.abs(y-hinge),.032,.154):0
    if(gather){first=Math.min(first,i*n);last=(i+1)*n}
    for(let j=0;j<n;j++){
      const k=i*n+j, a=j*2*pi/n
      const bias=Math.sin(2*a+y*7)+.57*Math.cos(3*a-y*13)
      const pleat=Math.sin(88*y+2.9*bias+.47*Math.sin(6*a-y*11))
      const drag=Math.sin(133*y-2*a+2.38*Math.sin(2*a+6*y))
      const crease=.77*pleat+.59*drag-.27*pleat*drag+.27
      const f=1+fold*(.68-.33*gather)*crease
      shade[k]=1+fold*(crease<0?4.1:1.74)*crease
      const x=pos.getX(k),h=pos.getY(k),d=pos.getZ(k)-z
      pos.setXYZ(k,x*f,h,z+d*f)
      if(bent){
        const curl=f+fold*.92*gather*crease
        bent.attributes.position.setXYZ(k,x*curl,h,z+d*curl)
      }
    }
  }
  if(panel){
    const dye=new Uint32Array(pos.count)
    for(let i=0;i<rings.length;i++)dye.fill(panel(rings[i][0]),i*n,(i+1)*n)
    dye.fill(dye[0],pos.count-2*n,pos.count-n)
    dye.fill(dye[pos.count-2*n-1],pos.count-n)
    g.userData.panel=dye
  }
  g.userData.fold=shade
  g.computeVertexNormals()
  if(bent){
    bent.computeVertexNormals()
    g.userData.bend={first:first*3,last:last*3,target:bent.attributes}
  }
  return g
}

// A pair of garment shapes shares the same topology. Only update the short
// band of cloth which bunches on the inside of an elbow or knee, and avoid
// changing any of the straps or hardware in the same draw call.
function gatherAt(mesh,neighbour,sign){
  const {first,last,target}=mesh.userData.bend
  delete mesh.userData.bend
  const {position,normal}=mesh.geometry.attributes
  const p=position.array.slice(first,last),n=normal.array.slice(first,last)
  const dp=target.position.array.slice(first,last),dn=target.normal.array.slice(first,last)
  for(let i=0;i<p.length;i++){dp[i]-=p[i];dn[i]-=n[i]}
  position.setUsage(THREE.DynamicDrawUsage)
  normal.setUsage(THREE.DynamicDrawUsage)
  const relative=new THREE.Quaternion(),direction=V()
  return ()=>{
    relative.copy(mesh.quaternion).invert().multiply(neighbour.quaternion)
    direction.copy(up).applyQuaternion(relative)
    const bend=smoothstep(1-direction.y,.025,1.35)
    const X=sign*direction.x,Z=sign*direction.z
    const P=position.array,N=normal.array
    for(let k=0,i=first;i<last;k+=3,i+=3){
      const t=bend*(.54+.46*(X*n[k]+Z*n[k+2]))
      P[i]=p[k]+t*dp[k]
      P[i+2]=p[k+2]+t*dp[k+2]
      const x=n[k]+t*dn[k],y=n[k+1]+t*dn[k+1],z=n[k+2]+t*dn[k+2]
      const inv=1/Math.sqrt(x*x+y*y+z*z)
      N[i]=x*inv;N[i+1]=y*inv;N[i+2]=z*inv
    }
    position.clearUpdateRanges();position.addUpdateRange(first,last-first)
    normal.clearUpdateRanges();normal.addUpdateRange(first,last-first)
    position.needsUpdate=normal.needsUpdate=true
  }
}

export function placeRider(root,h,p,blend=1){
  const {sin,cos,atan}=Math
  const heading=p.boardYaw+(p.board?.48:0)*(1-blend)**2,dx=sin(heading),ds=cos(heading)
  const pitch=atan((h(p.x+dx*.63,p.s+ds*.63)-h(p.x-dx*.63,p.s-ds*.63))/1.26)
  const roll=atan((h(p.x+ds*.26,p.s-dx*.26)-h(p.x-ds*.26,p.s+dx*.26))/.52)
  const jump=clamp(p.air*2,0,1)
  root.rotation.set(pitch*(1-jump*.55)+jump*p.jump*.025,-heading,roll*(1-jump*.6),'YXZ')
  root.position.set(p.x,p.y-p.sink,-p.s)
}

export function createRider(lamps,sky,snowAt) {
  const root = new THREE.Group()
  const night={value:false}
  const spill={value:V()}
  const gear=makeMaterial(true,night,spill,null,null,sky)
  const icing={value:1}
  const drift={level:{value:0},texture:{value:topPrint()}}
  const textile=makeMaterial(false,night,spill,null,drift),deck=makeMaterial(true,night,spill,icing,drift)
  textile.normalMap=ripstop()
  textile.addEventListener('dispose',()=>textile.normalMap.dispose())
  textile.specular.setHex(0x333840)
  textile.shininess=23
  textile.emissive.setHex(0x05090f)
  deck.map=drift.texture.value
  let bits=[]
  function add(g,col,x=0,y=0,z=0,ax=0,ay=0,az=0) {
    g.rotateX(ax).rotateY(ay).rotateZ(az).translate(x,y,z)
    g.deleteAttribute('uv')
    const vertex=g.getAttribute('position'), normal=g.getAttribute('normal')
    const c=new THREE.Color(col), colors=[]
    for (let i=0; i<vertex.count; i++) {
      const ny=normal.getY(i)
      if(g.userData.panel)c.setHex(g.userData.panel[i]||col)
      const v=(.94+.25*ny-.28*Math.max(0,-ny))*(g.userData.fold?.[i]??1)
      colors.push(c.r*v,c.g*v,c.b*v)
    }
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
    bits.push(g)
  }
  function batch(parent=root,material=textile,zone=0) {
    if(material===deck){
      for(const g of bits){
        if(g.attributes.uv)continue
        const uv=new Float32Array(g.attributes.position.count*2)
        g.setAttribute('uv',new THREE.BufferAttribute(uv,2))
      }
    }
    const mesh=new THREE.Mesh(mergeGeometries(bits),material)
    if(material===gear){
      const mask=new Uint8Array(mesh.geometry.attributes.position.count)
      let offset=0
      for(const g of bits){
        if(g.userData.coating)mask.set(g.userData.coating,offset)
        offset+=g.attributes.position.count
      }
      mesh.geometry.setAttribute('coating',new THREE.BufferAttribute(mask,1,true))
    }else{
      // Mark the shins, boots and binding hardware for snow buildup.
      // The printed deck comes first and has its own snow texture.
      const zones=new Int8Array(mesh.geometry.attributes.position.count)
      if(zone)zones.fill(zone,material===deck?bits[0].attributes.position.count:0)
      mesh.geometry.setAttribute('gaiter',new THREE.BufferAttribute(zones,1))
    }
    if(bits[0].userData.bend)mesh.userData.bend=bits[0].userData.bend
    if(material===textile){
      const p=mesh.geometry.attributes.position,uv=new Float32Array(p.count*2)
      for(let i=0;i<p.count;i++){
        uv[i*2]=(p.getX(i)+.74*p.getZ(i))*6.8
        uv[i*2+1]=(p.getY(i)-.6*p.getZ(i))*6.8
      }
      mesh.geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2))
    }
    mesh.castShadow=true
    parent.add(mesh)
    bits=[]
    return mesh
  }
  function oval(c,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    add(new THREE.SphereGeometry(1,16,10).scale(w,h,d),c,x,y,z,rx,ry,rz)
  }
  function bar(c,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    add(new THREE.BoxGeometry(w,h,d),c,x,y,z,rx,ry,rz)
  }
  function cord(c,r,...coords) {
    const path=new THREE.CatmullRomCurve3(coords.map(p=>V(...p)))
    add(new THREE.TubeGeometry(path,(coords.length-1)*4,r,6,false),c)
  }
  // Lay narrow tape along an existing column of a loft. The zip follows
  // the exact folds of the front panel even when the hem flexes.
  function tape(panel,j,low,high,width,color){
    const pos=panel.attributes.position
    const xyz=[],indices=[]
    for(let i=j;i<pos.count-2*columns;i+=columns){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
      if(y<low||y>high)continue
      const k=xyz.length/3
      for(const side of [-1,1]){
        const adj=i+side,f=width*.5/Math.max(.01,Math.hypot(pos.getX(adj)-x,pos.getZ(adj)-z))
        xyz.push(lerp(x,pos.getX(adj),f)*1.015,lerp(y,pos.getY(adj),f),lerp(z,pos.getZ(adj),f)*1.018)
      }
      if(k)indices.push(k-2,k,k+1,k+1,k-1,k-2)
    }
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
    g.setIndex(indices);g.computeVertexNormals()
    add(g,color)
  }
  // Flat woven webbing with bound edges. Orient its face over the shoulder
  // and around the waist using the local outward direction on the jacket.
  function strap(half,...points){
    const path=new THREE.CatmullRomCurve3(points.map(p=>V(...p)))
    const across=V(),normal=V(),v=V()
    const xyz=[],indices=[],shade=[]
    const steps=(points.length-1)*5
    const profile=[[-.94,-.008,.52],[-1,.001,.58],[-.85,.005,1.38],[-.74,.005,.72],
      [0,.008,1],[.74,.005,.72],[.85,.005,1.38],[1,.001,.58],[.94,-.008,.52]]
    for(let j=0;j<=steps;j++){
      const at=path.getPoint(j/steps),tangent=path.getTangent(j/steps)
      normal.set(.53*at.x,Math.max(0,at.y-.442)*4,at.z).projectOnPlane(tangent).normalize()
      across.crossVectors(normal,tangent).normalize()
      const base=xyz.length/3
      for(const [w,h,trim] of profile){
        v.copy(at).addScaledVector(normal,h).addScaledVector(across,w*half)
        xyz.push(v.x,v.y,v.z)
        shade.push(trim)
      }
      if(j)for(let i=0;i<profile.length;i++){
        const a=base+i,b=base+(i+1)%profile.length,n=profile.length
        indices.push(a-n,a,b,b,b-n,a-n)
      }
    }
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
    g.setIndex(indices);g.computeVertexNormals()
    g.userData.fold=shade
    add(g,ink)
  }
  function mark(x,y,z,k) {
    for(const s of [-1,1]) bar(frost,x+s*.019*k,y,z,.011*k,.059*k,.004*k,0,0,s*.68)
    bar(frost,x+.023*k,y-.009*k,z,.009*k,.033*k,.005*k,0,0,.68)
  }

  function banded(rows,fit,n){
    const g=loft(rows.map(([y,w,d])=>[y,w,d]),fit,0,n)
    const panel=new Uint32Array(g.attributes.position.count)
    rows.forEach(([,,,c],i)=>panel.fill(c,i*n,(i+1)*n))
    panel.fill(rows[0][3],rows.length*n,(rows.length+1)*n)
    g.userData.panel=panel
    add(g,rows.at(-1)[3])
  }
  function washer(x,y,z,r,rx,rz=0){
    add(new THREE.CylinderGeometry(.45*r,r,.0035,10,1,true),0xd7e1e9,x,y,z,rx,0,rz)
  }
  // The ratchet webs wrap around the instep. The dark backing and the
  // moulded top piece share their curvature and are batched with the shoe.
  function ratchet(c,y,z,w,d,pitch,side) {
    function arch(h,depth,width){
      return loft([[-width,h,depth,0,.041],[-.87*width,h,depth,0,.012],[-.54*width,h,depth],
        [.54*width,h,depth],[.87*width,h,depth,0,.012],[width,h,depth,0,.041]],.43,0,8).rotateZ(-pi/2)
    }
    add(arch(.011,d,w),ink,0,y,z,pitch)
    add(arch(.005,d*.57,w-.001),c,0,y+.01,z+.012*Math.sin(pitch),pitch)
    const x=side*(w-.021)
    bar(black,x,y+.01,z-.003,.037,.012,d*1.51,pitch,0,-.34*side)
    bar(grey,x,y+.016,z-.006,.028,.009,d*1.27,pitch,0,-.34*side)
    bar(ink,x,y+.022,z-.009,.009,.005,d*1.28,pitch,0,-.34*side)
  }

  function laminate(rows,mirror=0){
    // A continuous cross-section prevents thin intersecting solids from
    // flashing along the running edge. Only the varnished face samples ink.
    const xyz=[],uv=[],index=[],colors=[],caps=[]
    const stripe=mirror?orange:0x61e1da
    const rail=[
      [.001,.012,ink],[0,.009,navy],[0,.007,black],[0,.006,stripe],[0,.003,stripe],
      [.0006,.002,ink],[.0006,-.005,ink],[0,-.006,grey],[.0004,-.007,0xd6edf9],
      [.0004,-.01,0x9cbad3],[.002,-.011,frost],[.003,-.011,black]
    ]
    for(let i=0;i<rows.length;i++){
      const [z,w,y]=rows[i]
      const top=[[-w+.001,.012],[-w+.003,.016],[-w+.008,.017],[0,.018],
        [w-.008,.017],[w-.003,.016],[w-.001,.012]]
      const body=[]
      for(const [inset,h,c] of rail)body.push([w-inset,h,c])
      for(let j=rail.length-1;j>=0;j--){
        const [inset,h,c]=rail[j]
        body.push([inset-w,h,c])
      }
      const n=top.length+body.length,base=xyz.length/3
      const end=i===0||i===rows.length-1
      for(const strip of [top,body]){
        for(let j=0;j<strip.length;j++){
          const [x,h,c]=strip[j],k=xyz.length/3
          xyz.push(x,y+(end?.57:1)*h,z)
          colors.push(c||0xffffff)
          if(c)uv.push(0,0)
          else uv.push(((mirror?skiAxis:boardAxis)+(mirror||1)*x*printScale)/printW,
            (z-printStart)*printScale/printH)
          if(i&&j)index.push(k-n-1,k-1,k-n,k-n,k-1,k)
        }
      }
      if(end)caps.push({base,n,count:top.length,y,z,i})
    }
    // Separate end caps keep the sidewall highlight off the end faces.
    for(const {base,n,count,y,z,i} of caps){
      const mid=xyz.length/3
      xyz.push(0,y,z);uv.push(0,0);colors.push(black)
      for(let j=0;j<n;j++){
        const k=(base+j)*3
        xyz.push(xyz[k],xyz[k+1],z);uv.push(0,0);colors.push(ink)
        if(!j||j===count)continue
        if(i)index.push(mid,mid+j+1,mid+j)
        else index.push(mid,mid+j,mid+j+1)
      }
    }
    const shell=new THREE.BufferGeometry()
    shell.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
    shell.setIndex(index)
    shell.computeVertexNormals()
    shell.userData.panel=colors
    add(shell,0xffffff)
    shell.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  }

  // Keep the hips under the hem while the chest leans into a tuck.
  oval(navy,0,-.007,.004,.187,.117,.133)
  const pelvis=batch()
  pelvis.name='pelvis'
  add(loft([[-.087,.207,.15,.01],[-.065,.225,.157,.006],[.026,.196,.134,.01]],.75,.018),red)
  const jacket=fabric([[-.073,.216,.16,.014],[-.062,.228,.166,.011],[-.05,.225,.164,.009],
    [-.011,.228,.166,.014],[.015,.219,.158,.01],[.033,.2,.144,.009],[.064,.211,.144,.003],
    [.083,.199,.136,.003],[.106,.211,.14,.007],[.142,.192,.128],[.175,.184,.118],
    [.231,.198,.133],[.259,.191,.131],[.343,.206,.146,-.006],[.397,.216,.139,-.005],
    [.457,.219,.125,-.007],[.48,.227,.118],[.518,.198,.112,-.008],[.539,.152,.117,-.01],[.55,.102,.118,-.01]],.76,.039)
  add(jacket,orange)
  tape(jacket,18,.151,.55,.014,ink)
  tape(jacket,19,.215,.331,.011,red)
  for(const j of [3,9])tape(jacket,j,-.056,.169,.005,red)
  add(loft([[.51,.121,.097,-.003],[.562,.108,.094,-.014],[.642,.087,.093,-.025]]),black)
  add(fabric([[.401,.081,.066,.14],[.419,.126,.105,.114],[.452,.162,.1,.101],
    [.49,.17,.13,.086],[.512,.176,.127,.076],[.539,.17,.134,.046],
    [.577,.14,.126,.01],[.582,.128,.119,.004]],.8,.052),ember)
  add(loft([[.521,.157,.142,.042],[.537,.169,.168,.039],[.556,.165,.178,.033],[.589,.143,.16,.017],[.598,.118,.127,.004]],.82,.028,24),orange)
  add(loft([[.581,.119,.129,.013],[.598,.127,.123,.011],[.607,.103,.11,-.009]]),red)
  bar(ink,0,.393,-.153,.019,.035,.009)
  bar(grey,0,.389,-.159,.01,.018,.004)
  bar(ink,.065,.305,-.149,.012,.028,.009,0,.28,.15)
  for(const s of [-1,1]) {
    strap(.027,[s*.118,.339,.141],[s*.17,.517,.069],[s*.165,.52,-.101],
      [s*.138,.476,-.138],[s*.117,.426,-.15],[s*.128,.292,-.141],[s*.187,.24,-.086],[s*.21,.208,-.002],[s*.185,.213,.09],[s*.127,.222,.12])
    bar(black,s*.123,.327,-.146,.056,.046,.021,0,0,s*.19)
    bar(blue,s*.123,.336,-.159,.038,.015,.007)
    bar(grey,s*.123,.336,-.164,.032,.006,.004)
    strap(.019,[s*.087,.164,.157],[s*.174,.167,.088],[s*.202,.157,-.018],[s*.127,.16,-.116],[0,.161,-.137])
    strap(.012,[s*.123,.32,-.157],[s*.064,.32,-.166],[0,.32,-.168])
  }
  bar(black,.019,.32,-.172,.052,.036,.021)
  bar(blue,.02,.32,-.184,.032,.021,.005)
  bar(orange,.024,.32,-.188,.013,.014,.003)
  bar(black,0,.16,-.146,.073,.045,.024)
  bar(blue,0,.16,-.16,.051,.025,.005)
  for(const x of [-.017,.017])bar(black,x,.16,-.164,.008,.024,.003)
  // Compact two-panel avalanche pack, external straps and summit emblem.
  add(loft([[.116,.094,.046,.131],[.137,.135,.072,.139],[.205,.155,.078,.145],
    [.42,.145,.07,.148],[.472,.125,.055,.158],[.49,.091,.036,.152]],.54),ink)
  add(loft([[.126,.076,.041,.174],[.148,.103,.052,.179],[.18,.12,.058,.183],[.299,.133,.064,.176],
    [.409,.125,.058,.173],[.451,.097,.046,.168],[.467,.079,.034,.168]],.58,.009),navy)
  add(loft([[.27,.106,.019,.222],[.308,.117,.026,.221],[.407,.11,.022,.217],
    [.452,.084,.016,.207]],.56),blue)
  for(const s of [-1,1]) {
    cord(black,.006,[s*.104,.181,.216],[s*.127,.32,.223],[s*.106,.441,.209],[0,.462,.205])
    cord(black,.009,[s*.147,.348,.169],[s*.128,.344,.221],[s*.085,.34,.247])
    bar(ink,s*.092,.34,.247,.027,.027,.012)
    bar(lime,s*.092,.34,.254,.014,.008,.005)
    bar(black,s*.11,.19,.227,.021,.079,.019,.09,0,-s*.27)
    bar(orange,s*.114,.184,.238,.012,.037,.009,.09,0,-s*.27)
    for(const y of [.204,.284])bar(black,s*.087,y,.238,.022,.022,.015)
    cord(ink,.005,[s*.083,.284,.245],[0,.244,.247],[-s*.083,.207,.241])
    cord(grey,.003,[s*.083,.284,.248],[0,.244,.25],[-s*.083,.207,.244])
    bar(blue,s*.123,.39,.217,.017,.024,.012)
    cord(lime,.0032,[s*.124,.392,.221],[s*.129,.363,.231],[s*.121,.39,.226])
  }
  mark(0,.382,.246,.93)
  bar(black,0,.149,.231,.148,.023,.013)
  bar(grey,0,.149,.239,.09,.009,.004)
  const torso=batch()
  torso.name='jacket'
  // Blend the gathered hem between pelvis and chest, including its zipper.
  // The upper body can pitch sharply without exposing the thigh joints.
  const {position:panels,normal:normals}=torso.geometry.attributes,tail=[]
  const invTorso=new THREE.Quaternion(),folded=V()
  for(let i=0;i<panels.count;i++){
    if(panels.getY(i)>.11)continue
    const point=V().fromBufferAttribute(panels,i)
    const normal=V().fromBufferAttribute(normals,i)
    const front=smoothstep(-point.z,-.06,.09)
    tail.push({i,point,normal,front,weight:1-smoothstep(point.y,-.044,.11)})
  }
  const tailSize=3*(tail.at(-1).i+1)
  const cloth=[panels,normals]
  for(const attr of cloth)attr.setUsage(THREE.DynamicDrawUsage)
  function foldCloth(flex){
    for(const fold of gathers)fold()
    invTorso.copy(torso.quaternion).invert().multiply(pelvis.quaternion)
    for(const {i,point,normal,front,weight} of tail){
      folded.copy(point)
      folded.y+=front*(.062+.041*flex)
      folded.applyQuaternion(invTorso).lerp(point,1-weight)
      panels.setXYZ(i,folded.x,folded.y,folded.z)
      folded.copy(normal).applyQuaternion(invTorso).lerp(normal,1-weight).normalize()
      normals.setXYZ(i,folded.x,folded.y,folded.z)
    }
    for(const attr of cloth){
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,tailSize)
      attr.needsUpdate=true
    }
  }

  // Low-profile shell with inset vents and a goggle retention tab.
  oval(ink,0,.072,-.015,.109,.123,.107)
  add(loft([[-.031,.074,.077,-.045],[.006,.087,.096,-.056],[.047,.099,.106,-.049],
    [.084,.106,.106,-.041],[.104,.098,.101,-.04]],.88),black)
  add(loft([[.075,.118,.123,.004],[.091,.126,.136,-.002],[.116,.13,.142,-.007],
    [.127,.129,.142,-.008]],.9,0,28),black)
  const segments=36
  const cap=loft([[.094,.125,.134,-.006],[.127,.132,.155,-.016],[.146,.133,.155,-.013],
    [.178,.126,.144,-.007],[.207,.109,.121,-.003],[.225,.089,.096],
    [.239,.057,.066],[.245,.023,.027],[.246,.005,.006]],.94,0,segments)
  add(cap,frost)
  // Barycentric interpolation on the shell keeps the six air slots flush
  // with the crown even where its curvature changes near the back.
  function vent(side,r0,c0,r1,c1,across=false){
    const at=(r,c)=>V().fromBufferAttribute(cap.attributes.position,r*segments+(c+segments)%segments)
    const points=[],indices=[],panel=[]
    const bands=[[-1,grey],[-.73,black],[.73,black],[1,grey]]
    for(let i=0;i<=10;i++){
      const t=i/10,w=i===0||i===10?.45:1
      for(const [k,color] of bands){
        const u=lerp(r0,r1,t)-(across?.17*k*w:0),v=lerp(c0,c1,t)+(across?0:.31*k*w)
        const r=Math.floor(u),c=Math.floor(v),a=u-r,b=v-c
        const p=at(r,c).multiplyScalar(1-Math.max(a,b))
          .addScaledVector(at(r+1,c+1),Math.min(a,b))
          .addScaledVector(b>a?at(r,c+1):at(r+1,c),Math.abs(a-b))
        const n=V(p.x,p.y-.102,p.z).normalize()
        p.addScaledVector(n,.0014)
        points.push(side*p.x,p.y,p.z)
        const j=panel.length
        if(i&&j%4){
          if(side>0)indices.push(j-5,j-1,j,j,j-4,j-5)
          else indices.push(j-5,j,j-1,j,j-5,j-4)
        }
        panel.push(color)
      }
    }
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
    g.setIndex(indices)
    g.computeVertexNormals()
    g.userData.panel=panel
    add(g,black)
  }

  add(loft([[.093,.13,.148,-.008],[.107,.133,.158,-.009],[.132,.135,.161,-.011],
    [.136,.134,.159,-.011]],.9,0,32),ink)
  add(loft([[.095,.13,.15,-.008],[.101,.134,.157,-.009]],.9,0,32),orange)
  add(loft([[.089,.012,.006],[.093,.017,.009],[.137,.017,.009],[.145,.013,.007]],
    .48,0,12),black,0,0,.147)
  bar(grey,0,.119,.157,.019,.006,.004)
  for(const s of [-1,1]) {
    oval(ink,s*.103,.049,.008,.024,.056,.055)
    oval(black,s*.121,.054,.01,.01,.041,.043)
    add(buckle(s),orange)
    vent(s,6,-2.8,6.1,3.6,true)
    vent(s,3.52,6.19,5.08,5.86)
    vent(s,2.55,4.58,3.44,3.33)
    cord(ink,.006,[s*.026,.016,-.15],[s*.063,.027,-.13],[s*.092,.048,-.093])
  }
  add(goggles(),ink)
  const head=batch(torso,gear)
  head.name='helmet'
  head.position.set(0,.583,-.023)

  function mountHeadlamp(){
    // A wedge-shaped foot follows the brow above the goggle seal. The
    // local origin sits on the front glass, shared with the snow beam.
    add(loft([[-.022,.029,.014,.039],[-.017,.035,.017,.043],
      [.01,.035,.026,.051],[.017,.034,.031,.056],[.021,.028,.033,.06]],.36,0,20),black)
    add(loft([[.01,.031,.018],[.013,.036,.021],[.031,.036,.021],
      [.035,.032,.018]],.48,0,16),navy,0,0,0,pi/2)
    for(const s of [-1,1]){
      add(new THREE.CylinderGeometry(.009,.009,.006,12),ink,s*.036,0,.027,0,0,pi/2)
      add(new THREE.CylinderGeometry(.005,.005,.003,10),grey,s*.039,0,.027,0,0,pi/2)
      for(let i=-1;i<=1;i++)bar(black,s*.026,i*.005,.01,.009,.002,.004)
    }
    bar(orange,0,.021,.021,.02,.006,.012)
    add(new THREE.CylinderGeometry(.021,.019,.009,24),black,0,0,.007,pi/2)
    add(new THREE.CylinderGeometry(.018,.016,.003,24),grey,0,0,.0025,pi/2)
    add(new THREE.CylinderGeometry(.014,.014,.002,24),0xffe1b5,0,0,.001,pi/2)
    const lamp=batch(head,gear)
    lamp.name='headlamp'
    lamp.position.set(0,.18,-.205)
    lamp.castShadow=false
    // The visor swaps the helmet to its shadow-only material after the
    // pose is recorded. Cull the complete lamp at the same instant.
    Object.defineProperty(lamp,'visible',{get:()=>night.value&&head.material.colorWrite})

    // A shallow diffuser has a bright core, with a softer halo looking
    // into the beam. Keep it depth tested against the rim in profile.
    const glow=new THREE.Mesh(new THREE.PlaneGeometry(.18,.18),new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
      vertexShader:`
        varying vec2 p;
        varying float facing;
        void main(){
          p=position.xy;
          facing=dot(-normalize(modelViewMatrix[3].xyz),normalize(modelViewMatrix[2].xyz));
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec2 p;
        varying float facing;
        void main(){
          float d=dot(p,p);
          float core=1.-smoothstep(.00008,.0002,d);
          float glow=.39*exp(-2100.*d)+.2*exp(-580.*d);
          float light=core*(.53+.4*facing)+glow*facing*facing;
          gl_FragColor=vec4(vec3(1.,.89,.705),light);
        }`
    }))
    glow.position.z=-.0005
    glow.rotation.y=pi
    glow.name='headlamp-glow'
    lamp.add(glow)
  }

  const gathers=[]
  const limbs=[-1,1].map(s=>{
    const side=s<0?'left':'right'
    // Cambered ski with a tapered sidecut, tip protector and raised twin tail.
    laminate(skiStations,s)
    // Countersunk retainer aligned to the tangent of the nose guard.
    washer(0,.129,-.980,.009,.94)
    // DIN binding with a recessed brake, pivoting toe and stepped heel.
    add(loft([[.028,.039,.222],[.041,.047,.208],[.052,.043,.195]],.33,0,12),ink)
    add(loft([[.046,.049,.189,-.015],[.056,.048,.192,-.015]],.4,0,12),grey)
    add(loft([[.053,.056,.154,-.017],[.067,.06,.162,-.022],[.08,.057,.15,-.02]],.45,0,12),black)
    add(loft([[.05,.046,.062,-.19],[.076,.062,.043,-.182],[.106,.059,.036,-.178],
      [.118,.042,.028,-.176]],.49,0,12),navy)
    add(loft([[.111,.046,.031,-.178],[.121,.041,.027,-.176],
      [.126,.025,.019,-.172]],.5,0,12),orange)
    bar(black,0,.125,-.172,.031,.005,.037,-.09)
    for(const side of [-1,1]){
      bar(black,.032*side,.039,-.24,.019,.021,.081)
      bar(grey,.032*side,.054,-.242,.015,.023,.09,-.16)
      washer(.032*side,.0648,-.253,.007,-.16)
      bar(ink,.053*side,.059,.087,.012,.014,.15,-.025)
      bar(grey,.058*side,.068,.104,.008,.009,.123,-.12)
      washer(.06*side,.086,-.182,.013,0,-side*pi/2)
      washer(.052*side,.086,.176,.014,0,-side*pi/2)
    }
    add(loft([[.048,.041,.048,.182],[.079,.053,.047,.177],[.11,.046,.039,.179],
      [.121,.039,.032,.18]],.51,0,12),ink)
    add(loft([[-.021,.039,.031],[.019,.033,.027]],.46,0,12),grey,0,.112,.182,-.33)
    add(loft([[-.011,.042,.036],[.005,.042,.039],[.012,.036,.033]],.48,0,12),
      orange,0,.132,.21,-.33)
    for(let i=0;i<3;i++)bar(ink,0,.147+i*.003,.208+i*.01,.056,.002,.004,-.33)
    add(loft([[.076,.058,.153,-.026],[.115,.063,.147,-.024],[.139,.059,.129,-.018],[.184,.058,.084,.018],
      [.235,.06,.082,.004],[.276,.066,.077,-.008]],.69),grey)
    add(loft([[.106,.058,.068,.068],[.141,.066,.077,.043],[.212,.071,.081,.015],
      [.244,.069,.083,.007]],.68),ink)
    add(loft([[.177,.071,.093,.014],[.205,.073,.095,.014]],.71),orange)
    bar(ink,s*.06,.112,.005,.013,.036,.116,.44)
    washer(s*.067,.118,.029,.014,0,-s*pi/2)
    ratchet(orange,.133,-.131,.064,.018,-.32,s)
    ratchet(grey,.161,-.085,.068,.02,-.55,s)
    const ski=batch(root,deck,2*s)
    ski.name='ski-'+side

    // Lower and upper legs both point up their local Y axis. Wrinkles around
    // the knees stay anchored to the joint as it closes.
    // The reinforcement, bound edge and zipper follow the same folds.
    const pants=fabric([[.014,.091,.107],[.017,.095,.11],[.021,.098,.112],
      [.024,.098,.113],[.03,.096,.11],[.045,.095,.109],[.061,.098,.113,.002],
      [.085,.099,.114,.003],[.099,.096,.111,.003],[.102,.097,.112,.003],
      [.106,.097,.112,.004],[.11,.092,.107,.005],[.123,.095,.11],[.143,.09,.106],
      [.166,.092,.103,.008],[.194,.093,.102,.008],[.23,.086,.099,.01],[.29,.088,.101,.006],
      [.313,.083,.094],[.337,.088,.096],[.351,.077,.085],[.371,.087,.092],
      [.4,.083,.095],[.434,.072,.082],[.474,.042,.049]],.83,.048,.417,y=>
      y<.019?ink:y<.023?blue:y<.03?black:y<.101?0x1e3343:y<.107?0x405469:navy)
    add(pants,navy)
    tape(pants,s>0?1:11,.027,.266,.01,ink)
    bar(ink,s*.091,.151,.034,.016,.022,.024)
    bar(grey,s*.098,.153,.035,.006,.011,.014)
    bar(orange,s*.102,.137,.035,.004,.024,.008,.13)
    const shin=batch(root,textile,s)
    shin.name='shin-'+side
    add(fabric([[-.064,.049,.058],[-.032,.08,.082],[.02,.089,.098],[.05,.091,.101],
      [.078,.085,.093],[.09,.093,.097],[.122,.089,.097],[.178,.093,.111],[.27,.106,.117],
      [.337,.1,.106],[.39,.09,.093],[.441,.059,.064],[.463,.033,.036]],.82,.041,0),navy)
    // A shaped abrasion panel wraps over the kneecap. The lower lip
    // covers the seam between the two sections as the knee closes.
    add(loft([[-.094,.044,.04,-.014],[-.079,.068,.062,-.027],[-.044,.087,.077,-.031],
      [-.012,.09,.076,-.038],[.031,.09,.061,-.051],[.062,.083,.053,-.057],
      [.092,.073,.04,-.06],[.111,.059,.025,-.06]],.78,.024),0x2a3f51)
    add(loft([[.14,.019,.069],[.158,.037,.087],[.28,.038,.087],[.302,.019,.075]],.6,.015,14),ink,s*.082,0,0)
    bar(black,s*.12,.27,0,.009,.017,.137)
    bar(blue,s*.125,.27,0,.003,.004,.121)
    bar(ink,s*.125,.261,.05,.007,.032,.016)
    bar(orange,s*.129,.252,.05,.004,.031,.008,.24)
    const thigh=batch()
    thigh.name='thigh-'+side

    // Round the elbow into the sleeve itself. A flat insert could show
    // through the crook of the forearm during a deep tuck.
    const cap=fabric([[-.077,.005,.005,.011],[-.073,.026,.025,.011],
      [-.066,.042,.043,.013],[-.052,.061,.061,.013],[-.031,.075,.076,.012],
      [-.012,.083,.087,.01],[.021,.084,.092,.009],[.065,.078,.088,.004],
      [.077,.082,.087],[.098,.076,.077],[.13,.087,.087],
      [.21,.089,.092],[.216,.09,.095],[.218,.092,.097],[.234,.093,.098],[.236,.092,.096],
      [.244,.091,.096],[.281,.099,.106],[.318,.097,.099],[.353,.077,.079],
      [.374,.057,.05],[.388,.012,.016]],.92,.046,0,y=>y>.235?ember:y>.217?frost:0)
    // In a deep tuck the end of the upper sleeve points outward. Ease
    // the local underside shading where the elbow turns into the forearm.
    const elbowPos=cap.attributes.position
    for(let i=0;i<elbowPos.count;i++){
      const t=1-smoothstep(elbowPos.getY(i),-.064,.006)
      cap.userData.fold[i]*=1+.85*t*Math.max(0,-cap.attributes.normal.getY(i))
    }
    add(cap,orange)
    add(loft([[.109,.022,.041],[.117,.026,.052],[.195,.028,.056],[.205,.022,.047]],.58),ember,s*.071,0,0)
    bar(ink,s*.098,.163,.006,.006,.057,.078)
    for(const sign of [-1,1]){
      bar(blue,s*.102,.163+.024*sign,.006,.003,.003,.067)
      bar(frost,s*.103,.164,.006+sign*.012,.004,.036,.007,-sign*.69)
    }
    bar(light,s*.104,.158,.029,.003,.022,.006,.69)
    const sleeve=batch()
    sleeve.name='sleeve-'+side
    add(fabric([[.119,.066,.067],[.135,.074,.077],[.15,.073,.078],[.186,.078,.081],
      [.214,.074,.08],[.245,.082,.083],[.275,.077,.081],[.302,.073,.074],
      [.329,.059,.058],[.346,.043,.039],[.356,.008,.009]],.92,.049,.3),orange)
    // Reinforced gauntlet, bound seam and a webbing tab through a buckle.
    add(loft([[.09,.06,.062],[.1,.07,.071],[.105,.074,.076],
      [.118,.081,.083],[.129,.08,.082],[.135,.075,.076]],.9,.013),ember)
    add(loft([[.029,.039,.043],[.045,.055,.058],[.072,.058,.06],[.084,.067,.068],
      [.092,.074,.074],[.097,.071,.07]],.86,.012),ink)
    add(loft([[.087,.072,.073],[.092,.075,.076],[.098,.073,.074]],.88),black)
    add(loft([[.096,.074,.075],[.101,.076,.077],[.103,.075,.076]],.9),light)
    add(loft([[.047,.057,.06],[.05,.06,.062],[.071,.062,.064],[.075,.06,.061]],.84),black)
    // Raised stitched edges on the wrist webbing.
    banded([[.051,.061,.063,ink],[.052,.062,.064,blue],[.053,.062,.064,blue],
      [.054,.061,.063,navy],[.067,.063,.065,navy],[.068,.064,.066,blue],
      [.069,.064,.066,blue],[.07,.063,.065,ink]],.84,16)
    const buckle=bits.length
    add(loft([[.044,.017,.004,-.066],[.048,.022,.007,-.066],
      [.073,.022,.007,-.067],[.077,.017,.004,-.067]],.5,0,12),black)
    bar(blue,0,.061,-.074,.035,.024,.004)
    bar(black,0,.061,-.077,.029,.018,.003)
    bar(light,0,.061,-.079,.019,.011,.002)
    for(const x of [-.014,.014])bar(grey,x,.061,-.078,.003,.015,.003)
    for(const x of [-.005,0,.005])bar(ember,x,.061,-.08,.0015,.008,.001)
    for(let j=buckle;j<bits.length;j++)bits[j].rotateY(s*.79)

    const arm=batch()
    arm.name='forearm-'+side

    // Sewn palm and four graduated fingers curl around the same grip axis.
    // The thumb crosses the fingertips on the inside of the fist.
    add(loft([[-.056,.018,.018,.027,s*.026],[-.045,.031,.035,.022,s*.021],
      [-.021,.04,.042,.02,s*.015],[.019,.042,.047,.017,s*.013],
      [.046,.039,.039,.019,s*.014],[.056,.023,.024,.018,s*.02]],.79,0,20),ink)
    add(loft([[-.036,.016,.008,.05,s*.014],[-.02,.029,.013,.052,s*.014],
      [.024,.032,.016,.052,s*.013],[.041,.028,.012,.05,s*.013],
      [.046,.021,.007,.047,s*.014]],.7,0,16),0x324757)
    cord(black,.0015,[s*.043,.029,.059],[s*.027,.021,.067],[s*.014,.02,.068],[0,.011,.066])
    cord(blue,.001,[s*.041,.034,.062],[s*.027,.025,.067],[s*.014,.024,.068])
    add(loft([[-.043,.01,.019,.017,s*.042],[-.029,.015,.033,.017,s*.043],
      [.027,.016,.037,.015,s*.043],[.048,.01,.029,.014,s*.04]],.72,0,16),navy)
    add(loft([[-.034,.014,.015,.012,-s*.012],[-.022,.02,.021,.014,-s*.017],
      [.012,.023,.026,.018,-s*.016],[.033,.019,.022,.02,-s*.014]],.8,0,12),0x223647)
    function finger(color,r,...path){
      const curve=new THREE.CatmullRomCurve3(path.map(([x,y,z])=>V(s*x,y,z)))
      add(new THREE.TubeGeometry(curve,13,r,10,false),color)
      const [x,y,z]=path.at(-1)
      add(new THREE.SphereGeometry(r,10,6),color,s*x,y,z)
      return curve
    }
    for(let j=0;j<4;j++){
      const y=.038-j*.026,k=[.98,1,.96,.84][j]
      finger(0x243745,.014*k,[.041,y-.004,.014],[.044*k,y,-.009],[.029*k,y,-.037*k],
        [0,y,-.043*k],[-.024,y,-.031*k],[-.03,y-.002,-.009])
      add(new THREE.SphereGeometry(1,10,6).scale(.009,.011*k,.019*k),
        0x3b5262,s*.052*k,y,-.012,0,-s*.28)
    }
    const thumb=finger(0x364d5e,.02,[-.009,.03,.03],[-.035,.032,.015],
      [-.05,.024,-.011],[-.05,.002,-.036],[-.031,-.01,-.046])
    const seam=[]
    for(let i=1;i<=7;i++){
      const t=i/8,tangent=thumb.getTangentAt(t),out=V(-s,.7,.5)
      out.addScaledVector(tangent,-out.dot(tangent)).normalize()
      seam.push(thumb.getPointAt(t).addScaledVector(out,.0195).toArray())
    }
    cord(0x6b8692,.0012,...seam)
    cord(black,.002,[s*.048,-.038,.004],[s*.061,.014,.006],[s*.052,.043,.013])
    add(loft([[-.015,.005,.015,.024,s*.052],[-.012,.008,.018,.024,s*.052],
      [.018,.008,.018,.024,s*.052],[.023,.005,.015,.024,s*.052]],.5,0,12),navy)
    for(const sign of [-1,1]){
      bar(frost,s*.059,.008,.025+sign*.006,.004,.019,.004,sign*.8)
      bar(blue,s*.059,.003,.024+sign*.016,.002,.028,.0015)
    }
    bar(light,s*.059,-.007,.026,.004,.004,.024)
    // Counter the existing wrist rest angle so the finger arc hugs the pole.
    for(const g of bits)g.rotateX(-gripPitch)
    const hand=batch()
    hand.name='glove-'+side
    // A narrow tapered aluminium shaft bridges the grip and snow basket.
    add(new THREE.CylinderGeometry(.009,.005,poleLength-.009,8),grey,0,-(poleLength+.009)/2,0)
    add(new THREE.CylinderGeometry(.01,.007,.69,8),ink,0,-.412,0)
    add(new THREE.CylinderGeometry(.01,.008,.17,8),frost,0,-.31,0)
    // Moulded grip with a flared lower stop, release tab and inset top cap.
    add(loft([[-.109,.011,.012],[-.094,.017,.018],[-.082,.024,.025],[-.072,.024,.025],
      [-.063,.017,.019],[.035,.017,.018],[.056,.021,.023],[.068,.025,.027],
      [.072,.024,.026]],.88,0,16),black)
    banded([[.068,.024,.026,navy],[.07,.027,.029,navy],[.073,.027,.029,navy],
      [.074,.027,.029,frost],[.077,.027,.029,frost],[.082,.026,.028,frost],
      [.084,.023,.025,frost],[.085,.019,.02,frost]],.93,20)
    add(new THREE.CylinderGeometry(.019,.021,.004,20),orange,0,.086,0)
    add(new THREE.CylinderGeometry(.016,.019,.003,20),ink,0,.088,0)
    for(const sign of [-1,1])bar(frost,sign*.005,.0898,0,.003,.001,.017,0,-sign*.71)
    bar(blue,0,.066,.029,.026,.015,.014,-.16)
    bar(orange,0,.067,.036,.02,.009,.006,-.16)
    add(loft([[-.019,.008,.002,.054],[-.005,.009,.002,.067],
      [.022,.009,.002,.071],[.044,.008,.002,.067],[.06,.007,.003,.049],
      [.066,.007,.003,.037]],.38,0,12),black)
    for(const x of [-.006,.006])cord(blue,.0008,[x,-.004,.069],[x,.021,.073],
      [x,.044,.069],[x,.059,.053],[x,.066,.037])
    bar(light,0,.011,.072,.011,.003,.002,.1)
    add(new THREE.CylinderGeometry(.027,.027,.004,16),orange,0,-.078,0)
    for(const y of [-.119,-.132,-.208])add(new THREE.CylinderGeometry(.0105,.0105,.006,12),frost,0,y,0)
    add(new THREE.CylinderGeometry(.009,.013,.053,8),ink,0,-1.078,0)
    add(new THREE.TorusGeometry(.047,.006,5,14),ink,0,-basketOffset,0,pi/2)
    for(let i=0;i<3;i++) bar(ink,0,-basketOffset,0,.094,.006,.008,0,i*pi/3)
    const pole=batch(root,gear)
    pole.name='pole-'+side
    gathers.push(gatherAt(shin,thigh,1),gatherAt(thigh,shin,-1),
      gatherAt(sleeve,arm,-1),gatherAt(arm,sleeve,1))
    return {s,ski,shin,thigh,sleeve,arm,hand,pole,boot:V(),socket:V()}
  })

  // A single laminated powder board, including both bindings. Its camber,
  // sidecut and rolled-up ends are defined at stations from nose to tail.
  const cyan=0x22e1cd, ice=0xbcf1ff
  laminate(boardStations)
  for(const s of [-1,1]) {
    for(const side of [-1,1]) {
      bar(ink,.04*side,.037,s*.133,.021,.003,.109,.02*s)
      for(const z of [.096,.126,.156]) {
        add(new THREE.CylinderGeometry(.006,.007,.003,8),grey,.04*side,.04,s*z)
      }
    }
    // Two duck-stance boots mounted on a common deck. Rotate the complete
    // boot before batching so every buckle follows the board exactly.
    const first=bits.length
    add(loft([[.031,.066,.139],[.046,.073,.148],[.061,.07,.142]],.42,0,16),black)
    add(loft([[.056,.069,.144],[.067,.068,.146],[.074,.064,.143]],.5,0,12),grey)
    add(loft([[.068,.062,.144],[.093,.064,.144],[.126,.061,.131,.01],
      [.178,.065,.089,.025],[.218,.069,.082,.022],[.255,.068,.086,.015]],.7),ink)
    add(loft([[.075,.065,.028,.12],[.131,.072,.03,.119],[.199,.073,.019,.113],
      [.266,.068,.015,.102],[.287,.051,.011,.098]],.73),black)
    bar(cyan,0,.224,.128,.112,.036,.01,-.17)
    for(const sign of [-1,1]) {
      // Carry the toe ladder all the way to the binding's side rail.
      add(loft([[.045,.013,.136,.008],[.072,.012,.128,.013],[.088,.011,.114,.017],
        [.104,.01,.082,.042],[.128,.009,.032,.089]],.47,0,8),navy,.067*sign)
      washer(.077*sign,.103,.08,.013,0,-sign*pi/2)
      bar(ice,.071*sign,.12,-.004,.013,.029,.073,.54)
    }
    ratchet(cyan,.137,-.111,.073,.032,-.32,s)
    ratchet(ice,.184,-.043,.075,.038,-.61,s)
    for(let j=first;j<bits.length;j++) {
      bits[j].rotateY(-pi/2-s*.253).translate(0,0,s*.279)
    }
  }
  const board=batch(root,deck,2)
  board.name='snowboard'
  const hip=V(),shoulder=V(),ankle=V(),knee=V(),elbow=V(),end=V(),axis=V(),lateral=V()
  function span(mesh,a,b,length) {
    axis.subVectors(b,a)
    mesh.scale.y=axis.length()/length
    mesh.position.copy(a)
    mesh.quaternion.setFromUnitVectors(up,axis.normalize())
  }
  // Geometric two-bone IK. The knee flexes in the direction of the boot.
  function leg(shin,thigh,toeX,toeZ,toeY=0) {
    axis.subVectors(hip,ankle)
    const d=axis.length()
    axis.normalize()
    lateral.set(toeX,toeY,toeZ)
    lateral.addScaledVector(axis,-axis.dot(lateral)).normalize()
    knee.lerpVectors(ankle,hip,.49).addScaledVector(lateral,Math.sqrt(Math.max(.003,.418**2-d*d*.25)))
    span(shin,ankle,knee,.417)
    span(thigh,knee,hip,.424)
  }
  const poles=poleRig(root,snowAt),gaze=new THREE.Euler()
  const worldLook=new THREE.Quaternion()
  let phase=0, steer=0, brake=0, tuck=0, back=0
  let compression=0, landing=0, previousAir=0, vertical=0, slip=0, stroke=0, sweep=0
  let lastSpeed=0,lastTime=0,recoveries=0,tap=0,bank=0
  let release=0,powder=0
  let kneeLift=0,armFlight=0,climb=0,touchIn=0

  // Integrate a first-order response assuming linear input between physical
  // samples. Holding the latest sample for a whole frame leads the rider by
  // up to half a frame on quick edge changes.
  function response(rate) {
    const previous={},value={}
    let alpha,lag
    function step(dt,snap) {
      const span=dt*rate
      alpha=snap?1:-Math.expm1(-span)
      lag=snap||!span?0:alpha+alpha/span-1
    }
    function track(key,target) {
      const from=previous[key]??target
      previous[key]=target
      value[key]=lerp(value[key]??target,target,alpha)+(from-target)*lag
      return value[key]
    }
    return {step,track}
  }
  const quick=response(22),body=response(11),trail=response(4.2)

  // Aim the hands first. Inverse kinematics keeps the elbows loose while the
  // skier reaches for a pole plant or tucks the wrists under the chin.
  function reach(limb,dx,dy,dz,bendX,bendZ,pole){
    const {s,sleeve,arm,hand}=limb
    shoulder.set(s*.212,.453,.003).applyQuaternion(torso.quaternion).add(torso.position)
    axis.set(dx,dy,dz)
    // Ease into full reach so the elbow does not lock as the pole swings.
    const length=axis.length()
    let distance=length>.53?.53+.058*Math.tanh((length-.53)/.058):Math.max(.16,length)
    axis.normalize()
    end.copy(shoulder).addScaledVector(axis,distance)
    if(pole){
      poles.aim(limb,shoulder,end,pole)
      distance=axis.subVectors(end,shoulder).length()
      axis.normalize()
    }
    lateral.set(bendX,-.41,bendZ)
    lateral.addScaledVector(axis,-axis.dot(lateral)).normalize()
    elbow.lerpVectors(shoulder,end,.5).addScaledVector(lateral,Math.sqrt(.3**2-distance*distance*.25))
    span(sleeve,elbow,shoulder,.3)
    span(arm,end,elbow,.3)
    hand.position.copy(end)
    if(!pole){
      hand.quaternion.copy(arm.quaternion)
      hand.rotateX(-.57)
    }
  }

  // Compensate for the body's twist and keep the gaze ahead of the turn.
  function look(pitch,yaw,roll){
    worldLook.setFromEuler(gaze.set(pitch,yaw,roll,'YXZ'))
    head.quaternion.copy(torso.quaternion).invert().multiply(worldLook)
  }

  function boardRoll(lean,skid){
    return clamp(-.69*lean-.38*skid,-.83,.83)
  }

  function rideBoard(t,moving,float,turn,edge,flex,bob,boardSlip,change) {
    // While braking, match the board's actual slip without the animation
    // lag. A course correction can then add pressure on the uphill edge
    // without tipping the rider onto the downhill one.
    const transfer=smoothstep(brake,.025,.56)*(1-float)
    const skid=Math.sin(lerp(slip,boardSlip,transfer))*(1-float)
    const aligned=turn*skid>0 ? turn : 0
    const brace=.33*moving*skid+.57*aligned*Math.min(1,2*Math.abs(skid))
    const carve=lerp(turn,brace,transfer)
    const tilt=boardRoll(lerp(bank,brace,transfer),skid)
    const pitch=.085*float+.112*climb+.051*back
    board.rotation.set(pitch,0,tilt,'ZXY')
    const bankY=Math.sin(tilt)
    board.position.y=.145*Math.abs(bankY)+.38*Math.abs(pitch)*(1-float)
    // Roll the hips around the bindings. The body crosses after the feet,
    // staying a little behind the boot tongues on either edge.
    const heels=Math.max(0,edge-carve)*.5*(1-transfer)
    const toes=Math.max(0,edge+carve)*.5*(1-transfer)
    const incline=.85*boardRoll(carve,skid)
    const sin=Math.sin(incline),cos=Math.cos(incline)
    const seat=-.065-.095*flex-.068*heels-.023*toes
    const height=.928-.165*flex-.086*edge-.046*brake-.058*kneeLift-.074*compression
    // Load the nose to enter a turn, then settle over the tail. Let the
    // leading leg lengthen as the back knee folds into the arc.
    const crossing=Math.abs(change)
    const drive=body.track('drive',smoothstep(edge,.05,.95)*(1-crossing)*(1-transfer)*(1-float))
    const reachDown=toes*drive
    torso.position.set(seat*cos-height*sin,seat*sin+height*cos+.84*body.track('rise',board.position.y)+bob,
      -.018-.038*moving-.025*tuck+.136*back+.063*kneeLift+.074*climb+.146*drive*(1-.72*back)+.054*powder-.046*release)
    const glance=(1-moving)*Math.sin(t*1.34)
    // Open the lead shoulder towards the fall line. Let the hips turn
    // under it as the trailing arm finishes the previous arc.
    const twist=-1.11+.19*moving+.13*tuck-.025*carve-.16*float+.137*climb+.16*slip+.051*glance-.433*heels-.263*change+.117*drive
    const forward=.084+.16*moving+.286*tuck+.15*kneeLift+.16*compression-.122*back-.05*tuck*edge+.046*heels-.124*release-.086*powder
    torso.rotation.set(-forward,twist,-.127-.17*flex-.418*carve-.16*skid-.116*toes-.061*change+bob,'ZXY')
    pelvis.position.copy(torso.position)
    pelvis.rotation.set(-.12*moving+.445*drive,-1.34+.13*slip,-.09-.16*carve,'ZXY')
    look(-.033-.096*tuck+.07*back,-.19-.196*steer-.13*carve+.59*slip+.176*glance,-.113*carve)
    for(const limb of limbs) {
      const {s,shin,thigh}=limb
      ankle.set(-.024,.155,s*.279).applyQuaternion(board.quaternion).add(board.position)
      hip.set(s*.098,-.006,0).applyQuaternion(pelvis.quaternion).add(pelvis.position)
      // Guide the knees with the soft boots, allowing the front knee to
      // open toward the nose and the back one to track in behind it.
      leg(shin,thigh,1,s*.315-.056+(s<0?-.315:-.127)*drive,.55*bankY)
      shin.rotateY(-pi/2-s*.253)
      thigh.rotateY(-pi/2-s*.134)
      // The front hand leads the change. Keep the rear arm out through
      // the crossover, then lower it toward the snow on a loaded toe edge.
      const wave=Math.sin(2.4*t+s)*.022
      const spread=.137+.138*moving+.177*edge+.244*armFlight-.039*tuck+.026*s+.142*crossing+.065*brake
        +(s>0?.104*heels-.244*reachDown:.056*edge)
      const lift=.114*moving+.085*edge+.214*armFlight+.095*tuck+.042*s+wave+.072*release+.064*powder-.151*s*climb
      const balance=s<0?-.205*heels-.12*toes+.211*change:-.46*heels-.145*toes-.174*change
      const drag=s<0?.077*toes-.04*heels:-.096*heels-.123*toes-.188*reachDown
      const reachX=.137+.108*tuck+.094*carve+.057*s-.12*float+balance+.106*s*climb
      reach(limb,s<0?reachX:trail.track('rear',reachX),
        -.516+lift+drag,s*spread-.029*tuck-.073*slip,-.79,s>0?1-.88*heels:-1)
      limb.hand.rotateY(-.83)
    }
  }

  function rideSkis(t,moving,float,carve,edge,flex,bob,change){
    // Unfold from the tuck before the apex. Move the hips in, leaving the
    // outside leg long and the inside knee folded under a quieter chest.
    const race=tuck*(1-.48*edge)*(1-.27*powder-.36*release)
    const stance=.185+.145*brake-.034*race+.035*edge+.017*float-.028*powder
    const side=carve*(.494-.19*brake-.035*race-.05*powder)
    const forward=.173+.198*moving+.50*race+.096*edge+.157*kneeLift+.12*compression
      +.15*stroke-.164*back-.064*powder-.07*release
    const rest=(1-moving)*Math.sin(t*1.23)
    const twist=.218*carve+.276*slip-.047*(1-moving)+.056*rest-.161*change
    // The active part of a double-pole stroke gets quicker with speed.
    const push=.164*stroke-(.205+.235*smoothstep(lastSpeed,1,5.5))*(1+.26*stroke)*sweep
    const planted=smoothstep(stroke,.55,.86)*(1-smoothstep(-sweep,.03,.87))
    const swing=sweep*sweep*(sweep>0?.128*(1-smoothstep(stroke,.4,.81)):.153)
    torso.position.set(side+.03*(1-moving)+.029*rest,.952-.211*flex-.093*edge-.066*kneeLift-.065*compression+bob,
      .071+.137*flex+.036*brake+.093*back-.037*edge+.05*powder-.031*release)
    torso.rotation.set(-forward,twist,-.319*carve-.024*(1-moving)+bob,'ZXY')
    pelvis.position.copy(torso.position)
    pelvis.rotation.set(-forward*.32,-.091*carve,-.51*carve,'ZXY')
    look(-.018-.129*tuck-.09*float+.046*back,-.27*steer-.14*carve+.72*slip+.1*(1-moving)+.214*rest,-.115*carve)
    // Leave a little bend in both knees. When the legs are far apart,
    // lower the pelvis to keep the outside leg within reach at full lean.
    let ceiling=Infinity
    for(const {s,ski,boot,socket} of limbs) {
      const inside=s*carve
      const tilt=-.79*bank*(1-brake*.65)+s*.256*brake
      const pitch=(.051+.037*s)*float+.113*climb+.045*back
      const advance=inside*.106+.036*s*(1-moving)+.075*s*kneeLift
      ski.position.set(s*stance,.056*Math.abs(Math.sin(tilt))+.026*back+.036*(1+s)*kneeLift,-advance)
      ski.rotation.set(pitch,.25*s*brake+.038*float*s,tilt,'YXZ')
      boot.set(0,.157,.018).applyQuaternion(ski.quaternion).add(ski.position)
      socket.set(s*.091,0,0).applyQuaternion(pelvis.quaternion).add(pelvis.position)
      const dx=socket.x-boot.x,dz=socket.z-boot.z
      const rise=Math.sqrt(Math.max(0,.817**2-dx*dx-dz*dz))
      ceiling=Math.min(ceiling,rise+boot.y-socket.y)
    }
    const reserve=.03
    const drop=ceiling<reserve?reserve*(1-Math.tanh((reserve-ceiling)/reserve))-ceiling:0
    torso.position.y-=drop
    pelvis.position.y-=drop
    for(const limb of limbs) {
      const {s,shin,thigh,boot,socket}=limb
      const inside=s*carve
      ankle.copy(boot)
      hip.copy(socket)
      hip.y-=drop
      leg(shin,thigh,.33*carve-s*.25*brake,-1)
      // The inside hand drops toward the snow while the outside arm moves
      // forward across the body. A double push uses the full pole cycle.
      const plant=Math.max(0,s*tap)
      const open=.126+.085*moving+.130*edge+.262*armFlight-.217*race+.091*brake+.051*Math.max(0,-inside)
        +.071*release+.072*powder
      const wave=Math.sin(2.9*t+s)*.014
      const height=-.464+.123*moving+.194*race+.198*armFlight-.106*inside+.045*s*(1-moving)+.018*s*rest+.04*powder-.08*climb
      const pressure=Math.max(plant,planted)
      const lift=(inside>0?.061:.099)*smoothstep(Math.abs(inside),.44,.93)+.079*Math.max(0,-s*tap)
      const clearance=swing+.295*float+lift*(1-pressure)
      const spread=.145+.065*edge+.114*float+.151*race-.087*inside
      const width=stance+.177+.105*brake
      reach(limb,s*open-.019*carve,height+wave+.108*sweep+.066*plant,
        -.183-.084*moving-.079*race+.118*inside+.123*armFlight+.115*climb+push-.054*s*(1-moving)-.155*plant-.057*release,
        s*(.57-.24*race),.85,{clearance,spread,width,pressure,push:planted})
    }
  }

  function lightCloth(p) {
    icing.value=.83+.32*(p.powder||0)+(p.weather===2?.28:0)
    night.value=p.weather===3
    if(night.value&&lamps){
      // Follow the gradient of the combined light from lodges and lifts.
      // Downhill distance increases along world -Z.
      const {x,s}=p,k=lampAt(lamps,x,s)
      if(k>0){
        const dx=lampAt(lamps,x+1,s)-lampAt(lamps,x-1,s)
        const dz=lampAt(lamps,x,s-1)-lampAt(lamps,x,s+1)
        spill.value.set(3*dx,k,3*dz)
      }else spill.value.setScalar(0)
    }
  }

  // Capture local joints before the helmet camera moves the wrists. The
  // world pose belongs to the run. Keep the live animation filters, landing
  // impulse and gear selection completely separate from the photo cursor.
  const poses=createHistory(),parts=[]
  root.traverse(part=>{if(part!==root)parts.push(part)})
  // This rigid attachment has no independent joints to record.
  mountHeadlamp()
  const allocate=()=>new Float64Array(3+10*parts.length)
  const next=V(),rotation=new Float64Array(4)
  let liveFlex=0,liveBoard=false,retained=0
  function record(t){
    const data=poses.add(t,allocate)
    data[0]=liveFlex
    data[1]=0
    data[2]=retained
    for(let i=0,k=3;i<parts.length;i++,k+=10){
      const part=parts[i]
      if(part.visible)data[1]|=1<<i
      part.position.toArray(data,k)
      part.quaternion.toArray(data,k+3)
      part.scale.toArray(data,k+7)
    }
  }
  function seek(p,t){
    const index=poses.find(t)
    if(index<0)return false
    const a=poses.at(index),b=index+1<poses.length?poses.at(index+1):a
    const start=poses.time(index)
    // Do not blend incompatible equipment, or extrapolate past either end.
    const u=a===b||a[1]!==b[1]||t<=start?0:(t-start)/(poses.time(index+1)-start)
    for(let i=0,k=3;i<parts.length;i++,k+=10){
      const part=parts[i]
      part.visible=!!(a[1]&(1<<i))
      part.position.fromArray(a,k)
      part.scale.fromArray(a,k+7)
      if(u){
        part.position.lerp(next.fromArray(b,k),u)
        part.scale.lerp(next.fromArray(b,k+7),u)
        THREE.Quaternion.slerpFlat(rotation,0,a,k+3,b,k+3,u)
        part.quaternion.fromArray(rotation)
      }else part.quaternion.fromArray(a,k+3)
    }
    // The folds depend only on the restored joints and the recorded flex.
    foldCloth(lerp(a[0],b[0],u))
    drift.level.value=lerp(a[2],b[2],u)
    lightCloth(p)
    return true
  }

  function update(p,dt,t) {
    lightCloth(p)
    const speed=Math.abs(p.speed||0),moving=smoothstep(speed,0,8)
    const air=Math.max(p.air||0,0),velocity=p.jump||0
    // Estimate the remaining flight above the tangent of the landing.
    // Pull the boots up after takeoff, then reach down before contact.
    const remaining=air?(velocity+Math.sqrt(velocity*velocity+19.62*air))/9.81:0
    const float=smoothstep(air,0,.67)*smoothstep(remaining,0,.17)
    kneeLift=smoothstep(air,.04,1.08)*smoothstep(remaining,.035,.37)
    climb=float?float*Math.tanh(velocity*.28):0
    // The first displayed pose after a restart may already be several
    // physics steps in. Drop any lean or landing impulse from the old run.
    const snap=p.idle||p.time===0||p.time<lastTime||p.recoveries>recoveries||liveBoard!==!!p.board
    lastTime=p.time||0
    recoveries=p.recoveries||0
    // Flight is the physics contact flag. Interpolated air and vertical speed
    // can both be tiny but nonzero on the frame just after contact.
    const grounded=p.flight===0||air===0
    // Fast pickup, gradual shedding after leaving a bank. Playback reads
    // only the captured amount and never advances this live integrator.
    const snow=.51*(p.powder||0)+.48*smoothstep(p.sink||0,.01,.43)
    const target=Math.min(1,(grounded?snow:0)+(p.weather===2?.23:0))
    const rate=target>retained?6.4:.32+.012*speed
    retained=snap?target:retained+(target-retained)*-Math.expm1(-dt*rate)
    drift.level.value=retained
    if(snap){
      phase=compression=landing=touchIn=0
      lastSpeed=speed
    }else if(previousAir>0 && grounded && vertical<0){
      // The contact flag can arrive one interpolation sample before
      // the boots. Carry the remaining fraction through the next frame.
      const hit=Math.sqrt(vertical*vertical+19.62*previousAir)
      touchIn=2*previousAir/(hit-vertical)
      if(!air)touchIn=Math.min(touchIn,dt)
      landing=clamp(hit*.21,0,1)
    }
    // Integrate the damped compression exactly over the time on snow.
    const age=Math.max(0,dt-touchIn)
    touchIn=Math.max(0,touchIn-dt)
    const relax=Math.exp(-age*9.6)
    compression=compression*Math.exp(-dt*9.6)+landing*14*age*relax
    landing*=relax
    previousAir=grounded?0:air
    vertical=velocity
    quick.step(dt,snap)
    body.step(dt,snap)
    trail.step(dt,snap)
    armFlight=.32*float+.68*body.track('armFlight',float)+.19*compression
    const drive=pi*(p.pole||0)
    const input=clamp(p.steer||0,-1,1),pressure=clamp(p.carve??input,-1,1)
    stroke=quick.track('stroke',Math.sin(drive)**2)
    sweep=quick.track('sweep',Math.sin(2*drive))
    steer=quick.track('steer',input)
    tuck=body.track('tuck',(p.tuck||0)*smoothstep(speed,5,12)*(1-.76*float))
    brake=quick.track('brake',(p.brake||0)*(1-float))
    back=body.track('back',p.back||0)
    slip=quick.track('slip',p.slip||0)
    const load=body.track('load',p.load??1)
    // The wrists start the change before the mass of the body crosses.
    const change=clamp(1.33*(steer-trail.track('steer',input)),-1,1)*moving*(1-float)*(1-brake)
    const touch=steer*change>0?smoothstep(Math.abs(change),.13,.48)*smoothstep(Math.abs(steer),.03,.63):0
    tap=quick.track('tap',Math.sign(steer)*touch)
    phase+=dt*(speed+lastSpeed)*.5
    lastSpeed=speed
    const breath=Math.sin(t*2.8)*.005
    const chatter=moving*(1-float)*(.003*Math.sin(phase*.9)+.002*Math.sin(phase*1.91))
    // The feet roll to the new edge first. Keep the arms open through the
    // crossover instead of snapping back into a straight-line tuck.
    const contact=(.13+.87*moving)*(1-float*.73)
    const feet=quick.track('feet',pressure)
    bank=(.91*feet+.09*steer)*contact
    const carve=lerp(bank,body.track('lean',pressure)*contact,.68)
    const edge=body.track('edge',Math.abs(pressure))*contact
    // A new edge starts at the feet. Extend through the short interval
    // when they flatten but the previous turn still loads the legs.
    const leaving=Math.max(0,trail.track('arc',Math.abs(pressure))-Math.abs(feet))
    release=quick.track('release',clamp(leaving+.52*Math.abs(change),0,1))*moving*(1-float)*(1-brake)
    powder=body.track('powder',(p.powder||0)*(.46+.54*smoothstep(p.sink||0,.025,.32)))*moving*(1-float)
    // The legs take the first change of slope. Settle back into a
    // sustainable stance on a long bank under the same load.
    const shock=load-trail.track('support',p.load??1)
    const support=clamp(.26*(load-1)+.24*shock,-.19,.28)
    // Gradually return control to the slope load as the impact fades.
    const absorb=lerp(support,-.19,landing*landing)*(1-float)
    const flex=clamp(.304*moving+.185*edge+.183*brake+.53*tuck*(1-(p.board?.14:.39)*edge)+.494*kneeLift+.205*stroke
      +.156*back+.565*compression+absorb-.34*release-.104*powder,0,1)
    const bob=breath+chatter+.006*moving*(p.powder||0)*Math.sin(.72*phase)
    board.visible=liveBoard=!!p.board
    poles.begin(p,snap,dt)
    liveFlex=flex
    for(const {ski,pole} of limbs) ski.visible=pole.visible=!board.visible
    if(board.visible)rideBoard(t,moving,float,carve,edge,flex,bob,p.slip||0,change)
    else rideSkis(t,moving,float,carve,edge,flex,bob,change)
    foldCloth(flex)
    return poles.contacts
  }
  update({idle:true},0,0)
  return {root,update,record,seek,clearHistory:poses.clear}
}
