import {Vector3} from 'three'
import {herdPose} from './wildlife.js'

const {abs,hypot,min,max,sqrt,sin,cos}=Math

// Local offsets in metres (east, downhill, above the snow), then the
// characteristic span and height. A subject is a recognisable part of the
// landmark. The route pin often sits in empty space between its buildings.
const subjects={
  gate:[[2.7,0,29,57,32]],
  saddle:[[-2.7,0,37,58,41]],
  summit:[[-33,3,12,24,21]],
  east:[[33,3,12,24,21]],
  needles:[[40,-8,20,18,40],[-40,-8,16,18,32]],
  blue:[[-33,-8,20,18,41],[36,-8,19,18,38]],
  belfry:[[22,7,8.3,15,17]],
  bell:[[-22,7,8.3,15,17]],
  towers:[[-34,17,52,48,48],[54,-6,49,48,48],[-92,-16,63,48,48]],
  mill:[[34,17,52,48,48],[-54,-6,49,48,48],[92,-16,63,48,48]],
  upperfalls:[[29,8,22,41,38]],
  echo:[[-40,8,22,41,38]],
  rail:[[0,0,24.55,78,29],[-64,0,24.55,68,28],[60,0,24.55,63,28]],
  water:[[-24,-33,5.7,7,12],[44,-21,4.3,6,9],[34,36,5.8,7,12],[-68,-4,4.3,6,9],
    [-29,16,1.9,9,4],[-38,25,1.6,8,4],[108,-4,1,9,3]]
}
const chalets=[[-25,-2,5,14,10],[24,8,5,12,10],[31,-17,5,12,10],[-37,19,5,14,10],[33,29,5,15,11]]
subjects.rest=chalets
subjects.pine=[...chalets,[-27,-23,4.7,12,9],[-49,-8,5,13,10]]

// Check only candidates inside the lens. Sample the snow along the ray,
// including close to either end where a skier or animal can be under a lip.
function clear(world,eye,{x,y,s}){
  const dx=x-eye.x,dy=y-eye.y,ds=s+eye.z
  const count=max(4,Math.ceil(hypot(dx,ds)/1.2))
  for(let i=1;i<count;i++){
    const u=i/count
    if(world.height(eye.x+dx*u,-eye.z+ds*u)>eye.y+dy*u)return false
  }
  return true
}

// A long lake seen edge-on is a very thin subject. Count rays landing on
// visible ice instead of scoring the enclosing rectangle of the shoreline.
function ice(camera,world,eye){
  const {lake}=world
  const ray=new Vector3()
  let closest=Infinity,point,count=0
  for(const v of [0,-.36,.36,-.72,.72])for(const u of [0,-.37,.37,-.74,.74]){
    ray.set(u,v,0).unproject(camera).sub(eye)
    const slope=ray.y-.015*ray.z
    if(slope>=0)continue
    const t=(lake.y+.015*(eye.z+lake.s)-eye.y)/slope
    if(!(t>0))continue
    const x=eye.x+t*ray.x,s=-eye.z-t*ray.z
    if(world.lakeRadius(x,s)>.96)continue
    const y=eye.y+t*ray.y
    if(abs(ray.set(x,y,-s).project(camera).z)>1)continue
    const hit={x,y,s}
    if(!clear(world,eye,hit))continue
    count++
    if(u*u+v*v<closest){
      closest=u*u+v*v
      point=hit
    }
  }
  if(count<4||closest>.49)return null
  return {point,score:count>=12&&closest<.15?3:count>=7?2:1}
}

function behindRider(eye,point,pose){
  const x=point.x-eye.x,s=point.s+eye.z
  const u=((pose.x-eye.x)*x+(pose.s+eye.z)*s)/(x*x+s*s)
  if(!(u>0&&u<1))return false
  const y=eye.y+u*(point.y-eye.y)-pose.y+(pose.sink||0)
  return y>.1&&y<1.58&&hypot(eye.x+x*u-pose.x,-eye.z+s*u-pose.s)<.28
}

