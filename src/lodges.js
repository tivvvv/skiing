import * as THREE from 'three'
import {random,smooth} from './world.js'
import {lampAt,lamplight,nightLight} from './lamplight.js'
import {lodgeBoundary} from './obstacles.js'
import {mountainWind} from './wind.js'

// Keep the overhangs off the piste, even at sharp bends.
export function lodgeSites(world) {
  const sites=[]
  function place(s,side,gap=0) {
    let edge=-Infinity
    for(let d=-6;d<=6;d++)edge=Math.max(edge,world.center(s+d)*side+world.width(s+d))
    const x=side*(edge+7+gap)
    sites.push({x,s})
  }
  for(const [f,side] of [[.31,1],[.67,-1]]){
    const a=world.length*f
    place(a,side)
    place(a+17,side,5)
    place(a+37,side,1)
  }
  for(const side of [-1,1]){
    place(world.length-52+side*10,side,1)
    place(world.length-21+side*7,side)
    place(world.length+10+side*8,side,4)
  }
  return sites
}

// A chalet is one opaque mesh. Surface tags let the same Lambert pass
// handle diffuse timber, snow, coursed stone and luminous glass.
const TRIM=0,STONE=1,SNOW=2,GLASS=3,BOARDS=5,SHUTTER=6,DORMER=7,DRIFT=8
const powder=0xf3f7ff,ashlar=0x999190,oak=0x502e22,iron=0x40373a
const {sin,cos,abs,PI}=Math

function roofSnow(pitch,ridge,variant){
  // Fold a single blanket over the ridge, rolling it under at the edges.
  // The eaves hold a little extra wind-blown snow on the sheltered side.
  const geo=new THREE.PlaneGeometry(2,2,32,26)
  const points=geo.attributes.position
  for(let i=0;i<points.count;i++){
    const u=points.getX(i),v=-points.getY(i)
    const edge=Math.min((1-abs(u))*16,(1-abs(v))*13)
    const ring=Math.min(2,Math.round(edge))
    const x=u*16/(16-ring)*[4.99,5.286,5.08][ring]
    const z=v*13/(13-ring)*[4.378,4.671,4.438][ring]
    const ripple=.044*sin(x*1.85+z*.84)+.028*cos(x*.86-z*2.1)+.017*sin(z*4+x*2)
    const bank=.084*sin(variant+z*.69-x*.45)+.066*cos(z*.44+x*.72)
    const top=ridge+pitch*(.08-Math.sqrt(x*x+.051))
    const cap=edge<.5?.169:edge<1.5?.481:edge<2.5?.704:.814
    const noise=ripple+.77*bank
    points.setXYZ(i,x+u**9*ripple,top+cap+noise*(edge<.5?.22:1),z+v**9*ripple)
  }
  geo.computeVertexNormals()
  return geo
}

// Four faces by three timber styles share the spare channels of the
// detail map. Margin around each face protects the coarse mip levels.
const wallMid=4.8,yScale=6.25
function panel(variant,nx,nz){
  const side=nx>.5?0:nx<-.5?1:nz>.5?2:3
  return {u:16+side*32,v:21+variant*42,xScale:abs(nx)>.5?4.5:3.4}
}

function bakeWindow(tex,face,x,y,w,h,lit){
  const {u,v,xScale}=face
  for(let row=v-21;row<v+21;row++){
    const dy=(row+.5-v)/yScale+wallMid-y
    if(abs(dy)>h*.5+1.56)continue
    for(let col=u-16;col<u+16;col++){
      const dx=abs((col+.5-u)/xScale-x)-w*.5
      const jamb=Math.max(0,dx-.115,abs(dy)-h*.5-.108)
      const sill=Math.max(0,dx-.178,abs(dy+h*.5+.127)-.106)
      const edge=.6/(1+26*jamb*jamb)+.4/(1+11*sill*sill)
      const warm=lit/(1+6*jamb*jamb)
      const k=(row*128+col)*4
      tex[k+2]=Math.max(tex[k+2],Math.round(255*edge))
      tex[k+3]=Math.max(tex[k+3],Math.round(255*warm))
    }
  }
}

