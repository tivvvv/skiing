import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshLambertMaterial,Scene,Vector3} from 'three'
import {course,takeoff,launchLead,createRun} from '../src/world.js'
import {courseDye} from '../src/coursedye.js'
import {turnLine} from '../src/turnline.js'
import {signSite} from '../src/turnsign.js'
import {routeMap} from '../src/minimap.js'
import {gateWidth,piste} from '../src/piste.js'
import {snowFragment} from '../src/surface.js'
import {createRival} from '../src/rival.js'
import {BACKFLIP} from '../src/stunts.js'

function compile(world,near=true){
  const material=new MeshLambertMaterial()
  if(near)material.defines={NEAR_SLOPE:1}
  const bind=courseDye(material,world)
  const shader={uniforms:{},fragmentShader:snowFragment}
  bind(shader)
  assert.equal(material.defines.GATE_COUNT,world.gates.length)
  assert.equal(material.defines.NEAR_SLOPE,near?1:undefined)
  assert.ok(shader.fragmentShader.indexOf('vec4 gate=')>0)
  assert.ok(shader.fragmentShader.indexOf('// IMPRINT_COLOR')>shader.fragmentShader.indexOf('vec4 gate='))
  const second={uniforms:{},fragmentShader:snowFragment}
  bind(second)
  assert.equal(shader.uniforms.gateData.value,second.uniforms.gateData.value)
  assert.equal(shader.uniforms.finishLayout.value,second.uniforms.finishLayout.value)
  const finish=shader.uniforms.finishLayout.value
  const line=shader.fragmentShader.indexOf('finishLayout.y+q.y')
  assert.ok(line>shader.fragmentShader.indexOf('vec4 gate=')&&line<shader.fragmentShader.indexOf('// IMPRINT_COLOR'))
  const {gateLayout,gateData,takeoffGrid,takeoffOffset,turnOffset}=shader.uniforms
  assert.equal(material.defines.TURN_MARKS,turnOffset?1:undefined)
  assert.equal(turnOffset?.value,second.uniforms.turnOffset?.value)
  assert.equal(2*material.defines.TAKEOFF_COUNT,takeoffOffset?.value.length??0)
  assert.equal(takeoffOffset?.value,second.uniforms.takeoffOffset?.value)
  const offsets=takeoffOffset?.value.filter((_,i)=>!(i%2))
  const leads=takeoffOffset?.value.filter((_,i)=>i%2)
  return {layout:gateLayout.value,data:gateData.value,grid:takeoffGrid?.value,offsets,leads,turns:turnOffset?.value,finish}
}

test('only the steeper course allocates a snow paint table for blind turn lines',()=>{
  assert.equal(compile(course(0)).turns,undefined)
  const world=course(1),{turns}=compile(world)
  assert.equal(turns.length,4*world.gates.length)
  for(const [i,g] of world.gates.entries()){
    const line=turnLine(world,g)
    assert.equal(turns[i*4],line?Math.fround(line.x-g.x):0)
    assert.equal(turns[i*4+1],line?Math.fround(line.slope):0)
    assert.equal(turns[i*4+2],Math.fround(line?.curve??0))
    assert.equal(turns[i*4+3],line?.lead?line.side*line.lead:0)
  }
})

test('the finish dye spans both posts and leaves the last flag and takeoff clear',()=>{
  for(const index of [0,1]){
    const world=course(index)
    const {finish:[x,s,half,reach],offsets}=compile(world)
    assert.equal(s,world.length)
    for(const sign of [-1,1])assert.ok(Math.abs(x+sign*half-(world.center(s)+sign*15))<.00001)
    assert.ok(reach>40&&reach<45)
    assert.ok(s-reach>world.gates.at(-1).s+8)
    assert.ok(s-reach>takeoff.first+(offsets.length-1)*takeoff.spacing+1)
    for(let d=0;d<=reach;d++)assert.ok(world.width(s-d)>20)
  }
})

