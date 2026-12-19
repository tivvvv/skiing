import {glare} from './optics.js'
import * as T from 'three'
import {random} from './world.js'
import peaks from '../assets/range.png'
import sunset from '../assets/dusk.png'
import {courseDye} from './coursedye.js'
import {bindImprint} from './snowprint.js'
import {massif} from './massif.js'
import {lakeMirror} from './lakemirror.js'
import {lakeFrost} from './lakefrost.js'
import {skyFragment} from './sky.js'
import {flakes} from './weather.js'
import {snowRelief,iceGrains} from './snowrelief.js'
import {glacierRelief} from './glacier.js'
import {ahead,behind,restoreStrip} from './opening.js'
import {slopeGeometry,span,firstStrip,snowHeight} from './slopegeometry.js'
import {mountainTerrain} from './mountainmesh.js'
import {canopyCover,canopyPitch,morning,evening,moon} from './canopy.js'
import {snowFragment,snowShadows,frozenLake} from './surface.js'
import {snowfallFog} from './mist.js'
import {valleyCover} from './valleyshade.js'
import {beamGLSL,createBeam} from './headlamp.js'

const weather={value:0},clock={value:0},lightDir={value:new T.Vector3()}
const grainTravel={value:new T.Vector4(0,-1,0,0)}
let frost,crystals,crevasses,noiseMap,panorama,twilight,lakeIce