function chalet(variant,tex){
  const rand=random(3007+variant)
  const wood=[0x965939,0x814b33,0xac6b3f][variant]
  const shutter=[0x376661,0xa44631,0x375165][variant]
  const pitch=[.52,.63,.57][variant],slope=Math.atan(pitch)
  const eave=5.19,ridge=eave+4*pitch
  const box=new THREE.BoxGeometry(),spike=new THREE.ConeGeometry(.5,1,5)
  const xyz=[],normal=[],uv=[],color=[],surface=[],indices=[],windows=[]
  const tint=new THREE.Color()

  // Bake boxes and the few curved pieces to one buffer per variant.
  function add(mesh,paint,kind,x=0,y=0,z=0,w=1,h=1,d=1,tilt=0,yaw=0){
    const {position:p,normal:n,uv:st}=mesh.attributes,base=xyz.length/3
    const c=cos(tilt),s=sin(tilt),a=cos(yaw),b=sin(yaw)
    tint.set(paint)
    for(let i=0;i<p.count;i++){
      const X=p.getX(i)*w,Y=p.getY(i)*h,Z=p.getZ(i)*d
      const u=X*c-Y*s,r=n.getX(i)*c-n.getY(i)*s
      xyz.push(x+a*u+b*Z,y+X*s+Y*c,z-b*u+a*Z)
      normal.push(a*r+b*n.getZ(i),n.getX(i)*s+n.getY(i)*c,-b*r+a*n.getZ(i))
      // Follow the long axis of sawn parts through any rotation.
      if(mesh===box&&kind<=TRIM){
        const side=abs(n.getX(i))>.5
        const top=abs(n.getY(i))>.5
        const along=side?Z:X,across=top?Z:Y
        const swap=top?d>w:h>(side?d:w)
        uv.push((swap?across:along)+.51*(x+z),(swap?along:across)+.87*y)
      }else if(kind===BOARDS){
        const nx=n.getX(i),nz=n.getZ(i)
        const {u,v,xScale}=panel(variant,nx,nz)
        uv.push((u+xScale*(X*nz-Z*nx))/128,(v+(Y-wallMid)*yScale)/128)
      }else uv.push(st.getX(i),st.getY(i))
      color.push(tint.r,tint.g,tint.b)
      surface.push(kind)
    }
    for(const i of mesh.index.array)indices.push(i+base)
  }
  function beam(paint,x,y,z,w,h,d,tilt=0,kind=TRIM){
    add(box,paint,kind,x,y,z,w,h,d,tilt)
  }

  // The basement extends below the steepest downslope corner.
  beam(ashlar,0,-1.52,0,8,6.64,6,0,STONE)
  beam(oak,0,1.88,0,8.16,.24,6.12)
  const wall=new THREE.BoxGeometry(8,eave-1.91,6,2)
  const vertices=wall.attributes.position
  wall.translate(0,(eave+1.91)*.5,0)
  for(let i=0;i<vertices.count;i++){
    if(vertices.getY(i)>3&&abs(vertices.getX(i))<.01)vertices.setY(i,ridge)
  }
  add(wall,wood,BOARDS)
  const blanket=roofSnow(pitch,ridge,variant)
  add(blanket,powder,SNOW)

  // Work in local coordinates along a facade so sills and glazing have
  // real depth on both the gables and the long sides.
  function facade(yaw,distance){
    function part(paint,x,y,z,w,h,d,kind=TRIM,tilt=0){
      const t=distance+z
      add(box,paint,kind,x*cos(yaw)+t*sin(yaw),y,t*cos(yaw)-x*sin(yaw),w,h,d,tilt,yaw)
    }
    part.panel=panel(variant,sin(yaw),cos(yaw))
    part.emit=(x,y,strength)=>{
      const nx=sin(yaw),nz=cos(yaw)
      windows.push({x:x*nz+distance*nx,y,z:distance*nz-x*nx,nx,nz,strength})
    }
    return part
  }
  function windowAt(part,x,y,w,h,lit,blinds){
    if(y>2&&y<6)bakeWindow(tex,part.panel,x,y,w,h,lit)
    if(y>2&&y<5&&lit>.3)part.emit(x,y,lit)
    part(oak,x,y,.046,w+.28,h+.22,.14)
    part(wood,x,y,.116,w+.12,h+.08,.084,-lit)
    part(0x879aac,x,y,.158,w,h,.026,GLASS+lit)
    part(oak,x,y,.185,.062,h+.08,.05,-lit)
    part(oak,x,y+h*.15,.185,w,.057,.05,-lit)
    const sill=y-h*.5-.13
    part(oak,x,sill,.16,w+.39,.09,.39)
    part(powder,x,sill+.079,.19,w+.37,.095,.35,SNOW+.28*lit)
    if(blinds)for(const side of [-1,1]){
      const X=x+side*(w*.5+.33)
      part(shutter,X,y,.064,.36,h+.17,.1,SHUTTER+lit*.52)
      for(const a of [-1,1])part(iron,X,y+a*.37*h,.125,.34,.048,.045)
    }
  }
  for(const side of [-1,1]){
    const gable=facade(side>0?0:PI,3),long=facade(side*PI/2,4)
    const x=side*2.52,tilt=-side*slope
    beam(oak,x,ridge-pitch*2.52+.1,0,5.14/cos(slope),.28,9.03,tilt)
    for(let j=-4;j<=4;j++){
      beam(wood,side*4.45,eave-.45*pitch-.11,j,1.04/cos(slope),.2,.16,tilt)
    }
    // Finishing bargeboards and the exposed ends of the purlins.
    for(const dir of [-1,1]){
      gable(wood,dir*2.52,ridge-pitch*2.52+.04,1.51,5.13/cos(slope),.28,.16,TRIM,-dir*slope)
      gable(oak,dir*2.52,ridge-pitch*2.52-.06,1.603,5.14/cos(slope),.048,.046,TRIM,-dir*slope)
      for(const a of [1.69,3.78])gable(wood,dir*a,ridge-pitch*a-.165,.77,.23,.29,1.56)
      gable(oak,dir*3.93,3.53,.003,.22,3.32,.24)
    }
    gable(oak,0,4.91,.072,8.14,.23,.22)
    gable(wood,0,ridge-.22,.75,.28,.41,1.72)
    gable(wood,0,4.91,.196,8.16,.069,.06)
    long(oak,0,4.91,.061,6.08,.23,.18)

    // A door opens onto the snow-covered gallery. Return rails and
    // triangulated supports keep the balcony anchored to the facade.
    gable(oak,0,1.974,.67,8.38,.23,1.49)
    gable(powder,0,2.126,.68,8.39,.12,1.5,SNOW)
    gable(oak,0,2.342,1.31,8.17,.116,.124)
    gable(wood,0,3.095,1.31,8.39,.16,.195)
    gable(powder,0,3.212,1.31,8.4,.106,.213,SNOW)
    for(let k=-11;k<=11;k++){
      const size=k%6===0?.184:.102
      gable(k%6===0?wood:oak,k*.334,2.655,1.31,size,.82,size)
    }
    for(const dir of [-1,1]){
      gable(wood,dir*3.86,3.59,1.31,.19,3.48,.21)
      gable(wood,dir*3.86,3.095,.67,.195,.16,1.38)
      gable(powder,dir*3.86,3.212,.67,.215,.107,1.4,SNOW)
      gable(wood,dir*3.43,4.993,1.31,1.32,.16,.16,TRIM,-dir*.81)
      for(const u of [.32,.67,.99])gable(oak,dir*3.86,2.62,u,.1,.89,.11)
      for(const a of [1.36,3.86]){
        add(box,wood,TRIM,dir*a,1.32,side*3.59,1.72,.19,.18,.78,-side*PI/2)
      }
      windowAt(gable,dir*2.44,3.635,1.246,1.255,rand()<.25?.04:rand()*.32+.6,true)
    }
    gable(oak,0,3.365,.063,1.49,2.37,.16)
    bakeWindow(tex,gable.panel,0,3.365,1.49,2.37,.53)
    gable.emit(0,4.85,1)
    gable(shutter,0,3.35,.176,1.22,2.24,.12)
    gable(0x839fb3,0,3.68,.247,.89,1.24,.04,GLASS+.93)
    gable(oak,0,3.68,.288,.073,1.26,.049)
    gable(oak,0,3.84,.288,.91,.06,.049)
    gable(0xdeaf62,.474,3.126,.284,.14,.048,.09)
    windowAt(gable,0,5.918,1.195,1.142,variant===1?.12:.73,variant!==0)
    const pair=variant!==1
    for(const z of pair?[-1.44,1.44]:[-1.91,0,1.91]){
      windowAt(long,z,3.57,pair?1.36:1.15,1.256,rand()<.28?.05:.64+rand()*.31,pair)
    }
    // Small lower-level lights in the exposed downhill stonework.
    for(const z of [-1.48,1.48])windowAt(long,z,.72,.94,.61,.22,false)

    // Sparse melting fringe at the low edge, clustered around rafters.
    for(let i=0;i<4;i++){
      const start=rand()*7.94-4.1
      for(let j=0;j<3;j++){
        const len=.12+.27*rand(),z=start+j*.094
        add(spike,0xc1d8ec,SNOW,side*5.055,ridge-pitch*5.055+.16-len*.5,z,.059,len,.067,PI)
      }
    }
  }
  if(variant===0){
    // The small dormer faces the piste. Its roof uses the same rounded
    // profile as the main eaves, rotated around the valley axis.
    const dormer=new THREE.BoxGeometry(2.76,1.45,2.15,1,1,2)
    const v=dormer.attributes.position
    for(let i=0;i<v.count;i++){
      if(v.getY(i)>0&&abs(v.getZ(i))<.01)v.setY(i,1.284)
    }
    add(dormer,wood,DORMER,2.49,6.264,0)
    windowAt(facade(PI/2,3.87),0,6.674,1.2,.652,.63,false)
    for(const dir of [-1,1])add(box,oak,TRIM,2.395,7.245,dir*.647,1.483,.146,3.306,dir*slope,PI/2)
    add(blanket,powder,SNOW,2.4,7.636-ridge*.26,0,.26,.26,.384,0,PI/2)
  }
  const chimney=[-2.27,1.72,2.47][variant],z=variant===1?1.23:-.84
  const top=ridge+.76
  beam(ashlar,chimney,top-1.37,z,.808,2.8,.81,0,STONE)
  beam(iron,chimney,top-.12,z,.952,.105,.93)
  for(const dx of [-.32,.32])beam(iron,chimney+dx,top+.103,z,.09,.3,.59)
  beam(iron,chimney,top+.29,z,1.02,.132,.94)
  const cushion=new THREE.SphereGeometry(.5,12,6,0,PI*2,0,PI*.535)
  cushion.scale(1.11,.382,1.044)
  add(cushion,powder,SNOW,chimney,top+.345,z)

  const geometry=new THREE.BufferGeometry()
  for(const [name,values,size] of [['position',xyz,3],['normal',normal,3],['uv',uv,2],['color',color,3],['surface',surface,1]]){
    geometry.setAttribute(name,new THREE.Float32BufferAttribute(values,size))
  }
  geometry.userData.flue=new THREE.Vector3(chimney,top+.148,z)
  geometry.userData.windows=windows
  geometry.setIndex(indices)
  return geometry
}