test('both snow levels mark the raised lips and keep chevrons away from the gate stripes',()=>{
  for(const [index,count] of [[0,8],[1,10]]){
    const world=course(index),near=compile(world)
    assert.deepEqual(compile(world,false),near)
    const {offsets,leads,grid:[first,spacing,post,slope]}=near
    assert.equal(post,Math.fround(takeoff.post))
    assert.equal(offsets.length,count)
    for(const [k,u] of offsets.entries()){
      const s=first+k*spacing,tip=leads[k]
      assert.equal(tip,Math.fround(launchLead(world,s)))
      assert.ok(tip>=Math.fround(takeoff.lead)&&tip<=13)
      assert.ok(s>115&&s<world.length-80)
      // Compare the painted centre with both shoulders of the actual
      // terrain. Averaging the shoulders cancels most of the crossfall.
      const rise=station=>{
        const x=world.center(station)+u
        const y=dx=>world.height(x+dx,station)
        return y(0)-.5*(y(-8)+y(8))
      }
      assert.ok(rise(s)>1.4&&rise(s-takeoff.lead)>.6)
      for(const across of [0,1,2.2]){
        const at=s-tip-slope*across
        assert.ok(Math.abs(u)+across<world.width(at))
        assert.ok(world.gates.every(g=>Math.abs(g.s-at)>2.4))
      }
    }
  }
})

// Read the baked chevrons and the live player translation in the same
// atlas coordinates. The test stays independent of the map's pixel scale.
function inspectMap(world){
  const previous=globalThis.document,marks=[]
  const blank=()=>{}
  const context=methods=>new Proxy(methods,{get:(o,k)=>o[k]??blank})
  let path,location
  const arrows=[]
  const paper=context({
    beginPath(){path=[]},
    moveTo(x,y){path.push([x,y])},
    lineTo(x,y){path.push([x,y])},
    stroke(){if(path.length===3&&marks.at(-1)!==path)marks.push(path)}
  })
  const ctx=context({
    createLinearGradient:()=>({addColorStop:blank}),
    beginPath(){path=[]},
    moveTo(x,y){path.push([x,y])},
    lineTo(x,y){path.push([x,y])},
    fill(){if(this.fillStyle==='#d2ff21')arrows.push(path)},
    translate(x,y){location=[x,y]}
  })
  globalThis.document={createElement:()=>({getContext:()=>paper})}
  try{
    const draw=routeMap(world,ctx)
    return {marks,locate(x,s){
      draw({x,s,yaw:0,passed:0})
      return location
    },cue(s,passed,y){
      arrows.length=0
      draw({x:world.center(s),s,yaw:0,passed})
      return arrows.find(path=>Math.abs(path[2][1]-y)<.001)
    }}
  }finally{
    if(previous===undefined)delete globalThis.document
    else globalThis.document=previous
  }
}

test('map tips coincide with the snow chevrons on the approach to every curved lip',()=>{
  for(const index of [0,1]){
    const world=course(index),{marks,locate}=inspectMap(world)
    const {offsets,leads,grid:[first,spacing]}=compile(world)
    assert.equal(marks.length,offsets.length)
    for(const [k,[left,tip,right]] of marks.entries()){
      const s=first+spacing*k-leads[k]
      const [x,y]=locate(world.center(s)+offsets[k],s)
      assert.ok(Math.hypot(tip[0]-x,tip[1]-y)<.00001)
      assert.ok(left[0]<x&&right[0]>x&&Math.min(left[1],right[1])>y)
    }
  }
})

test('the map marks the early turn at the snow arrows and the exit turns at the gate',()=>{
  const world=course(1),{locate,cue}=inspectMap(world)
  for(const [i,g] of world.gates.entries()){
    const line=turnLine(world,g)
    if(!line)continue
    const at=g.s-(line.lead??0)
    const [x,y]=locate(line.lead?world.center(at):g.x-line.side*g.r,at)
    const path=cue(at-18,i,y)
    const [tipX,tipY]=path[2]
    close(tipY,y)
    assert.ok(line.side*(x-tipX)>(line.entryOnly?10:13.5))
    assert.ok(path.every(([px])=>line.side*(tipX-px)>=0))
    assert.equal(cue(at+1,line.lead?i:i+1,y),undefined)
  }
})

