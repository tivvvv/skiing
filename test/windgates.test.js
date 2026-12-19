import assert from 'node:assert/strict'
import test from 'node:test'
import {Scene,Vector3} from 'three'
import {mountain} from '../src/range.js'
import {activities} from '../src/activity.js'
import {windgates} from '../src/windgates.js'

const world=mountain(),courses=activities(world)
const uniforms=group=>group.children[0].material.uniforms
const byKind=k=>courses.find(course=>course.kind===k)
const close=(a,b,epsilon=1e-6)=>assert.ok(Math.abs(a-b)<epsilon,a+' vs '+b)

test('idle exploration adds nothing and changing routes reuses the group and gate buffers',()=>{
  const scene=new Scene(),{update}=windgates(scene,world)
  const sprint=byKind('sprint'),p={...sprint,time:1}
  update(p,1,3,null,[])
  assert.equal(scene.children.length,0)
  update(p,1,3,sprint,[])
  const root=scene.children[0]
  const [a,b]=root.children,geometry=a.children.map(mesh=>mesh.geometry)
  assert.ok(a.visible&&b.visible)
  assert.ok(!root.children.at(-1).visible)
  for(let i=0;i<2;i++)assert.equal(b.children[i].geometry,geometry[i])
  update(p,2,0,null)
  assert.equal(scene.children.length,0)
  const trick=byKind('trick')
  update({...trick,time:2},2,0,trick)
  assert.equal(scene.children[0],root)
  assert.notEqual(a.children[0].geometry,geometry[0])
  assert.ok(root.children.slice(trick.points.length).every(part=>!part.visible))
  update(p,3,1,sprint,[])
  for(let i=0;i<2;i++)assert.equal(a.children[i].geometry,geometry[i])
})

test('all openings face the line, with both sides individually seated on banked snow',()=>{
  const scene=new Scene(),{update}=windgates(scene,world)
  for(const course of courses)for(const [i,point] of course.points.entries()){
    update({...point,time:1},1,0,course)
    const group=scene.children[0].children[i]
    const {x,s,r,angle}=point,u=uniforms(group)
    const facing=new Vector3(0,0,-1).applyQuaternion(group.quaternion)
    close(facing.x,Math.sin(angle))
    close(facing.z,-Math.cos(angle))
    close(group.position.x,x)
    close(group.position.z,-s)
    close(group.position.y-world.height(x,s),{slalom:1.5,trick:2.4,sprint:0}[course.kind])
    close(u.radius.value,r)
    for(const axis of ['x','y']){
      const d=u.anchor.value[axis],y=u.foot.value[axis]
      const snow=world.height(x+d*Math.cos(angle),s-d*Math.sin(angle))
      close(group.position.y+y,snow)
      if(course.kind==='sprint')close(Math.abs(d),r*1.011)
      else close(Math.hypot(d,y),r,.012)
    }
  }
})

test('gusts and target selection survive out of order photo seeks and later landing failure',()=>{
  const scene=new Scene(),{update}=windgates(scene,world)
  const course=byKind('trick')
  const events=[{at:5,hit:true},{at:11,hit:false}]
  const draw=time=>{
    update({...course.points[0],time},time+25,2,course,events)
    return scene.children[0].children.slice(0,3).map(part=>{
      const {clock,age,pulse,leading,breeze}=uniforms(part)
      return [part.visible,clock.value,age.value,pulse.value,leading.value,...breeze.value.toArray()]
    })
  }
  const approach=draw(4.9),crossed=draw(5.23)
  assert.deepEqual(approach[0].slice(3,5),[0,1])
  assert.deepEqual(approach[1].slice(3,5),[0,0])
  assert.deepEqual(crossed[0].slice(3,5),[1,1])
  assert.equal(crossed[1][4],1)
  assert.equal(draw(5.8)[0][0],false)
  assert.equal(draw(11.05)[1][3],0)
  assert.equal(draw(11.2)[1][0],false)
  assert.equal(draw(11.2)[2][4],1)
  events[0]={at:5,landed:5.7,hit:false,score:0}
  assert.deepEqual(draw(5.23),crossed)
  assert.deepEqual(draw(4.9),approach)
})