// Fit a drift to the actual slope rather than a flat skirt under the
// building. Its inner rim is darker where the wall occludes skylight.
function foundation(world,x,s,y,lightMap){
  const steps=12,rings=5
  const corners=[[-1,1],[1,1],[1,-1],[-1,-1],[-1,1]]
  const geo=new THREE.PlaneGeometry(1,1,steps*4,rings)
  const points=geo.attributes.position,colors=[],surface=[]
  for(let i=0;i<points.count;i++){
    const along=i%(4*steps+1),side=Math.min(3,Math.floor(along/steps))
    const t=along/steps-side,v=Math.floor(i/(steps*4+1))/rings
    const [a,b]=corners[side],[c,d]=corners[side+1]
    const u=a+(c-a)*t,w=b+(d-b)*t
    const drift=.13*sin(u*6.3+w*3.8+x)+.082*cos(w*8.7-s)
    const fillet=1-.27*(u*w)**4
    const dx=u*(3.934+v*fillet*(1.05+drift))
    const dz=w*(2.934+v*fillet*(1.12+drift))
    const height=world.height(x+dx,s-dz)-y+(.32+drift)*(1-v*v)-.21*v*v
    points.setXYZ(i,dx,height,dz)
    const shade=.44+.58*(1-(1-v)**3)
    colors.push(shade*.86,shade*.93,shade)
    surface.push(DRIFT+lampAt(lightMap,x+dx,s-dz))
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  geo.setAttribute('surface',new THREE.Float32BufferAttribute(surface,1))
  // Join the two ends of the perimeter before averaging normals.
  const stride=steps*4+1
  for(let i=0;i<geo.index.count;i++){
    const j=geo.index.getX(i)
    if(j%stride===stride-1)geo.index.setX(i,j-stride+1)
  }
  geo.computeVertexNormals()
  return geo
}

// Preserve the original RG noise sequence for the vapour and timber.
function facadeMaterial(scene,tex){
  const rand=random(637)
  for(let i=0;i<tex.length;i+=4){
    tex[i]=rand()*256
    tex[i+1]=rand()*256
  }
  const noise=new THREE.DataTexture(tex,128,128)
  noise.wrapS=noise.wrapT=THREE.RepeatWrapping
  noise.magFilter=THREE.LinearFilter
  noise.minFilter=THREE.LinearMipmapLinearFilter
  noise.generateMipmaps=true
  noise.needsUpdate=true
  const mat=new THREE.MeshLambertMaterial({vertexColors:true})
  mat.addEventListener('dispose',()=>noise.dispose())
  mat.onBeforeCompile=shader=>{
    shader.uniforms.detail={value:noise}
    shader.uniforms.night=nightLight(scene)
    const vary='varying vec4 wall;varying vec2 pane;varying vec3 localNormal;\n'
    shader.vertexShader=vary+shader.vertexShader.replace('#include <common>',`
      #include <common>
      attribute float surface;
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      wall=vec4(position,surface);
      pane=uv;
      // Keep window coordinates right-handed on mirrored chalets.
      if(modelMatrix[0].x<0.&&surface>2.5&&surface<4.5)pane.x=1.-pane.x;
      localNormal=normal;
    `)
    shader.fragmentShader=vary+'uniform sampler2D detail;uniform float night;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 p=wall.xyz;
      vec2 face=vec2(mix(p.x,p.z,abs(localNormal.x)),p.y);
      float kind=wall.w>7.5?2.:wall.w;
      float dark=0.;
      #if NUM_HEMI_LIGHTS > 0
        dark=1.-smoothstep(.19,1.47,hemisphereLights[0].skyColor.g);
      #endif
      float closeUp=1.-smoothstep(27.,102.,length(vViewPosition));
      if(kind>2.5&&kind<4.5){
        // Project the eye ray past the sill, through the curtains and on
        // to a lamp farther inside. All depths are relative to pane width.
        vec3 eye=normalize(vViewPosition);
        vec3 up=mat3(viewMatrix)[1];
        float cosine=abs(dot(eye,normal));
        vec2 slope=vec2(dot(eye,cross(up,normal)),dot(eye,up))/max(.22,cosine);
        vec2 inset=pane-.074*slope;
        vec2 inside=min(inset,1.-inset);
        float opening=smoothstep(-.012,.028,min(inside.x,inside.y));
        float lit=kind-3.,seed=fract(kind*19.3);
        vec2 drape=pane-.133*slope;
        float edge=min(drape.x,1.-drape.x);
        float crisp=1.-smoothstep(.015,.055,fwidth(drape.x));
        float folds=.455+.139*cos(drape.x*95.+drape.y*.85)*crisp;
        edge+=.035*sin(drape.y*4.53+.26);
        float curtain=1.-smoothstep(.105,.144,edge-.049*drape.y+.074*(seed-.5));
        vec2 rear=pane-.56*slope;
        vec2 lamp=rear-vec2(.12+.76*seed,.61+.19*fract(kind*11.2));
        float pool=1./(1.+13.*dot(lamp,lamp));
        float shade=max(abs(lamp.x)+lamp.y*.38-.104,abs(lamp.y)-.059);
        float pendant=1.-smoothstep(-.014,.018,shade);
        float wire=(1.-smoothstep(.001,.011,abs(lamp.x)))*step(.054,lamp.y);
        vec2 timber=texture2D(detail,rear*vec2(.025,.22)).rg-.5;
        float trim=1.-smoothstep(-.2,.44,rear.y+timber.x*.052);
        float cone=1.-smoothstep(-.073,.291,abs(lamp.x)+.58*lamp.y);
        float warm=.49+.77*pool+.19*cone*smoothstep(.02,.15,-lamp.y);
        warm*=1.-.39*trim-.32*wire*crisp+timber.y*.081;
        warm=mix(warm,1.75-lamp.y*12.,pendant*crisp);
        warm*=mix(1.,folds,curtain);
        warm=mix(.086+.162*inset.y,warm,opening);
        vec3 room=vec3(1.,.361,.071)+seed*vec3(0.,.113,.061);
        room+=vec3(0.,.064,.074)*pool;
        // Integrate the light into one soft pool as the window shrinks.
        float poolSize=length(pane-vec2(.39+.22*seed,.63));
        float blur=.46+.56*(1.-smoothstep(.056,.616,poolSize));
        room*=lit*(.204+1.52*dark)*mix(blur,warm,closeUp*(.49+.51*crisp));
        // The reflection picks up cold snowbanks, a rough line of firs
        // and open sky. Frost catches light on the inside of the frame.
        vec3 ray=inverseTransformDirection(reflect(-eye,normal),viewMatrix);
        vec2 ridge=texture2D(detail,ray.xz*.061).rg-.5;
        float az=atan(ray.x,ray.z)*(128./PI2);
        vec2 fir=texture2D(detail,vec2((floor(az)+.5)/128.,.67)).rg;
        float needle=texture2D(detail,vec2(az*(10./128.),ray.y*.86)).x;
        float height=(ray.y+.126-ridge.x*.196)/(.144+fir.x*.226);
        float width=abs(fract(az)-.5)-.16*(needle-.5);
        float crown=1.-smoothstep(.46,.81,width+.78*height);
        float trees=crown*smoothstep(.018,.34,height+.11*needle);
        trees*=.57+.29*needle+.19*fir.y;
        vec2 rim=min(pane,1.-pane);
        float ice=texture2D(detail,pane*.47).x;
        float frost=1.-smoothstep(.008,.067,min(rim.x,rim.y)-ice*.037);
        float grazing=1.-cosine;
        vec3 sky=vec3(.55,.67,.79);
        #ifdef USE_FOG
          sky=fogColor;
        #endif
        sky*=vec3(.58,.82,1.09)*(.193+.32*grazing*grazing)*(1.-.59*night);
        sky*=.748+.13*ridge.y+.35*pane.y;
        sky*=1.-.638*trees+.39*frost*ice;
        outgoingLight=sky+room*(1.-.46*grazing);
      }else if(kind>1.5&&kind<2.5){
        vec2 frost=texture2D(detail,(p.xz+p.y)*.052).rg-.5;
        outgoingLight=(reflectedLight.indirectDiffuse*vec3(.73,.86,1.05)
                      +reflectedLight.directDiffuse*.88)*(.99+.12*frost.x+.06*frost.y);
        outgoingLight+=vec3(.84,.343,.078)*dark*(kind-2.)*(1.-.76*abs(pane.x-.5));
        if(wall.w>7.5)outgoingLight+=night*vec3(.94,.435,.135)*vColor.rgb*(wall.w-8.);
      }else if(kind>.5&&kind<1.5){
        vec2 blocks=face*vec2(1.35,2.94);
        blocks.x+=fract(floor(blocks.y)*.59);
        vec2 stone=texture2D(detail,(floor(blocks)+.5)/128.).rg-.5;
        vec2 chips=texture2D(detail,face*.22).rg-.5;
        vec2 gaps=abs(fract(blocks)-.5)*vec2(2.3,1.);
        float seam=smoothstep(.387,.502,max(gaps.x-.63,gaps.y)+chips.y*.058);
        outgoingLight*=.92+closeUp*(stone.x*.41+chips.x*.31-.28*seam);
        outgoingLight*=1.-.43*smoothstep(.92,1.82,p.y)*(1.-step(3.,p.y));
      }else{
        bool shutter=kind>5.5&&kind<6.8;
        vec2 timber=kind<.5?pane:(shutter?face.yx:face);
        vec2 warp=texture2D(detail,timber*vec2(.018,.042)).rg-.5;
        vec2 grain=texture2D(detail,timber*vec2(.024,.51)+warp*.025).rg-.5;
        float grainTint=1.+closeUp*(warp.x*.32+grain.y*.51);
        float rim=1.-smoothstep(.42,1.23,abs(p.y-3.62));
        float glow=clamp(-kind,0.,1.)+.18*rim;
        if(shutter){
          // Slats sit inside a recessed painted frame. Reduce contrast
          // before they become smaller than a pixel in the distance.
          vec2 uv=min(pane,1.-pane);
          float panel=min(uv.x,uv.y*3.7);
          float slat=pane.y*16.;
          float level=1.-smoothstep(.2,.75,fwidth(slat));
          float bevel=smoothstep(.085,.126,panel)-smoothstep(.127,.16,panel);
          float louvre=fract(slat);
          float shade=(.54+.64*louvre)*(1.-.48*smoothstep(.79,.99,louvre));
          float inset=smoothstep(.131,.164,panel);
          float paint=mix(1.,shade,inset)-.39*bevel;
          glow=(kind-6.)*(.96-.73*uv.x);
          grainTint*=mix(.88,paint,level);
        }else if(kind>4.5){
          float plank=(p.y-1.91)*5.3+warp.x*.021;
          float tone=texture2D(detail,vec2(.5,floor(plank)+.5)/128.).x-.5;
          float joint=smoothstep(.397,.5,abs(fract(plank)-.5));
          float lip=1.-smoothstep(.02,.11,abs(fract(plank)-.108));
          float level=1.-smoothstep(.19,.74,fwidth(plank));
          grainTint*=.95+closeUp*(tone*.37+level*(.19*lip-.55*joint));
          float shelter=smoothstep(4.35,5.47,p.y-max(0.,4.-abs(p.x))*.54);
          float beam=1.-smoothstep(.11,.38,abs(p.y-4.91));
          if(kind<5.5){
            vec2 baked=texture2D(detail,pane).ba;
            outgoingLight*=1.-.55*baked.x*closeUp;
            glow=.83*baked.y*baked.y;
          }
          outgoingLight*=(1.-shelter*.46)*(1.-.47*beam);
        }
        // Local light bounced onto timber, balcony and window casings.
        outgoingLight=(outgoingLight+vec3(.075,.025,.004)*dark*glow)*grainTint;
      }
      if(night>.5){
        // A recessed light above each door throws a warm cone onto the
        // timber and the snow on top of the gallery, with a dimmer return.
        vec3 toLamp=vec3(-p.x,4.86-p.y,sign(p.z)*3.74-p.z);
        float d=length(toLamp);
        float facing=max(0.,dot(localNormal,toLamp)/max(.01,d));
        float shade=smoothstep(-.16,.42,toLamp.y);
        float spot=(.12+.88*facing)*shade*(1.-smoothstep(1.7,4.8,d))/(.34+d*d);
        outgoingLight+=vec3(1.41,.69,.24)*(vColor.rgb+.05)*spot;
        vec3 fixture=vec3(p.x,p.y-4.87,abs(p.z)-3.22);
        outgoingLight+=vec3(.39,.165,.042)/(1.+24.*dot(fixture,fixture));
        if(abs(fixture.z)<.067){
          float light=length(fixture.xy/vec2(.248,.06));
          outgoingLight*=.37+.63*smoothstep(1.,1.44,light);
          outgoingLight+=vec3(2.7,1.52,.66)*(1.-smoothstep(.73,1.,light));
        }
      }
      #include <opaque_fragment>
    `)
  }
  return {mat,noise}
}

// A billow carries the wind it has already travelled through. Integrate
// backwards from the shutter time, sharing the same history for every
// parcel from one flue. Neither a pause nor a seek needs a simulation step.
function chimneyVapour(scene,clouds,noise){
  const count=25,lifetime=3.5,interval=lifetime/count
  const positions=[],shade=[]
  clouds.sort((a,b)=>b.z-a.z)
  for(const source of clouds){
    const shadow=w=>scene.userData.shadowAt?.(source.x,-source.z,w)??0
    const sun=shadow(0),dusk=shadow(1),moon=shadow(3)
    for(let i=0;i<count;i++){
      positions.push(source.x,source.y,source.z)
      shade.push(sun,dusk,moon)
    }
  }
  const flow=new THREE.BufferAttribute(new Float32Array(count*clouds.length*4),4)
  flow.setUsage(THREE.DynamicDrawUsage)
  const geo=new THREE.BufferGeometry()
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geo.setAttribute('shade',new THREE.Float32BufferAttribute(shade,3))
  geo.setAttribute('flow',flow)
  const time={value:0},scale={value:600},weather={value:0}
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{time,scale,weather,sun:scene.userData.lightDir??{value:new THREE.Vector3(1,1,0).normalize()},
      mist:{value:scene.fog?.color??new THREE.Color(0xc5d8ed)},detail:{value:noise}},
    vertexShader:`
      attribute vec4 flow;
      attribute vec3 shade;
      uniform float time,scale,weather;
      uniform vec3 sun,mist;
      varying vec4 puff;
      varying vec3 tint;
      varying vec2 light;
      void main(){
        float age=flow.z,power=flow.w;
        float birth=time-${lifetime}*age;
        float phase=.113*position.z+.63*position.x+birth*3.67;
        float swell=sin(phase)+.42*cos(phase*2.37);
        // Hot air escapes below the cap, then rolls into the crosswind.
        float lift=age*(6.77-2.08*age)*(1.-.28*power);
        vec2 drift=flow.xy*(.48+.52*smoothstep(0.,.52,age));
        vec3 p=position+vec3(.42+drift.x,.03+lift,drift.y);
        p+=age*vec3(.37*cos(phase),.29*swell,.36*sin(.71*phase+age*5.));
        vec4 pos=viewMatrix*vec4(p,1.);
        float fade=(1.-smoothstep(70.,208.,-pos.z))*smoothstep(0.,.044,age);
        float size=.68+age*(3.29+1.04*power+.43*swell);
        float mass=(1.-age)*(1.-age)*(.94+.16*swell);
        mass*=1.+.21*smoothstep(14.,53.,-pos.z);
        puff=vec4(vec2(.006*phase+.02*age,.008*phase-.022*age),age,fade*mass);
        vec3 dir=mat3(viewMatrix)*sun;
        light=vec2(dir.x,-dir.y);
        float shadow=weather==3.?shade.z:weather==1.?shade.y:weather==2.?0.:shade.x;
        vec3 color=weather==3.?vec3(.209,.296,.463):weather==1.?vec3(1.03,.716,.625):
                   weather==2.?vec3(.55,.681,.785):vec3(.812,.872,.958);
        vec3 core=weather==3.?vec3(.197,.247,.338):weather==1.?vec3(.365,.309,.368):vec3(.265,.338,.45);
        // Forward scattering is strongest towards a low sun or moon.
        float backlight=max(0.,dot(dir,normalize(pos.xyz)));
        float halo=backlight*backlight*(1.-shadow)*(weather==2.?0.:1.);
        color=mix(core,color,smoothstep(.035,.565,age));
        color*=1.+.53*halo;
        tint=mix(color*(1.-.32*shadow),mist,smoothstep(45.,170.,-pos.z));
        gl_PointSize=min(256.,scale*size/max(1.,-pos.z));
        gl_Position=projectionMatrix*pos;
      }
    `,
    fragmentShader:`
      varying vec4 puff;
      varying vec3 tint;
      varying vec2 light;
      uniform sampler2D detail;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        vec2 curl=texture2D(detail,puff.xy+uv*.038).rg-.5;
        vec2 p=uv+.218*curl;
        vec2 wisps=texture2D(detail,puff.yx-p*.097).rg-.5;
        float d=dot(p,p)+.063*wisps.x;
        float alpha=(1.-smoothstep(.008,.192,d))*(1.-smoothstep(.18,.25,dot(uv,uv)));
        alpha*=puff.w*(.405+.421*curl.y+.291*wisps.y);
        float side=dot(p,light)+.64*curl.x+.29*wisps.y;
        gl_FragColor=vec4(tint*(.96+.91*side+.16*puff.z),alpha);
        #include <colorspace_fragment>
      }
    `
  })
  const vapour=new THREE.Points(geo,material),wind={}
  vapour.onBeforeRender=(renderer,scene,camera)=>{
    scale.value=renderer.domElement.height*.5*camera.projectionMatrix.elements[5]
  }
  scene.add(vapour)
  return (s,t,behind)=>{
    time.value=t
    weather.value=scene.userData.weather??0
    let first=clouds.length,last=0
    for(let j=0;j<clouds.length;j++){
      const source=clouds[j],d=source.z+s
      if(d>=behind||d<=-210)continue
      first=Math.min(j,first)
      last=j+1
      const phase=t/interval+j*.618
      const offset=phase-Math.floor(phase)
      let x=0,z=0,gust=0,prev=0
      for(let i=0;i<count;i++){
        const age=(i+offset)*interval,dt=age-prev
        mountainWind(t-age+.5*dt,weather.value,source.x,-source.z,wind)
        x+=wind.x*dt
        z+=wind.z*dt
        gust+=wind.power*dt
        flow.setXYZW(j*count+i,x,z,age/lifetime,age?gust/age:wind.power)
        prev=age
      }
    }
    vapour.visible=first<last
    if(!vapour.visible)return
    geo.setDrawRange(first*count,(last-first)*count)
    flow.needsUpdate=true
  }
}

export function createLodges(scene,world) {
  const tex=new Uint8Array(128*128*4)
  const models=[0,1,2].map(variant=>chalet(variant,tex))
  const {mat:material,noise}=facadeMaterial(scene,tex),clouds=[]
  const pool=lamplight(scene,world,material)
  const obstacles=[]
  const houses=lodgeSites(world).map(({x,s},i)=>{
    const mesh=new THREE.Mesh(models[(i+world.seed)%3],material)
    const y=world.height(x,s)
    mesh.position.set(x,y,-s)
    if((i+world.seed)%3===0&&x>world.center(s))mesh.scale.x=-1
    for(const w of mesh.geometry.userData.windows){
      // The raised gallery intercepts the light immediately below the
      // gable windows. Its porch lamp reaches beyond the handrail.
      const porch=w.y>4,front=abs(w.nz)>.5
      const reach=porch?3.45:front?2.95:2.15
      const X=x+(w.x+w.nx*reach)*mesh.scale.x,S=s-w.z-w.nz*reach
      const height=y+w.y-world.height(X,S)
      const power=w.strength*(porch?.41:.31)*Math.min(1,Math.max(0,height),4/Math.max(1,height))
      const wide=porch?5.1:2.6,deep=porch?6.9:5.95
      const drop=y+w.y-world.height(x+w.x*mesh.scale.x,s-w.z)
      pool(X,S,front?wide:deep,front?deep:wide,power,(dx,ds)=>{
        if(!front)return .14+.86*smooth(reach+dx*w.nx*mesh.scale.x)
        // Height of the ray where it passes through the balcony. The deck
        // blocks it, and the rail casts a softer band farther out.
        const d=Math.max(1,reach-ds*w.nz)
        const h=w.y-1.31*(drop/d+(height-drop)/reach)
        return .13+.87*smooth(h-1.81)*(.64+.36*smooth(abs(h-3.1)*1.76))
      })
    }
    if(i%3!==1)clouds.push(mesh.geometry.userData.flue.clone().multiply(mesh.scale).add(mesh.position))
    mesh.castShadow=mesh.receiveShadow=true
    const drift=new THREE.Mesh(foundation(world,x,s,y,scene.userData.lamplight),material)
    drift.scale.x=mesh.scale.x
    drift.receiveShadow=true
    mesh.add(drift)
    scene.add(mesh)
    obstacles.push(lodgeBoundary(x,s,y))
    return mesh
  })
  const vapour=chimneyVapour(scene,clouds,noise)
  function update(s,t=0,behind=72){
    // The chimney and its shadowed roof can be in the frame for the
    // whole flight. Revisit the same puff on every aperture sample.
    vapour(s,t,behind)
    for(const house of houses){
      const d=-house.position.z-s
      house.visible=d>=-behind && d<580
      house.castShadow=house.visible && d<88
      house.children[0].visible=d<160
    }
  }
  update(0)
  return {obstacles,update}
}