test('a finish run-out cannot acquire an extra takeoff mark',()=>{
  const world=course(0)
  const cut=length=>compile({...world,length,gates:world.gates.filter(g=>g.s<length-60)})
  assert.equal(cut(245).offsets,undefined)
  assert.equal(cut(525).offsets.length,1)
  // A tip alone can fit before the run-out even when its crest cannot.
  assert.equal(inspectMap({...world,length:takeoff.first+80}).marks.length,0)
})

test('dye follows the scoring interval and both sets of hinges on banked turns',()=>{
  for(const index of [0,1]){
    const world=course(index)
    const {data,layout:[start,spacing,half]}=compile(world)
    const close=(a,b)=>assert.ok(Math.abs(a-b)<.00001)
    for(const [i,{s,x,r}] of world.gates.entries()){
      const [worldX,offset,radius,extent]=data.subarray(4*i,4*i+4)
      const station=start+i*spacing
      close(station,s)
      // The shader switches gates 8 m after crossing. Both ends of the
      // approaching curved strokes must fit within this gate's interval.
      assert.ok(extent>0&&extent<spacing-8)
      for(const side of [-1,1]){
        close(world.center(station)+offset+side*radius,x+side*r)
        close(worldX+side*(radius+2*half),x+side*(r+gateWidth))
        assert.ok(Math.abs(worldX+side*(radius+2*half)-world.center(s))<world.width(s)-.45)
      }
    }
  }
})

test('the blue spray extends above blind rolls and stays short on open snow',()=>{
  const world=course(1)
  const {data}=compile(world)
  const extent=s=>data[4*world.gates.findIndex(g=>g.s===s)+3]
  for(const s of [1290,1400,2170])assert.ok(extent(s)>50)
  for(const s of [300,410,740,1510])assert.ok(extent(s)<36)
  const flat=compile({...world,height:()=>0}).data
  for(let i=3;i<flat.length;i+=4)assert.ok(flat[i]<36)
})

test('an empty gate list adds no geometry, light or dye shader',()=>{
  const world={...course(0),gates:[]},scene=new Scene(),material=new MeshLambertMaterial()
  piste(scene,world)({s:100},2)
  assert.equal(scene.children.length,0)
  assert.equal(courseDye(material,world),undefined)
  assert.equal(material.defines?.GATE_COUNT,undefined)
})

// Only the printed fabric needs a browser canvas. Exercise the real mesh,
// hinge matrices and marker lights with a blank print in the Node tests.
function fixture(world={length:200,gates:[{s:80,x:0,r:6}],width:()=>20,center:()=>0,height:()=>0},onContact){
  const scene=new Scene(),previous=globalThis.document
  const blank=()=>{}
  const getContext=()=>new Proxy({canvas:{}},{get:(target,key)=>target[key]??blank})
  globalThis.document={createElement:()=>({getContext})}
  let update
  try{update=piste(scene,world,onContact)}
  finally{
    if(previous===undefined)delete globalThis.document
    else globalThis.document=previous
  }
  scene.userData.weather=3
  const positions=scene.children.find(m=>m.isPoints).geometry.attributes.position
  function hinge(index=0,side=1){
    const g=world.gates[index]
    const x=g.x+side*(g.r+gateWidth/2)
    const group=scene.children.find(m=>m.isGroup&&m.matrix.elements[14]===-g.s&&m.matrix.elements[12]===x)
    const matrix=group.matrix.elements
    return ()=>Math.atan2(-matrix[6],matrix[5])
  }
  return {scene,update,hinge,positions}
}

const skier=(s,x,air=0,recoveries=0)=>Object.freeze({s,x,air,recoveries,y:air,sink:0,yaw:0})
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,actual+' vs '+expected)

