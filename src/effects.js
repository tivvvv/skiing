import * as THREE from 'three'
import {tracks} from './snowprint.js'
import {spindrift} from './spindrift.js'
import {spray,crystals,skiSound} from './powder.js'
import {crosswind} from './wind.js'
import {branchFall} from './branchfall.js'

const clamp = x => Math.min(1, Math.max(0, x))

export function createEffects(scene,world,forest,audio=skiSound()) {
  const group=new THREE.Group()
  scene.add(group)
  const lines=tracks(scene), plume=spray(group,world), dust=crystals(group)
  const wind=spindrift(group,world)
  const boughs=branchFall(group,world,forest,plume.uniforms,audio.rustle)
  const offset=new THREE.Vector3(),drift=new THREE.Vector3()
  const guards=[null,null]
  let lastImpact=0,flow=0
  return {
    sound:audio.sound,boughs,
    flag(event,listener){
      boughs.flag(event)
      audio.flag(event,listener)
      // Once the elbow is tucked, a second stake can scatter snow
      // without restarting the same protective movement.
      const i=event.rival?1:0
      if(!guards[i]||event.time-guards[i].time>=.32)guards[i]=event
    },
    flagTouch(t,rival=false){
      const hit=guards[rival?1:0]
      return hit&&t>=hit.time&&t-hit.time<.5?hit:null
    },
    get flow(){return flow},
    reset(){lines.reset();plume.reset();boughs.reset();guards.fill(null);lastImpact=0},
    seek(p,frames,opponent){
      lines.seek(p,p.at,frames)
      if(p.weather===2)crosswind(p.at,offset,drift)
      else drift.set(1.12,0,.23)
      plume.seek(p,p.at,drift)
      plume.follow(opponent,p)
      dust(p,p.at,p.flow)
      wind(p,p.flow)
    },
    resume(p,t){
      lines.resume()
      plume.resume()
      dust(p,t,flow)
      wind(p,flow)
    },
    dispose(){
      lines.dispose()
      audio.dispose()
      for (const mesh of group.children) {
        mesh.material.uniforms.cloud?.value.dispose()
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      group.removeFromParent()
    },
    update(p,dt,t,opponent,wash){
      const impact=clamp(p.impact||0)
      const hit=Math.max(0,impact-lastImpact)
      lastImpact=impact
      // The moving panorama must not evict the last run's track history.
      if(!world.explore||!p.done)lines.stamp(p,t)
      // During snowfall the airborne plume, surface sheets and wind
      // audio follow the same gusts as the flakes crossing the camera.
      let gust=1+.22*Math.sin(t*.71)+.11*Math.sin(t*1.17)
      if(p.weather===2){
        crosswind(t,offset,drift)
        gust=.57+.22*drift.x
      }else drift.set(1.12,0,.23)
      plume.update(p,Math.min(dt,.065),t,hit,drift)
      plume.follow(opponent,p)
      flow+=gust*dt
      dust(p,t,flow)
      wind(p,flow)
      audio.update(p,hit,gust,opponent,wash)
      if(!world.explore)audio.crowd(p,opponent,world)
    }
  }
}
