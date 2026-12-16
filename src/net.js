import * as T from 'three'
import {mountainWind} from './wind.js'
import {nightLight} from './lamplight.js'
import {lightSurface} from './headlamp.js'
import {visibilityGLSL} from './sightline.js'
import {netAnchors,netTop} from './netline.js'
import {smooth} from './world.js'

// The collars trap both selvedges. The reflective sleeve sits above the
// top rope. The buried end is open and the cap is domed.
function stake(){
  const v=[],normals=[],colors=[],indices=[],sides=8
  const orange=0xff4110,carbon=0x192539,steel=0x50627a,tape=0xf2ffeb
  let y=-.24,r=.071
  function tube(h,radius,tint){
    const color=new T.Color(tint),base=v.length/3
    const scale=1/Math.hypot(radius-r,h-y),ny=(r-radius)*scale,f=(h-y)*scale
    for(let i=0;i<sides;i++){
      const a=i*2*Math.PI/sides,c=Math.cos(a),d=Math.sin(a)
      v.push(c*r,y,d*r,c*radius,h,d*radius)
      const m=base+i*2,k=base+2*((i+1)%sides)
      indices.push(m,m+1,k)
      if(radius)indices.push(k,m+1,k+1)
      normals.push(c*f,ny,d*f,c*f,ny,d*f)
      colors.push(color.r,color.g,color.b,color.r,color.g,color.b)
    }
    y=h;r=radius
  }
  tube(.145,.071,carbon)
  tube(.167,.047,steel)
  tube(.205,.043,orange)
  tube(.765,.043,carbon)
  tube(.837,.049,steel)
  tube(1.493,.043,carbon)
  tube(1.513,.055,steel)
  tube(1.608,.055,carbon)
  tube(1.621,.045,steel)
  tube(1.696,.045,orange)
  tube(1.791,.045,tape)
  tube(1.829,.047,orange)
  tube(1.845,.048,carbon)
  tube(1.868,0.,tape)
  const g=new T.BufferGeometry()
  g.setIndex(indices)
  g.setAttribute('position',new T.Float32BufferAttribute(v,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return g
}

const braid=`
  // Filter the two families of cords independently. A pixel looking
  // down the net can span many cords in one direction and few in the
  // other. Blend to their integrated area before they become subpixel.
  vec2 stitch=vUv*vec2(29.,13.);
  vec4 puffs=texture2D(netGrain,vec2(station*13.,stitch.y*1.1)/512.);
  vec4 chips=texture2D(netGrain,vec2(station*69.,stitch.y*7.9)/512.);
  stitch+=.084*(puffs.rg-.5)+.021*(chips.ba-.5);
  vec2 grid=vec2(stitch.x+stitch.y,stitch.x-stitch.y);
  vec2 offsetCord=fract(grid+.5)-.5;
  vec2 d=abs(offsetCord);
  vec2 w=max(vec2(.008),.58*fwidth(grid));
  float hem=abs(vUv.y-.5);
  float ends=min(vUv.x,1.-vUv.x);
  float radius=.055+.022*smoothstep(.31,.47,hem)+.009*(puffs.b-.5);
  vec2 cover=max(vec2(0.),min(d+w,vec2(radius))-max(d-w,vec2(-radius)))/(.0001+2.*w);
  cover=mix(cover,vec2(2.*radius),smoothstep(.21,.47,w));
  float hole=(1.-cover.x)*(1.-cover.y);
  float knotAA=min(.23,max(w.x,w.y));
  float knot=(1.-smoothstep(.117-knotAA,.158+knotAA,length(d)))*(1.-smoothstep(.045,.18,knotAA));
  float detail=1.-smoothstep(.13,.38,min(w.x,w.y));
  float ny=.5*fwidth(vUv.y)+.0004;
  float nx=.5*fwidth(vUv.x)+.0003;
  float edge=1.-vUv.y;
  float rib=min(edge,.48*vUv.y);
  float web=1.-smoothstep(.033-ny,.033+ny,rib);
  float cord=1.-smoothstep(.002-ny,.004+ny,abs(rib-.026));
  float reflector=1.-smoothstep(.035-nx,.035+nx,abs(ends-.098));
  reflector*=1.-smoothstep(.006-ny,.007+ny,abs(edge-.0145));
  float seam=1.-smoothstep(.016-nx,.0166+nx,ends);
  float weave=max(1.-hole,max(web,knot));
  float density=1.-detail;
  weave+=hole*density*.14*(1.-web);
  weave=max(weave,seam);

  // Snow accumulates by the foot rope and on the top edge of its tape.
  float freeze=.48*puffs.a+.17*puffs.b+.35*chips.r;
  float snow=max(smoothstep(.56,.81,freeze+(.063-vUv.y)*6.2),
     smoothstep(.50,.77,freeze+(.0031-edge)*28.));
  weave=max(weave,snow*.43*smoothstep(.55,.97,puffs.a));
  diffuseColor.a*=weave;

  // The two strands pass over one another and tighten at the knot.
  float crossCord=d.x<d.y?offsetCord.x:-offsetCord.y;
  float narrow=clamp(crossCord/radius,-1.,1.);
  float roundCord=.31*narrow-.39*narrow*narrow+.18*(chips.a-.5);
  vec3 thread=vec3(1.,.046,.003)*(.96+.14*vUv.y+detail*roundCord);
  thread+=vec3(.12,.034,.008)*detail*(1.-smoothstep(.02,.52,abs(narrow-.33)));
  thread*=1.+.12*detail*(cover.x-cover.y)-.28*knot;
  thread+=knot*vec3(.09,.073,.026)*(1.-smoothstep(.02,.075,abs(offsetCord.x-.056)));
  vec3 border=mix(vec3(1.,.091,.004),vec3(.41,.018,.006),cord*.8);
  vec3 pigment=mix(thread,border,web);
  pigment=mix(pigment,vec3(1.,.9,.56),reflector);
  // The two sewn edges meet the reinforced pole sleeve.
  pigment=mix(pigment,vec3(.49,.033,.008),.83*seam);
  float join=abs(fract(vUv.x*99.)-.5);
  float dash=1.-smoothstep(.19-nx*94.,.27+nx*94.,join);
  float stitchMark=abs(abs(edge-.015)-.010);
  float loop=1.-smoothstep(.0006-ny,.0013+ny,stitchMark);
  pigment+=vec3(.11,.084,.033)*dash*loop*(1.-smoothstep(.0008,.005,ny));
  pigment*=1.-.14*(1.-smoothstep(.04,.23,vUv.y));
  pigment=mix(pigment,vec3(.66,.747,.87),snow);
  diffuseColor.rgb*=pigment;
  totalEmissiveRadiance+=pigment*(.21+.27*night+reflector*(.19+.43*night))*(1.-.82*snow);
`

// Both surfaces clear the chase camera together. Keep the full assembly
// visible to the photo lens, even when it passes just behind a sleeve.
function material(scene,focus,posts=false){
  const m=new T.MeshLambertMaterial({
    transparent:true,vertexColors:posts,side:posts?T.FrontSide:T.DoubleSide,depthWrite:posts
  })
  m.forceSinglePass=true
  if(!posts)m.defines={USE_UV:1}
  m.onBeforeCompile=shader=>{
    shader.uniforms.racer=focus
    shader.uniforms.night=nightLight(scene)
    lightSurface(shader,scene.userData.beam)
    if(!posts){
      // Keep the grain, knots and patches of frost on the moving cords.
      shader.uniforms.netGrain=scene.userData.skyUniforms.grain
      shader.vertexShader='attribute float restS; varying float station;\n'+shader.vertexShader
        .replace('#include <begin_vertex>','#include <begin_vertex>\nstation=restS;')
      shader.fragmentShader='varying float station;uniform sampler2D netGrain;\n'+shader.fragmentShader
    }
    shader.fragmentShader='uniform vec4 racer;uniform float night;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        ${posts?`#include <color_fragment>
          float tape=.094+.53*smoothstep(.59,.91,diffuseColor.g);
          totalEmissiveRadiance+=diffuseColor.rgb*(tape*night);`:braid}
        ${visibilityGLSL}
        if(racer.w>.5)diffuseColor.a*=visibility;
        if(diffuseColor.a<.003)discard;`)
  }
  return m
}

// The pocket takes the initial load. Tension reaches the adjacent stakes
// slightly later. Each impact runs on the clock of the skier who struck it.
function impulse(p,s,pocket){
  const hit=p?.netTouch
  if(!hit||p.idle)return 0
  const distance=Math.abs(s-hit.s),reach=pocket?2.35:5.1
  const age=(p.netTime??p.time)-hit.at-distance*(pocket?.024:.035)
  if(distance>=reach||age<=0||age>=1.45)return 0
  const ring=Math.sin(age*(pocket?16:13.1))*Math.exp(-4.6*age)
  return -hit.normal*hit.strength*1.54*ring*(1-smooth(distance/reach))*(1-smooth((age-1)/.45))
}

// Rebuild from the shared rest line on every seek. Moving bindings are
// local to this mesh, so no draw can alter the next physics step.
export function safetyNet(scene,world,focus){
  const anchors=netAnchors(world)
  if(anchors.length<2)return ()=>{}
  const poles=new T.InstancedMesh(stake(),material(scene,focus,true),anchors.length)
  poles.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const ties=anchors.map(({h,lean},i)=>{
    const a=anchors[i-1]??anchors[i],b=anchors[i+1]??anchors[i]
    return {dx:(b.x-a.x)/(b.s-a.s),length:Math.hypot(h,lean),bend:NaN}
  })
  const transform=new T.Matrix4(),rotation=new T.Quaternion()
  const up=new T.Vector3(0,1,0),axis=new T.Vector3(),scale=new T.Vector3(),foot=new T.Vector3()
  function flex(p,rival){
    let dirty=false
    for(let i=0;i<anchors.length;i++){
      const {x,y,s,h,lean}=anchors[i],tie=ties[i]
      const bend=.37*Math.tanh(.9*(impulse(p,s,false)+impulse(rival,s,false)))
      if(tie.bend===bend)continue
      tie.bend=bend
      tie.x=lean+bend
      tie.z=tie.dx*bend
      const rise=Math.sqrt(tie.length**2-tie.x**2-tie.z**2)
      tie.drop=h-rise
      rotation.setFromUnitVectors(up,axis.set(tie.x,rise,tie.z).normalize())
      transform.compose(foot.set(x,y,-s),rotation,scale.set(1,tie.length/1.58,1))
      poles.setMatrixAt(i,transform)
      dirty=true
    }
    if(dirty)poles.instanceMatrix.needsUpdate=true
  }
  poles.castShadow=poles.receiveShadow=true
  const spans=anchors.length-1,cols=8,rows=5,count=(cols+1)*(rows+1)*spans
  const g=new T.BufferGeometry(),idx=[],uv=[],restS=[]
  const position=new T.BufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage)
  const columns=[]
  for(let i=0;i<spans;i++){
    const a=anchors[i],b=anchors[i+1],dx=(b.x-a.x)/(b.s-a.s)
    for(let j=0;j<=cols;j++){
      const u=j/cols,x=a.x+(b.x-a.x)*u,s=a.s+(b.s-a.s)*u
      const k=4*u*(1-u)
      const y=world.height(x,s)-.053+k*.018*Math.cos(s*2.)
      const high=netTop(anchors,i,u)
      columns.push({x,y,s,k,high,dx,u,left:ties[i],right:ties[i+1]})
      for(let l=0;l<=rows;l++){
        const m=uv.length/2
        const v=l/rows,slack=k*4*v*(1-v)
        restS.push(s)
        uv.push(u+.005*slack*Math.sin(2.2*s+5*v),v+.011*slack*Math.cos(2.1*s-8*v))
        if(j<cols&&l<rows)idx.push(m,m+rows+1,m+1,m+1,m+rows+1,m+rows+2)
      }
    }
  }
  g.setAttribute('position',position)
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setAttribute('restS',new T.Float32BufferAttribute(restS,1))
  g.setIndex(idx)
  const fabric=new T.Mesh(g,material(scene,focus))
  // Wind-blown cords are too fine for the depth map. Only the binding
  // has a stable shadow at the map's texel pitch.
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  depth.defines={USE_UV:1}
  depth.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',
      'if(vUv.y<.968&&vUv.y>.063)discard;')
  }
  fabric.customDepthMaterial=depth
  fabric.material.addEventListener('dispose',()=>depth.dispose())
  fabric.castShadow=fabric.receiveShadow=true
  fabric.renderOrder=1
  scene.add(poles,fabric)
  const wind={}
  function wave(t,weather,p,rival){
    flex(p,rival)
    let i=0
    for(const {x,s,k,y,high,dx,u,left,right} of columns){
      const {x:cross,z,power}=mountainWind(t,weather,x,s,wind)
      const pressure=(cross+dx*z)*.021/(1+dx*dx)
      const flutter=(.012+.024*power)*Math.sin(.98*s+4.4*t)
      const push=.42*Math.tanh(impulse(p,s,true)+impulse(rival,s,true))
      const tx=left.x+(right.x-left.x)*u,tz=left.z+(right.z-left.z)*u
      const rise=high-y-left.drop-(right.drop-left.drop)*u+k*(.23*flutter-.48*push*push)
      for(let l=0;l<=rows;l++){
        const v=l/rows,bow=4*v*(1-v)
        // Zero at every post and along the buried foot rope.
        const pocket=k*((pressure+flutter+push)*bow+v*(pressure*.28+push*.32))
        position.setXYZ(i++,x+tx*v+pocket,y+rise*v,-s+tz*v+dx*pocket)
      }
    }
    position.needsUpdate=true
    g.computeVertexNormals()
  }
  wave(0,0)
  g.attributes.normal.setUsage(T.DynamicDrawUsage)
  g.computeBoundingSphere()
  g.boundingSphere.radius+=1.1
  poles.computeBoundingSphere()
  poles.boundingSphere.radius+=.55
  return (p,t,weather,behind=32,rival)=>{
    const show=p.s>anchors[0].s-430&&p.s<anchors.at(-1).s+behind
    poles.visible=fabric.visible=show
    if(show)wave(t,weather,p,rival)
  }
}