test('only a real pole crossing emits a brush, at the swept time and correct foot',()=>{
  const events=[]
  const {update,hinge}=fixture(undefined,(event,p)=>events.push({event,p}))
  const pass=(s,x,air=0,recovery=0)=>Object.freeze({...skier(s,x,air,recovery),speed:30})
  const angle=hinge()
  update(pass(79.4,5.88),1)
  assert.ok(angle()>0)
  assert.equal(events.length,0)
  const crossing=pass(80.9,6.03)
  update(crossing,1.05)
  const {event,p}=events[0]
  assert.equal(p,crossing)
  assert.equal(event.kind,'gate')
  assert.equal(event.x,6)
  assert.equal(event.side,1)
  assert.equal(event.rival,false)
  close(event.time,1.02)
  assert.ok(event.strength>.9&&event.cloth>0)
  update(crossing,1.05)
  for(const s of [89,79,80,81])update(pass(s,6),1+(s-79.4)/30,290,true)
  update(pass(82.4,6),1.1)
  assert.equal(events.length,1)
  // Turn clear after an early bend, jump over it, recover, or teleport.
  for(const [a,b] of [
    [pass(79,5.42),pass(81,5.29)],
    [pass(79,6,2.9),pass(81,6,3)],
    [pass(79,6),pass(81,6,0,1)],
    [pass(65,6),pass(81,6)]
  ]){
    update(a,2)
    update(b,2.07)
    assert.equal(events.length,1)
  }
  update(pass(79,6.92),3)
  update(pass(81,6.92),3.066)
  assert.ok(events[1].event.cloth>.95)
  assert.equal(events[1].event.side,-1)
})

test('an already flattened panel cannot strike the following racer a second time',()=>{
  const events=[]
  const {update}=fixture(undefined,event=>events.push(event))
  const ride=s=>({...skier(s,-5.95),speed:30})
  update(ride(78),0,32,false,ride(79))
  update(ride(79.5),.05,32,false,ride(80.5))
  update(ride(81),.1,32,false,ride(82))
  assert.equal(events.length,1)
  assert.equal(events[0].rival,true)
  assert.equal(events[0].side,-1)
  update(ride(79),1,32,false,ride(79))
  update(ride(81),1.067,32,false,ride(81))
  assert.equal(events.length,2)
  assert.equal(events[1].rival,false)
  // Once it springs upright, each passing racer gets a separate hit.
  update(ride(79),2,32,false,ride(40))
  update(ride(81),2.067,32,false,ride(42))
  update(ride(118),3.3,32,false,ride(79))
  update(ride(120),3.367,32,false,ride(81))
  assert.deepEqual(events.slice(2).map(e=>e.rival),[false,true])
})

test('a low marker can be cleared at a height that still brushes a tall pennant',()=>{
  const events=[]
  const {update}=fixture(undefined,event=>events.push(event))
  function cross(s,x,air,t){
    for(const d of [-1,1])update({...skier(s+d,x,air),speed:28},t+d/28)
  }
  cross(21,9.6,2.25,1)
  cross(36,19.55,2.25,2)
  assert.deepEqual(events.map(e=>e.kind),['flag'])
  assert.equal(events[0].x,10.1)
  cross(58,19.55,0,3)
  assert.equal(events[1].kind,'marker')
  assert.equal(events[1].cloth,0)
})

test('turn signs yield to a passing skier, rewind with the run and reset on restart',()=>{
  const world=course(1),{scene,update}=fixture(world)
  for(const gate of world.gates){
    const line=turnLine(world,gate)
    if(!line)continue
    const {x,s}=signSite(world,gate,line)
    const group=scene.children.find(m=>m.isGroup&&m.matrix.elements[14]===-s&&m.matrix.elements[12]===x)
    const matrix=group.matrix.elements
    function pass(d,t,replay=false){
      update({...skier(s+d,x),y:world.height(x,s+d)},t,290,replay)
      return Math.atan2(-matrix[6],matrix[5])
    }
    close(pass(-2,0),0)
    const bent=pass(.2,.06)
    assert.ok(bent>1)
    close(pass(42,1.5),0)
    close(pass(.2,.06,true),bent)
    close(pass(-10,0),0)
    close(pass(.2,.06,true),0)
  }
})

