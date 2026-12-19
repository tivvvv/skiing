import {PerspectiveCamera,Vector3} from 'three'
import {clamp,smooth} from './world.js'

// Keep the replay camera untouched. A cut from the helmet starts behind
// the rider so the lens never backs through the visor or pack.
export function panorama(world,p,view,firstPerson=false){
  const camera=new PerspectiveCamera(view.fov,16/9,.18,35000)
  const start=camera.position.copy(view.position).clone()
  const look=new Vector3()
  if(firstPerson){
    start.set(p.x,p.y+2.8,6-p.s)
    camera.position.copy(start)
    camera.lookAt(p.x,p.y+1,-p.s-2)
  }else camera.quaternion.copy(view.quaternion)
  const facing=camera.quaternion.clone()
  const side=smooth((Math.abs(p.x)-48)/160),far=smooth((Math.abs(p.x)-255)/295)
  const plaza=Math.sign(p.x)*Math.min(Math.abs(p.x)*.52,182)
  const focus=4*(1-side)+plaza
  const finish=new Vector3(p.x,p.y+25+far*47,-p.s+66+side*6)
  const rider={...p,speed:0,pole:0,poleContacts:null,tuck:0,sprint:0,turn:0,load:1,back:0,
    steer:0,impact:0,hit:0,collision:null}
  function sample(age){
    const u=smooth(age/5.6)
    const v=smooth(age/3.5)
    const drift=Math.sin(clamp((age-5.6)/32,0,1)*Math.PI*.5)
    camera.position.lerpVectors(start,finish,u)
    camera.position.x+=drift*(side?Math.sign(-p.x)*9:10)
    // Rise ahead of the backwards motion, with extra clearance for
    // arrivals through open glades on the sides of the basin.
    camera.position.y+=Math.sin(Math.PI*u)*(7+side*3)
    const eye=camera.position
    eye.y=Math.max(eye.y,world.height(eye.x,-eye.z)+1.4)
    look.set(p.x+(focus-p.x)*u,p.y+1+(7-4*side)*u,-p.s-1-49*u)
    camera.lookAt(look)
    camera.quaternion.slerp(facing,1-v)
    camera.fov=view.fov+(53+3*side-view.fov)*v
    camera.updateProjectionMatrix()
    const rest=1-smooth(age/.82)
    rider.brake=p.brake*rest
    rider.carve=p.carve*rest
    rider.time=p.time+age
    return rider
  }
  return {camera,sample}
}