function repeatingMap(data,size,format){
  const map=new T.DataTexture(data,size,size,format)
  map.wrapS=map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter
  map.anisotropy=4
  map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true
  return map
}
export function installRelief({data,size},ice){
  if(ice)crevasses=repeatingMap(data,size)
  else frost=repeatingMap(data,size)
}
function iceMap(){
  if(!frost){
    const {data,size}=snowRelief()
    frost=repeatingMap(data,size)
  }
  return frost
}
function noise(){
  if(noiseMap)return noiseMap
  const size=512,bytes=new Uint8Array(size*size*4),rnd=random(7841)
  for(let i=0;i<bytes.length;i++)bytes[i]=Math.floor(rnd()*256)
  noiseMap=repeatingMap(bytes,size)
  return noiseMap
}
export async function loadSkies(){
  const loader=new T.TextureLoader()
  const maps=await Promise.all([loader.loadAsync(peaks),loader.loadAsync(sunset)])
  for(const texture of maps){
    texture.wrapS=T.MirroredRepeatWrapping
    texture.colorSpace=T.SRGBColorSpace
  }
  panorama=maps[0];twilight=maps[1]
}
export function atmosphere(scene,world){
  scene.fog=new T.FogExp2(0xc5d8ed,.0031)
  const cliffs=world.index===1?valleyCover(world):null
  scene.userData.shadowAt=cliffs?.shadowAt
  scene.userData.weather=0
  scene.userData.beam=createBeam()
  const bloom=glare(scene)
  const snow=flakes(scene,lightDir)
  const firstRidge=scene.children.length
  massif(scene,world,weather,noise(),clock)
  const sky=new T.Mesh(new T.SphereGeometry(30000,64,40),new T.ShaderMaterial({
    side:T.BackSide, depthWrite:false,fog:false,
    uniforms:{weather,grain:{value:noise()},clock,pano:{value:panorama},turn:{value:world.sky},descent:{value:0}},
    vertexShader:`
      varying vec3 d;
      void main(){
        d=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:skyFragment
  }))
  sky.renderOrder=-30
  if(world.explore&&world.lake)scene.userData.lakeMirror=lakeMirror(scene,world.lake,sky,scene.children.slice(firstRidge))
  const sun=new T.DirectionalLight(0xfff0d6,2.3)
  const hemi=new T.HemisphereLight(0xe3eeff,0x91a4cb,1.8)
  sun.castShadow=true
  Object.assign(sun.shadow.camera,{left:-38,right:38,top:38,bottom:-38,near:1,far:205})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.bias=-.00013;sun.shadow.normalBias=.028
  const offset=new T.Vector3()
  scene.add(sun,sun.target,hemi,sky)
  scene.userData.skyUniforms=sky.material.uniforms
  scene.userData.lightDir=lightDir
  let prev=-1,direct=1
  return function update(camera,p,m,t,res,width=Math.round(res*camera.aspect)){
    const dusk=m===1,storm=m===2,night=m===3
    bloom(camera,width,res,dusk)
    clock.value=t
    // A short, fixed shutter for the smallest snow crystals. Derive it
    // from the recorded velocity, never from the last displayed frame.
    // Cap the streak in the image too, especially with a close lens.
    const frustum=2/camera.projectionMatrix.elements[5]
    grainTravel.value.set(Math.sin(p.yaw),-Math.cos(p.yaw),p.speed/1490,.004*frustum)
    sky.material.uniforms.turn.value=(world.sky)+(camera.aspect<.92?.055:0)
    if(prev!==m||weather.value!==m){
      prev=m
      weather.value=m
      sky.material.uniforms.pano.value=dusk?twilight:panorama
      sun.color.set(night?0xa0d9ff:dusk?0xffb67c:storm?0xdef0ff:0xfff0d6)
      hemi.color.set(night?0x7499e3:dusk?0xb5bfed:storm?0xc6ddf6:0xe3eeff)
      hemi.groundColor.set(night?0x3d82a5:dusk?0xb889a0:0x91a4cb)
      direct=night?1.27:storm?.84:dusk?2.56:2.3
      scene.userData.sunlight=direct
      scene.userData.weather=m
      hemi.intensity=night?.88:storm?2.1:dusk?1.64:1.8
      offset.fromArray(night?moon:dusk?evening:morning)
      lightDir.value.copy(offset).normalize()
      scene.fog.color.set(night?0x436490:dusk?0xe5adc0:storm?0xc4d6e6:0xc5d8ed)
      // Match tree and prop visibility to the average column of snow.
      scene.fog.density=storm?.00354:dusk?.00265:.00288
    }
    const shade=cliffs?cliffs.shadowAt(p.x,p.s,m):0
    snow(m,t,res,camera.position,shade,p.at!==undefined)
    scene.userData.shelter=shade
    sun.intensity=direct*(1-.85*shade)
    sky.position.copy(camera.position)
    sky.material.uniforms.descent.value=p.s/world.length
    sun.target.position.set(p.x,p.y-3,-p.s-12)
    sun.position.copy(sun.target.position).add(offset)
  }
}

function shadeMap({data,width,height}){
  const tex=new T.DataTexture(data,width,height)
  tex.generateMipmaps=true;tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.needsUpdate=true
  return tex
}

// A course always generates the same trees. Cache only the CPU field as
// the player cycles through routes. The scene still owns its GPU texture.
const treeShadows=new WeakMap()
function snowMaterial(scene,world,trees,focus){
  if(!crystals){
    const {data,size}=iceGrains()
    crystals=repeatingMap(data,size)
  }
  if(!treeShadows.has(world))treeShadows.set(world,canopyCover(world,trees))
  const cover=shadeMap(treeShadows.get(world))
  const cliff=world.index===1?shadeMap(valleyCover(world)):null
  const mat=new T.MeshLambertMaterial()
  const lamps=scene.userData.lamplight
  if(lamps)mat.defines={...mat.defines,LAMPLIGHT:1}
  if(cliff)mat.defines={...mat.defines,ICEFALL:1}
  if(world.explore)mat.defines={...mat.defines,EXPLORE:1}
  const dye=courseDye(mat,world)
  mat.addEventListener('dispose',()=>{cover.dispose();cliff?.dispose()})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.lightDir=lightDir;shader.uniforms.skiTime=clock
    shader.uniforms.reliefMap={value:iceMap()}
    shader.uniforms.iceGrains={value:crystals}
    shader.uniforms.grainTravel=grainTravel
    Object.assign(shader.uniforms,scene.userData.beam)
    shader.uniforms.canopy={value:cover}
    shader.uniforms.size={value:new T.Vector2(cover.image.width,cover.image.height).multiplyScalar(canopyPitch(world))}
    if(world.explore){
      const lake=world.lake
      if(!lakeIce){
        const {data,size}=lakeFrost()
        lakeIce=repeatingMap(data,size,T.RGFormat)
      }
      shader.uniforms.lakeFrost={value:lakeIce}
      Object.assign(shader.uniforms,scene.userData.lakeMirror)
      shader.uniforms.snowFocus={value:focus}
      shader.uniforms.glacialLake={value:lake?new T.Vector4(lake.x,lake.s,lake.rx,lake.rs):new T.Vector4(0,-10000,1,1)}
    }
    shader.uniforms.grain={value:noise()};shader.uniforms.weather=weather
    if(lamps)shader.uniforms.lamplight={value:lamps}
    if(cliff){
      if(!crevasses){
        const {data,size}=glacierRelief()
        crevasses=repeatingMap(data,size)
      }
      shader.uniforms.iceWall={value:crevasses}
      shader.uniforms.cliffMap={value:cliff}
      shader.uniforms.cliffSize={value:new T.Vector2(cliff.image.width,cliff.image.height)}
    }
    shader.vertexShader=`
      varying vec3 skiP;varying vec3 skiN;varying vec2 trail;
      #ifdef ICEFALL
        attribute vec2 glacier;
        varying float iceDepth;
      #endif
      #if defined(NEAR_SLOPE) || defined(RANGE_BELT)
        attribute vec4 distant;
      #endif
      #ifdef EXPLORE
        uniform vec2 snowFocus;
      #endif
    `+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
        skiN=normal;trail=uv;
        #ifdef EXPLORE
          #if defined(NEAR_SLOPE) || defined(RANGE_BELT)
            // Fade to the parent triangle before the rim changes.
            // Follow the rider even while a photo lens orbits above.
            vec2 offset=abs(position.xz-snowFocus);
            float radius=max(offset.x,offset.y);
            #ifdef NEAR_SLOPE
              float blend=smoothstep(22.,55.,radius);
            #else
              float blend=smoothstep(172.,340.,radius);
            #endif
            transformed.y=mix(position.y,distant.x,blend);
            vec2 broad=distant.yz;
            float ny=sqrt(max(0.,1.-dot(broad,broad)));
            skiN=normalize(mix(normal,vec3(broad.x,ny,broad.y),blend));
            trail.y=mix(trail.y,distant.w,blend);
          #endif
        #else
        #ifdef NEAR_SLOPE
          // A remote lens can be two strips from the skier. Keep the
          // dense surface under the skis and taper before any LOD swap.
          float focus=clamp(cameraPosition.z,rider.y-15.,rider.y+15.);
          float blend=smoothstep(19.,43.,abs(focus-position.z));
          transformed.xy+=distant.xy*blend;
          float ny=sqrt(max(0.,1.-dot(distant.zw,distant.zw)));
          skiN=normalize(mix(normal,vec3(distant.z,ny,distant.w),blend));
        #endif
        // Fold the skirt into the deep valley behind the last visible
        // shoulder. A new strip starts entirely below the skyline.
        transformed.y-=smoothstep(595.,839.,abs(cameraPosition.z-position.z))*287.;
        #endif
        #ifdef ICEFALL
          iceDepth=glacier.x;
          #ifdef NEAR_SLOPE
            iceDepth=mix(glacier.x,glacier.y,blend);
          #endif
        #endif
        // IMPRINT_VERTEX
        skiP=transformed;`)
    shader.fragmentShader='varying vec3 skiP;varying vec3 skiN;varying vec2 trail;uniform sampler2D grain;uniform sampler2D canopy;uniform vec2 size;uniform vec3 lightDir;uniform sampler2D reliefMap;uniform float weather,skiTime;\n'+shader.fragmentShader
      .replace('#include <shadowmap_pars_fragment>',`#include <shadowmap_pars_fragment>
        #include <shadowmask_pars_fragment>
        uniform sampler2D iceGrains;
        uniform vec4 grainTravel;
        ${snowShadows}
        ${beamGLSL}
        ${world.explore?frozenLake:''}
        ${snowfallFog}
        #ifdef LAMPLIGHT
          uniform sampler2D lamplight;
        #endif
        #ifdef ICEFALL
          uniform sampler2D cliffMap,iceWall;
          uniform vec2 cliffSize;
          varying float iceDepth;
        #endif
        vec4 grit(vec2 q){return texture2D(grain,q/512.)-.5;}
        vec4 mineral(vec3 p,vec3 w){
          return grit(p.zy)*w.x+grit(p.xz)*w.y+grit(p.xy)*w.z;
        }`)
      .replace('#include <opaque_fragment>',snowFragment)
      .replace('#include <fog_fragment>',`
        if(weather!=2.){
          // Keep a little relief on the high shoulders above the deck of
          // cloud. At full fog density they become flat, solid silhouettes.
          float depth=fogDensity*vFogDepth;
          #ifdef EXPLORE
            depth*=mix(1.,.46,smoothstep(100.,850.,dist));
          #endif
          float air=1.-exp(-depth*depth);
          float haze=smoothstep(125.,465.,dist);
          float variation=high.g*.19+low.a*.18+w.r*.09;
          #ifdef EXPLORE
            float thin=.59+variation;
          #else
            float thin=.71+variation;
          #endif
          gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,air*mix(1.,thin,haze));
        }`)
    dye?.(shader)
  }
  return mat
}

// Each terrain strip shares its boundary samples with the next. Distant strips
// have a lower longitudinal resolution without introducing T-junctions.
export function terrain(scene,world,trees,opening){
  if(opening?.cover)treeShadows.set(world,opening.cover)
  const focus=world.explore?new T.Vector2():null
  const mat=snowMaterial(scene,world,trees,focus)
  const close=mat.clone()
  close.defines={...mat.defines,NEAR_SLOPE:1}
  close.onBeforeCompile=mat.onBeforeCompile
  if(world.explore){
    const mid=mat.clone()
    mid.defines={...mat.defines,RANGE_BELT:1}
    mid.onBeforeCompile=mat.onBeforeCompile
    bindImprint(close,scene)
    bindImprint(mid,scene,false)
    bindImprint(mat,scene,false)
    return mountainTerrain(scene,world,mat,mid,close,focus)
  }
  const geometry=slopeGeometry(world)
  bindImprint(close,scene)
  bindImprint(mat,scene,false)
  const far=new Map(),near=new Map(),queue=[]
  // The same launch surface is needed after a restart or menu visit.
  const launch=[new Map(),new Map()]
  for(const strip of opening?.strips??[]){
    launch[+strip.dense].set(strip.index,restoreStrip(strip))
  }
  let last=-999
  function job(index,dense){
    return {index,dense,rows:geometry(index,dense,far.get(index)?.geometry)}
  }
  function advance(task){
    const chunk=task.rows.next()
    if(chunk.done){
      task.mesh=new T.Mesh(chunk.value,task.dense?close:mat)
      task.mesh.receiveShadow=true
    }
  }
  // Work on the next high-detail patch and the next horizon strip
  // between boundaries. A teleport can finish a job synchronously.
  function populate(map,start,end,dense){
    for(const [k,m] of map){
      if(k<start||k>end){
        scene.remove(m)
        if(!launch[+dense].has(k))m.geometry.dispose()
        map.delete(k)
      }
    }
    for(let k=start;k<=end;k++)if(!map.has(k)){
      const initial=launch[+dense].get(k)
      let mesh
      if(initial){
        mesh=new T.Mesh(initial,dense?close:mat)
        mesh.receiveShadow=true
      }else{
        const task=queue.find(q=>q.index===k&&q.dense===dense)??job(k,dense)
        while(!task.mesh)advance(task)
        mesh=task.mesh
      }
      map.set(k,mesh)
      scene.add(mesh)
    }
  }
  function update(s,camera){
    const i=Math.floor(s/span)
    if(i===last){
      const task=queue.find(q=>!q.mesh)
      if(task)advance(task)
    }else{
      last=i
      populate(far,i-behind,i+ahead,false)
      populate(near,i-1,i+1,true)
      queue.length=0
      queue.push(job(i+2,true),job(i+ahead+1,false))
    }
    const first=firstStrip(camera)
    for(const [k,m] of far)m.visible=k>i+1||(k<i-1&&k>=first)
  }
  function snowAt(x,s,p){
    const tile=near.get(Math.floor(s/span))
    return tile?snowHeight(tile.geometry,x,s,p):world.height(x,s)
  }
  return {update,snowAt}
}