test('a rival and player strike the same hinge at different times and rewind independently',()=>{
  const {update,hinge,positions}=fixture(),angle=hinge(),other=hinge(0,-1)
  const frames=[]
  function draw(t,p,r){
    update(p,t,32,false,r)
    const a=angle()
    frames.push({p,t,r,a})
    close(other(),0)
    close(positions.getY(positions.count-1),2.71*Math.cos(a))
    return a
  }
  assert.ok(draw(0,skier(24,0),skier(79.3,6))>0)
  close(draw(.04,skier(25,0),skier(80.4,6)),1.47)
  close(draw(.1,skier(27,0),skier(82.3,6)),1.47)
  assert.ok(draw(.38,skier(35,0),skier(91,6))<0)
  close(draw(1.3,skier(61,0),skier(118,6)),0)
  draw(1.9,skier(79,5.63),skier(136,0))
  close(draw(1.96,skier(80.5,5.63),skier(138,0)),1.47/2)
  assert.ok(draw(2.27,skier(89,5.63),skier(147,0))<0)
  close(draw(3.1,skier(109,5.63),skier(171,0)),0)
  for(const i of [2,7,0,5,1,6,3,4,7,8,1]){
    const {t,p,r,a}=frames[i]
    update(p,t,290,true,r)
    close(angle(),a)
    close(positions.getY(positions.count-1),2.71*Math.cos(a))
  }
  close(draw(3.1,skier(109,5.63),skier(171,0)),0)
})

test('the player has priority on simultaneous contact, while a clean pass leaves the rival bend intact',()=>{
  const {update,hinge}=fixture(),angle=hinge()
  const pass=(s,x,air=0,recoveries=0)=>update(skier(s,x,air,recoveries),s/30,32,false,skier(s,6))
  pass(79,5.63)
  pass(80,5.63)
  close(angle(),1.47/2)
  pass(80,0,0,1)
  close(angle(),1.47)
  pass(0,0)
  close(angle(),0)
  pass(79,6,3)
  pass(80,6,3)
  close(angle(),1.47)
  update({...skier(0,0),idle:true},4)
  close(angle(),0)
  update(skier(85,0),4.1,290,true,skier(86,6))
  close(angle(),0)
})

test('each sweep keeps its own previous position through seeks, a high jump and a restart',()=>{
  const {update,hinge}=fixture(),right=hinge(),left=hinge(0,-1)
  update(skier(79.4,-6),1,32,false,skier(79.4,5.1))
  update(skier(52,2),.01,290,true,skier(51,8))
  update(skier(80.6,-6),1.05,32,false,skier(80.6,6.16))
  close(left(),1.47)
  close(right(),1.47/2)
  update(skier(0,0),1.06,32,false,skier(0,3.6))
  update(skier(79,0),1.07,32,false,skier(79,6,3))
  update(skier(81,0),1.11,32,false,skier(81,6,3))
  close(right(),0)
  close(left(),0)
})

test('the rendered rival pose drives the same gate in a race, a seek and a paused redraw',()=>{
  const world=course(1),{scene,update,hinge}=fixture(world)
  const rival=createRival(scene,world),angle=hinge(2)
  assert.equal(rival.pose,null)
  const gate=world.gates[2],p=skier(gate.s-22,gate.x)
  let shot
  for(let frame=1;frame<=900;frame++){
    const t=frame/60
    rival.race.advance(1/60)
    rival.update(p,1/60,t)
    if(rival.pose.s<gate.s-3)continue
    update(p,t,32,false,rival.pose)
    if(!shot&&rival.pose.s>=gate.s&&angle()>1)shot={s:rival.pose.s,t,a:angle()}
  }
  assert.ok(shot)
  close(angle(),0)
  const live=rival.pose.s
  rival.seek(p,shot.t)
  close(rival.pose.s,shot.s)
  update(p,shot.t,290,true,rival.pose)
  close(angle(),shot.a)
  rival.update(p,0,15)
  close(rival.pose.s,live)
  update(p,15,32,false,rival.pose)
  close(angle(),0)
  rival.reset()
  assert.equal(rival.pose,null)
  rival.dispose()
})