function family(world,site,pose,consider){
  const fox=site.kind==='fox',goat=site.kind==='ibex'
  for(let i=0;i<(fox?2:3);i++){
    const q=herdPose(world,site,i,pose)
    const size=(fox?.36:goat?.824:i?.84:1)*(1+.032*sin(i*1.94))*
      (fox?1.23:1.056)*(i===2?.79:1)
    // Transform the breastbone with the same bank and pitch as the model.
    const lift=size*(fox?.76:goat?.86:1)
    const across=-lift*sin(q.roll),ahead=-lift*cos(q.roll)*sin(q.pitch)
    const x=q.x+ahead*sin(q.yaw)+across*cos(q.yaw)
    const s=q.s+ahead*cos(q.yaw)-across*sin(q.yaw)
    const y=q.y-(fox?.018:.037)+lift*cos(q.pitch)*cos(q.roll)
    consider(site,{x,y,s},size*2,size*(fox?1.42:goat?1.98:i?1.91:2.35),true)
  }
}

// Work directly in the active lens, including the shifted principal point
// in portrait and aerial views. No previous frame or render target needed.
export function composition(camera,world,pose,fieldSite){
  if(!world?.explore||!pose||!camera?.isPerspectiveCamera)return null
  camera.updateWorldMatrix(true,false)
  const eye=new Vector3().setFromMatrixPosition(camera.matrixWorld)
  const q=new Vector3(),projection=camera.projectionMatrix.elements
  let best=null,rank=0
  function consider(site,point,span,height,animal=false){
    q.set(point.x,point.y,-point.s).applyMatrix4(camera.matrixWorldInverse)
    const depth=-q.z
    if(!(depth>camera.near&&depth<camera.far))return
    q.applyMatrix4(camera.projectionMatrix)
    const x=abs(q.x),y=abs(q.y),edge=max(x,y)
    if(!(edge<.93))return
    // Project the characteristic area. Cropping an edge is acceptable,
    // but a small fragment or a speck on the skyline should not qualify.
    // From along the tracks, only a sliver of a broad facade is visible.
    const across=site.kind==='viaduct'?7.6:site.kind==='arch'?19:site.kind==='wind'?6:0
    if(across){
      const axis=camera.matrixWorld.elements
      span=hypot(span*axis[0],across*axis[2])
    }
    const w=span*projection[0]/(2*depth),h=height*projection[5]/(2*depth)
    const area=sqrt(w*h)
    if(area<(animal?.021:.086)||area>1.75)return
    const coverage=min(1,(1-x+w)/(2*w),1/w)*min(1,(1-y+h)/(2*h),1/h)
    if(coverage<.32||animal&&behindRider(eye,point,pose))return
    const score=edge<.58&&area>=(animal?.049:.21)&&coverage>.72?3:
      edge<.79&&area>=(animal?.032:.132)&&coverage>.5?2:1
    const quality=score+.31*(1-edge)+.24*coverage+.18*min(1,area/.4)+(animal?.24:0)
    if(quality<=rank||!clear(world,eye,point))return
    rank=quality
    best={site,score,point}
  }
  // The wildlife view also covers the recorded grazing frames immediately
  // before the alert. Ordinary photos need an active encounter.
  const encounter=fieldSite??(pose.encounter&&pose.time>=pose.encounter.at?pose.encounter:null)
  if(encounter){
    const site=world.habitats.find(o=>o.id===encounter.id)
    if(site&&hypot(pose.x-site.x,pose.s-site.s)<185)family(world,site,pose,consider)
  }
  for(const site of world.places){
    if(abs(eye.z+site.s)>440||abs(eye.x-site.x)>440)continue
    if(site.kind==='lake'&&world.lake&&abs(eye.z+site.s)<225){
      const patch=ice(camera,world,eye)
      if(patch&&patch.score>rank){
        best={site,...patch}
        rank=patch.score
      }
    }
    // The clock of the train is the film timestamp, independent of the
    // descent timer. A close portrait only counts outside the tunnels.
    if(site.kind==='viaduct'&&Number.isFinite(pose.at)){
      const car=((pose.at*16+58)%366+366)%366-183
      if(car> -116&&car<124){
        const point={x:site.x+car,y:world.height(site.x,site.s)+27.3,s:site.s}
        consider(site,point,34,5)
      }
    }
    for(const [dx,ds,dy,w,h] of subjects[site.id]??[]){
      const x=site.x+dx,s=site.s+ds
      const base=site.kind==='viaduct'?world.height(site.x,site.s):world.height(x,s)
      // The moving rotor is mounted on the uphill end of the nacelle.
      consider(site,{x,y:base+dy,s:site.kind==='wind'?s-3.74:s},w,h)
    }
  }
  return best
}
