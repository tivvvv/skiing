import {glare} from './optics.js'
import * as T from 'three'
import {random} from './world.js'
import peaks from '../assets/range.png'
import sunset from '../assets/dusk.png'
import {courseDye} from './coursedye.js'
import {bindImprint} from './snowprint.js'
import {massif} from './massif.js'
import {skyFragment} from './sky.js'
import {flakes} from './weather.js'
import {snowRelief,sastrugi,iceGrains} from './snowrelief.js'
import {slopeGeometry,span,firstStrip,snowHeight} from './slopegeometry.js'
import {canopyCover,morning,evening,moon} from './canopy.js'
import {snowFragment,snowShadows} from './surface.js'
import {snowfallFog} from './mist.js'
import {valleyCover,sunrise} from './valleyshade.js'
import {debris} from './moraine.js'
import {beamGLSL,createBeam} from './headlamp.js'

const weather={value:0},clock={value:0},lightDir={value:new T.Vector3()}
const grainTravel={value:new T.Vector4(0,-1,0,0)}
let frost,drifts,crystals,noiseMap,panorama,twilight

function repeatingMap(data,size){
  const map=new T.DataTexture(data,size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping;map.magFilter=T.LinearFilter
  map.anisotropy=4
  map.minFilter=T.LinearMipmapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true
  return map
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
  const basin=world.freeride||world.index===2?valleyCover(world):null
  scene.userData.shadowAt=basin?.shadowAt
  scene.userData.weather=0
  scene.userData.beam=createBeam()
  const bloom=glare(scene)
  const snow=flakes(scene,lightDir)
  const back=massif(scene,world,weather,noise(),clock)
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
  let prev=-1,direct=1
  return function update(camera,p,m,t,res,width=Math.round(res*camera.aspect)){
    // Every vertex of the rear wall lies above the start. A downhill
    // view needs none of it, even if a tile sphere straddles the camera.
    if(back)back.visible=firstStrip(camera)===-Infinity
    const dusk=m===1,storm=m===2,night=m===3
    bloom(camera,width,res,dusk)
    clock.value=t
    // A short, fixed shutter for the smallest snow crystals. Derive it
    // from the recorded velocity, never from the last displayed frame.
    // Cap the streak in the image too, especially with a close lens.
    const frustum=2/camera.projectionMatrix.elements[5]
    grainTravel.value.set(Math.sin(p.yaw),-Math.cos(p.yaw),p.speed/1490,.004*frustum)
    sky.material.uniforms.turn.value=(world.sky)+(camera.aspect<.92?.055:0)
    if(prev!==m){
      prev=m
      weather.value=m
      sky.material.uniforms.pano.value=dusk?twilight:panorama
      sun.color.set(night?0xa0d9ff:dusk?0xffb67c:storm?0xdef0ff:0xfff0d6)
      hemi.color.set(night?0x7499e3:dusk?0xb5bfed:storm?0xc6ddf6:0xe3eeff)
      hemi.groundColor.set(night?0x3d82a5:dusk?0xb889a0:0x91a4cb)
      direct=night?1.27:storm?.84:dusk?2.56:world.freeride?2.65:2.3
      scene.userData.sunlight=direct
      scene.userData.weather=m
      hemi.intensity=night?.88:storm?2.1:dusk?1.64:1.8
      offset.fromArray(night?moon:dusk?evening:world.freeride?sunrise:morning)
      lightDir.value.copy(offset).normalize()
      scene.fog.color.set(night?0x436490:dusk?0xe5adc0:storm?0xc4d6e6:0xc5d8ed)
      // Match tree and prop visibility to the average column of snow.
      scene.fog.density=world.freeride?(storm?.00241:.00126):storm?.00354:dusk?.00265:.00288
    }
    const shade=basin?basin.shadowAt(p.x,p.s,m):0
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
function snowMaterial(scene,world,trees){
  if(!crystals){
    const {data,size}=iceGrains()
    crystals=repeatingMap(data,size)
  }
  if(!world.freeride&&!treeShadows.has(world))treeShadows.set(world,canopyCover(world,trees))
  const field=world.freeride?valleyCover(world):treeShadows.get(world)
  const cover=shadeMap(field)
  if(field.rocks)debris(scene,field.rocks,noise(),cover,weather,lightDir,clock)
  if(world.freeride&&!drifts){
    const {data,size}=sastrugi()
    drifts=repeatingMap(data,size)
  }
  const cliff=world.index===2?shadeMap(valleyCover(world)):null
  const mat=new T.MeshLambertMaterial()
  const lamps=scene.userData.lamplight
  if(lamps)mat.defines={...mat.defines,LAMPLIGHT:1}
  if(world.freeride)mat.defines={...mat.defines,VALLEY:1}
  if(cliff)mat.defines={...mat.defines,ICEFALL:1}
  const dye=courseDye(mat,world)
  mat.addEventListener('dispose',()=>{cover.dispose();cliff?.dispose()})
  mat.onBeforeCompile=shader=>{
    if(world.freeride)shader.uniforms.drifts={value:drifts}
    shader.uniforms.isBasin={value:world.freeride?1:0}
    shader.uniforms.lightDir=lightDir;shader.uniforms.skiTime=clock
    shader.uniforms.reliefMap={value:iceMap()}
    shader.uniforms.iceGrains={value:crystals}
    shader.uniforms.grainTravel=grainTravel
    Object.assign(shader.uniforms,scene.userData.beam)
    shader.uniforms.canopy={value:cover}
    shader.uniforms.size={value:new T.Vector2(cover.image.width,cover.image.height)}
    shader.uniforms.grain={value:noise()};shader.uniforms.weather=weather
    if(lamps)shader.uniforms.lamplight={value:lamps}
    if(cliff){
      shader.uniforms.cliffMap={value:cliff}
      shader.uniforms.cliffSize={value:new T.Vector2(cliff.image.width,cliff.image.height)}
    }
    shader.vertexShader=`
      varying vec3 skiP;varying vec3 skiN;varying vec2 trail;
      #ifdef ICEFALL
        attribute vec2 glacier;
        varying float iceDepth;
      #endif
      #ifdef VALLEY
        attribute vec2 depthOfSnow;
        varying float looseSnow;
      #endif
      #ifdef NEAR_SLOPE
        attribute vec4 distant;
      #endif
    `+shader.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
        skiN=normal;trail=uv;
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
        #ifdef VALLEY
          looseSnow=depthOfSnow.x;
          #ifdef NEAR_SLOPE
            looseSnow=mix(looseSnow,depthOfSnow.y,blend);
          #endif
          float horizon=smoothstep(805.,1050.,abs(cameraPosition.z-position.z));
          transformed.y-=horizon*407.;
        #else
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
    shader.fragmentShader='varying vec3 skiP;varying vec3 skiN;varying vec2 trail;uniform sampler2D grain;uniform sampler2D canopy;uniform vec2 size;uniform vec3 lightDir;uniform sampler2D reliefMap;uniform float weather,isBasin,skiTime;\n'+shader.fragmentShader
      .replace('#include <shadowmap_pars_fragment>',`#include <shadowmap_pars_fragment>
        #include <shadowmask_pars_fragment>
        uniform sampler2D iceGrains;
        uniform vec4 grainTravel;
        ${snowShadows}
        ${beamGLSL}
        ${snowfallFog}
        #ifdef VALLEY
          uniform sampler2D drifts;
          varying float looseSnow;
        #endif
        #ifdef LAMPLIGHT
          uniform sampler2D lamplight;
        #endif
        #ifdef ICEFALL
          uniform sampler2D cliffMap;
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
        #ifdef VALLEY
          #include <fog_fragment>
        #else
          // Keep a little relief on the high shoulders above the deck of
          // cloud. At full fog density they become flat, solid silhouettes.
          float depth=fogDensity*vFogDepth;
          float air=1.-exp(-depth*depth);
          float haze=smoothstep(125.,465.,dist);
          float variation=high.g*.19+low.a*.18+w.r*.09;
          float thin=.71+variation;
          gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,air*mix(1.,thin,haze));
        #endif
        }`)
    dye?.(shader)
  }
  return mat
}

// Each terrain strip shares its boundary samples with the next. Distant strips
// have a lower longitudinal resolution without introducing T-junctions.
export function terrain(scene,world,trees){
  const mat=snowMaterial(scene,world,trees),geometry=slopeGeometry(world)
  const close=mat.clone()
  close.defines={...mat.defines,NEAR_SLOPE:1}
  close.onBeforeCompile=mat.onBeforeCompile
  bindImprint(close,scene)
  bindImprint(mat,scene,false)
  const far=new Map(),near=new Map(),queue=[]
  const ahead=world.freeride?18:15,behind=world.freeride?18:7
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
        m.geometry.dispose()
        map.delete(k)
      }
    }
    for(let k=start;k<=end;k++)if(!map.has(k)){
      const task=queue.find(q=>q.index===k&&q.dense===dense)??job(k,dense)
      while(!task.mesh)advance(task)
      map.set(k,task.mesh)
      scene.add(task.mesh)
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