function clothAt(scene,s,side){
  const group=scene.children.find(m=>m.isGroup&&m.matrix.elements[14]===-s&&Math.sign(m.matrix.elements[12])===side)
  return group.children.find(m=>m.material?.map).geometry
}

test('gusts move free hems while gate sleeves, truss ties and pennant strip lengths stay fixed',()=>{
  const {scene,update}=fixture()
  const sides=[-1,1]
  const flags=sides.flatMap(side=>[clothAt(scene,21,side),clothAt(scene,80,side)])
  const finish=clothAt(scene,200,0)
  flags.push(finish)
  const h=4.15*1.02
  for(const t of [0,.4,2.1,9,17.8,30.4]){
    let storm
    for(const weather of [2,3]){
      scene.userData.weather=weather
      update(skier(10,0),t,32,true)
      for(const side of sides){
        const trail=clothAt(scene,21,side)
        const {widthSegments:n,heightSegments:m}=trail.parameters
        const p=trail.attributes.position
        for(let k=0;k<=m;k++){
          const v=1-k/m,i=k*(n+1)+(side===1?n:0)
          close(p.getX(i),0)
          close(p.getY(i),h*(.115+.87*v))
          close(p.getZ(i),0)
          const span=h/n*Math.hypot(.177+.052*v,.045*(1-v))
          for(let j=1;j<=n;j++){
            const a=i-side*j,b=a+side
            close(Math.hypot(p.getX(a)-p.getX(b),p.getY(a)-p.getY(b),p.getZ(a)-p.getZ(b)),span)
          }
        }
        const gate=clothAt(scene,80,side),g=gate.attributes.position
        const {widthSegments:w,heightSegments:r}=gate.parameters
        for(let k=0;k<=r;k++)for(const j of [0,w]){
          const i=k*(w+1)+j
          close(g.getX(i),gateWidth*(j/w-.5))
          close(g.getY(i),2.55-1.07*k/r)
          close(g.getZ(i),0)
        }
      }
      const f=finish.attributes.position,n=finish.parameters.widthSegments
      for(let i=0;i<=n;i++){
        close(f.getX(i),30*(i/n-.5))
        close(f.getY(i),7.9)
        close(f.getZ(i),.09)
      }
      if(weather===2)storm=flags.map(g=>g.attributes.position.array.slice())
      else flags.forEach((g,i)=>assert.notDeepEqual(g.attributes.position.array,storm[i]))
    }
  }
})

test('cloth and lighting rewind exactly through each hinge contact even after culling',()=>{
  for(const [s,x] of [[21,10],[80,-7]]){
    const {scene,update}=fixture(),g=clothAt(scene,s,Math.sign(x))
    const snapshot=()=>['position','normal','color'].map(key=>g.attributes[key].array.slice())
    const samples=[-3,-.5,.25,1.9,3.2,9,17,30].map((d,i)=>{
      const p=skier(s+d,x),t=.1*i
      update(p,t)
      return {p,t,mesh:snapshot()}
    })
    update(skier(165,0),4)
    for(const i of [2,5,3,0,7,1,4,6,2]){
      const {p,t,mesh}=samples[i]
      update(p,t,290,true)
      assert.deepEqual(snapshot(),mesh)
    }
  }
})

test('flattened pennants and the banked 2610 m gate keep their loose cloth above the hill',()=>{
  const world=course(1),{scene,update}=fixture(world),point=new Vector3()
  scene.userData.weather=2
  for(const s of [21,2610]){
    const pair=scene.children.filter(m=>m.isGroup&&m.matrix.elements[14]===-s)
    assert.equal(pair.length,2)
    for(const group of pair){
      const x=group.matrix.elements[12]
      const pos=group.children.find(m=>m.material?.map).geometry.attributes.position
      for(const t of [1,2.4,6.6,10.8,20.6]){
        update(skier(s-.5,x),t-.02)
        update(skier(s+.3,x),t)
        assert.ok(-group.matrix.elements[6]>.9)
        for(let i=0;i<pos.count;i++){
          point.fromBufferAttribute(pos,i).applyMatrix4(group.matrix)
          assert.ok(point.y>world.height(point.x,-point.z))
        }
      }
    }
  }
})

test('each ramp has a pair of outward flags, short when they stand next to a scoring gate',()=>{
  for(const index of [0,1]){
    const w=course(index),{scene,update}=fixture(w)
    const poles=scene.children.filter(o=>o.name==='takeoff')
    assert.equal(poles.length,index?20:16)
    for(let i=0;i<poles.length;i++){
      const k=i>>1,side=i%2?1:-1,s=takeoff.first+k*takeoff.spacing
      update(skier(s-10,w.center(s)),2.31)
      const x=w.center(s)+takeoff.offset(k)+side*takeoff.post
      const group=poles[i],matrix=group.matrix.elements
      close(matrix[12],x)
      close(matrix[13],w.height(x,s))
      close(matrix[14],-s)
      const cloth=group.children.find(m=>m.material?.map)
      assert.ok(cloth.castShadow&&cloth.receiveShadow)
      const pos=cloth.geometry.attributes.position
      const h=w.gates.some(g=>Math.abs(s-g.s)<8)?.96:1.52
      close(pos.getY(side>0?0:cloth.geometry.parameters.widthSegments),.985*h)
      for(let j=0;j<pos.count;j++){
        assert.ok(pos.getX(j)*side>=0)
        assert.ok(Math.abs(x+pos.getX(j)-w.center(s))<w.width(s))
      }
    }
  }
})

test('either skier can tap a takeoff flag and replay the strike without a second impulse',()=>{
  for(const rival of [false,true]){
    const w=course(1),hits=[],{scene,update}=fixture(w,e=>hits.push(e))
    const point=new Vector3()
    for(const group of scene.children.filter(o=>o.name==='takeoff')){
      const x=group.matrix.elements[12],s=-group.matrix.elements[14]
      const pos=group.children.find(m=>m.material?.map).geometry.attributes.position
      const t=s/32
      const draw=(d,replay=false)=>{
        const p={...skier(s+d,x),speed:32}
        const spectator=skier(s+d-10,0)
        update(rival?spectator:p,t+d/32,290,replay,rival?p:null)
      }
      update({idle:true,s:0},t-.3)
      hits.length=0
      draw(-1)
      draw(0)
      const pose=group.matrix.clone(),snapshot=pos.array.slice()
      assert.equal(hits.length,1)
      assert.equal(hits[0].rival,rival)
      assert.equal(hits[0].x,x)
      assert.ok(hits[0].cloth>0&&-pose.elements[6]>.8)
      for(let i=0;i<pos.count;i++){
        point.fromBufferAttribute(pos,i).applyMatrix4(pose)
        assert.ok(point.y>w.height(point.x,-point.z))
      }
      draw(37,true)
      draw(0,true)
      assert.ok(group.matrix.equals(pose))
      assert.deepEqual(pos.array,snapshot)
      assert.equal(hits.length,1)
    }
  }
})

test('both kits land the early icefall marks with enough room to turn on the runout',()=>{
  const w=course(1)
  for(const board of [false,true])for(const s of [715,1255,2605]){
    const run=createRun(w),p=run.p
    const at=s-launchLead(w,s)
    assert.ok(at<s-takeoff.lead)
    Object.assign(p,{board,speed:4,idle:false})
    let started=false
    while(p.s<s+135&&p.time<120){
      const launch=!started&&p.s>=at
      if(launch)started=true
      run.step(1/120,{tuck:true,assist:true,tricks:launch?BACKFLIP:0})
      if(started)assert.ok(Math.abs(p.x-w.center(p.s))<w.width(p.s))
    }
    assert.ok(p.s>=s+135)
    assert.equal(p.tricksLanded,1)
    assert.ok(p.lastTrick>=500)
    assert.equal(p.recoveries,0)
  }
})
