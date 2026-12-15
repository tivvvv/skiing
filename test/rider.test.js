import test from 'node:test'
import assert from 'node:assert/strict'
import {DoubleSide,Line3,PerspectiveCamera,Raycaster,ShaderLib,Vector3} from 'three'
import {cameraRig} from '../src/camera.js'
import {createRider} from '../src/rider.js'
import {createRun} from '../src/world.js'
import {motionClock} from '../src/motion.js'

function pose() {
  const {root,update}=createRider()
  const part=name=>root.getObjectByName(name)
  let t=0
  function advance(p,n=60) {
    for(let i=0;i<n;i++) update({speed:20,...p},1/60,t+=1/60)
    root.updateMatrixWorld()
  }
  function kneeAngle(side){
    const thigh=part('thigh-'+side)
    const shin=part('shin-'+side).position.clone().sub(thigh.position)
    return shin.angleTo(new Vector3(0,1,0).applyQuaternion(thigh.quaternion))
  }
  return {root,advance,part,kneeAngle}
}

test('lateral load banks both the shoulders and the loaded ski edge without a steering key',()=>{
  const {advance,part}=pose()
  const jacket=part('jacket')
  for(const sign of [1,-1]){
    advance({steer:0,carve:sign*.85,load:1.35})
    assert.ok(sign*jacket.position.x>.2)
    assert.ok(sign*part('ski-left').rotation.z<-.3)
    assert.ok(sign*part('ski-right').rotation.z<-.3)
    assert.ok(jacket.geometry.attributes.position.array.every(Number.isFinite))
  }
  advance({carve:0})
  assert.ok(Math.abs(jacket.position.x)<.005)
})

test('the outside leg extends while the inside knee folds through a fast carve',()=>{
  const {advance,kneeAngle}=pose()
  for(const turn of [-1,1]){
    advance({speed:26,tuck:1,steer:turn,carve:.94*turn,slip:.27*turn,load:1.26})
    assert.ok(turn*(kneeAngle('left')-kneeAngle('right'))>.3)
  }
})

test('crossing a flat base releases the tuck before the next edge takes the load',()=>{
  for(const board of [false,true]){
    const {advance,part}=pose()
    const helmet=part('helmet'),hips=part('pelvis')
    const height=()=>helmet.getWorldPosition(new Vector3()).y
    const handSpan=()=>part('glove-left').position.distanceTo(part('glove-right').position)
    const hold=turn=>({speed:24,tuck:1,board,steer:turn,carve:turn,slip:.18*turn,load:1})
    advance(hold(1))
    const entry=height(),side=hips.position.x,span=handSpan()
    let peak=entry,widest=span
    for(let i=1;i<=30;i++){
      advance(hold(Math.max(-1,1-i/8)),1)
      peak=Math.max(peak,height())
      widest=Math.max(widest,handSpan())
    }
    advance(hold(-1))
    assert.ok(peak>Math.max(entry,height())+.11)
    assert.ok(side-hips.position.x>.77)
    if(board)assert.ok(widest>Math.max(span,handSpan())+.09)
  }
})

test('both knees absorb the slope load and retain bend on an unweighted outside ski',()=>{
  const {advance,kneeAngle,part}=pose()
  const run={speed:21}
  advance({...run,load:.65})
  const high=part('pelvis').position.y
  advance({...run,load:1.6},7)
  assert.ok(high-part('pelvis').position.y>.045)
  for(const turn of [-1,1]){
    advance({...run,steer:turn,carve:turn,load:.65})
    for(const side of ['left','right']){
      assert.ok(kneeAngle(side)<2.86)
      for(const bone of ['shin','thigh']){
        assert.ok(Math.abs(part(bone+'-'+side).scale.y-1)<.02)
      }
    }
  }
})

test('the new inside pole brushes the snow, then clears the skis through a braking wedge',()=>{
  const {advance,part}=pose()
  const basket=side=>part('pole-'+side).localToWorld(new Vector3(0,-1.082,0))
  for(const turn of [-1,1]){
    const inside=turn>0?'right':'left',outside=turn>0?'left':'right'
    advance({time:0},1)
    for(let i=1;i<=18;i++){
      const steer=turn*(1-Math.exp(-7.3*i/60))
      advance({steer,carve:steer*(1-Math.exp(-5*i/60)),slip:steer*.2},1)
    }
    assert.ok(Math.abs(basket(inside).y)<.03 && basket(outside).y>.07)
    advance({steer:turn,carve:turn,slip:turn*.2})
    assert.ok(basket(inside).y>.06)
    advance({speed:2.3,brake:1,steer:turn,carve:.4*turn,slip:.39*turn})
    for(const side of [inside,outside]){
      const ski=part('ski-'+side)
      const line=new Line3(ski.localToWorld(new Vector3(0,.02,-.87)),ski.localToWorld(new Vector3(0,.02,.74)))
      const point=basket(side)
      assert.ok(point.distanceTo(line.closestPointToPoint(point,true,new Vector3()))>.12)
    }
  }
})

test('the snowboarder sits lower on the heels and reaches down with the trailing hand on the toes',()=>{
  const {advance,part}=pose()
  const arc={board:true,speed:24,tuck:1,load:1.26}
  advance({...arc,steer:-1,carve:-.94,slip:-.27})
  const heels=part('pelvis').position.y
  const lead=part('glove-left').position,trail=part('glove-right').position
  assert.ok(trail.z-lead.z>.9)
  advance({...arc,steer:1,carve:.94,slip:.27})
  assert.ok(part('pelvis').position.y>heels+.03)
  assert.ok(lead.y-trail.y>.15)
})

test('a snowboard edge change loads the front knee before the rear leg takes the pressure',()=>{
  const {advance,part,kneeAngle}=pose()
  const {p,step}=createRun({height:(x,s)=>-.24*s,center:()=>0,width:()=>95,gates:[],length:500})
  Object.assign(p,{board:true,idle:false,speed:25})
  const board=part('snowboard'),pelvis=part('pelvis')
  const lead=part('glove-left').position,trail=part('glove-right').position
  function hold(turn,frames){
    for(let i=0;i<frames;i++){
      for(let j=0;j<2;j++)step(1/120,{turn,tuck:true})
      advance(p,1)
    }
    return board.worldToLocal(pelvis.getWorldPosition(new Vector3()))
  }
  hold(0,24)
  for(const turn of [1,-1,1]){
    const entry=hold(turn,20)
    assert.ok(kneeAngle('left')<kneeAngle('right'))
    const apex=hold(turn,40)
    assert.ok(kneeAngle('left')>kneeAngle('right')+.12)
    // The hips travel aft along the deck and stay behind the boot tongues
    // even with the board rolled onto its heel edge.
    assert.ok(apex.z>entry.z+.06 && apex.x<-.07)
    assert.ok(turn*(lead.y-trail.y)>.15)
  }
})

test('pushing sweeps both pole grips backwards while a snowboard hides the poles',()=>{
  const {advance,part}=pose()
  const poles=['pole-left','pole-right'].map(part)
  const push={speed:3,tuck:1}
  advance({...push,pole:.2})
  const start=poles.map(p=>p.position.z)
  advance({...push,pole:.65})
  poles.forEach((p,i)=>assert.ok(p.visible&&p.position.z>start[i]+.2))
  advance({board:true,slip:1,brake:1})
  const board=part('snowboard')
  assert.ok(board.visible&&board.rotation.z<-.2&&board.position.y>0)
  assert.ok(!part('ski-left').visible&&!part('ski-right').visible)
  assert.ok(poles.every(p=>!p.visible))
  advance({idle:true,speed:0},1)
  assert.ok(!board.visible&&poles.every(p=>p.visible))
})

test('the cuffs, gloves and pole grips stay aligned through the reach and recovery',()=>{
  const {advance,part}=pose()
  const gripAxis=new Map()
  for(const p of [{speed:3,pole:.25},{speed:4,pole:.75},{tuck:1},{air:.8},{carve:-1}]){
    advance(p,15)
    for(const side of ['left','right']){
      const glove=part('glove-'+side),arm=part('forearm-'+side),pole=part('pole-'+side)
      assert.ok(glove.castShadow&&arm.castShadow&&pole.castShadow)
      assert.ok(glove.position.equals(arm.position)&&glove.position.equals(pole.position))
      // Project the grip axis into the palm's frame. It must stay fixed
      // even when the pole swings from near-vertical to nearly horizontal.
      const axis=new Vector3(0,1,0).applyQuaternion(pole.quaternion)
      axis.applyQuaternion(glove.quaternion.clone().invert())
      if(!gripAxis.has(side))gripAxis.set(side,axis)
      assert.ok(axis.distanceTo(gripAxis.get(side))<1e-6)
    }
  }
})

test('the printed laminate follows the upturned tips and the skis carry mirrored artwork',()=>{
  const {part}=pose()
  const [left,right,board]=['ski-left','ski-right','snowboard'].map(part)
  assert.ok(left.material.map?.isDataTexture)
  for(const mesh of [left,right,board]){
    assert.equal(mesh.material.map,left.material.map)
    const {uv,position}=mesh.geometry.attributes
    assert.equal(uv.count,position.count)
    let nose=0,tail=0
    for(let i=0;i<uv.count;i++){
      const u=uv.getX(i),v=uv.getY(i)
      assert.ok(u>=0&&u<=1&&v>=0&&v<=1)
      if(v===0)continue
      if(position.getZ(i)<0)nose=Math.max(nose,position.getY(i))
      else tail=Math.max(tail,position.getY(i))
    }
    assert.ok(nose>.09&&tail>.04)
  }
  const a=left.geometry.attributes.uv,b=right.geometry.attributes.uv
  let center
  for(let i=0;i<a.count;i++){
    if(!a.getY(i))continue
    center??=(a.getX(i)+b.getX(i))*.5
    assert.equal(a.getY(i),b.getY(i))
    assert.ok(Math.abs(a.getX(i)+b.getX(i)-2*center)<1e-6)
  }
})

test('both rockers have one printed shell and a continuous running surface',()=>{
  const {part}=pose()
  for(const name of ['ski-left','ski-right','snowboard']){
    const deck=part(name)
    deck.material.side=DoubleSide
    for(const z of [-.728,-.48,.453,.711]){
      // Clear of the binding, a vertical ray should cross just the top
      // and the base. Interleaved solid bands used to create extra faces.
      const ray=new Raycaster(new Vector3(.027,1,z),new Vector3(0,-1,0))
      const hits=ray.intersectObject(deck)
      assert.equal(hits.length,2)
      const [top,base]=hits
      assert.ok(top.uv.y>0&&base.uv.y===0)
      assert.ok(top.face.normal.y>.8&&base.face.normal.y<-.8)
      assert.ok(top.point.y-base.point.y>.02&&top.point.y-base.point.y<.03)
    }
  }
})

test('the packed snow mask favours the rails and follows a rewind without texture uploads',()=>{
  const {root,update,record,seek}=createRider()
  const {material}=root.getObjectByName('snowboard')
  const {data,width,height}=material.map.image
  for(const name of ['ski-left','snowboard']){
    const {position,uv}=root.getObjectByName(name).geometry.attributes
    const rail=[],centre=[]
    for(let i=0;i<uv.count;i++){
      if(!uv.getY(i))continue
      const x=Math.floor(uv.getX(i)*width),y=Math.floor(uv.getY(i)*height)
      const coverage=data[4*(y*width+x)+3]
      if(position.getX(i)===0)centre.push(coverage)
      else if(Math.abs(position.getX(i))>.045)rail.push(coverage)
    }
    const mean=a=>a.reduce((sum,x)=>sum+x,0)/a.length
    assert.ok(mean(rail)>mean(centre)+20)
  }
  const shader={uniforms:{},fragmentShader:''},version=material.map.version
  material.onBeforeCompile(shader)
  const {icing}=shader.uniforms
  const hard={speed:23,board:true,powder:0,weather:0}
  const deep={...hard,powder:1}
  update(hard,1/60,2)
  record(2)
  const initial=icing.value
  update(deep,1/60,3)
  record(3)
  const fresh=icing.value
  assert.ok(fresh>initial)
  assert.ok(seek(hard,2))
  assert.equal(icing.value,initial)
  assert.ok(seek(deep,3))
  assert.equal(icing.value,fresh)
  assert.equal(material.map.version,version)
})

test('only boots and lower legs use the additional snow layer in the shared print atlas',()=>{
  const {root,part}=pose()
  const atlas=part('snowboard').material.map
  for(const mesh of root.children){
    const {gaiter,position,uv}=mesh.geometry.attributes
    if(!mesh.material.normalMap&&mesh.material.map!==atlas)continue
    assert.ok(gaiter)
    assert.equal(gaiter.count,position.count)
    const zone=Math.max(...gaiter.array.map(Math.abs))
    if(mesh.name.startsWith('shin-'))assert.equal(zone,1)
    else if(mesh.name==='snowboard'||mesh.name.startsWith('ski-')){
      assert.equal(zone,2)
      for(let i=0;i<uv.count;i++)if(uv.getY(i))assert.equal(gaiter.getX(i),0)
    }else assert.equal(zone,0)
  }
  for(const name of ['shin-right','ski-left','snowboard']){
    const shader={uniforms:{},fragmentShader:'',vertexShader:''}
    part(name).material.onBeforeCompile(shader)
    assert.equal(shader.uniforms.crystals.value,atlas)
  }
})

test('snow clings after takeoff, sheds gradually and rewinds independently of the live state',()=>{
  const {root,update,record,seek}=createRider()
  const shader={uniforms:{},fragmentShader:'',vertexShader:''}
  root.getObjectByName('shin-left').material.onBeforeCompile(shader)
  const {drift}=shader.uniforms
  const dry={speed:18,powder:0,sink:0}
  const deep={...dry,powder:.95,sink:.44}
  const jump={...dry,air:.32,flight:.26}
  update({...dry,time:0,weather:2},0,0)
  const snowfall=drift.value
  update({...deep,time:0,sink:.035},0,0)
  const skim=drift.value
  update({...deep,time:0},0,0)
  assert.ok(0<snowfall&&snowfall<skim&&skim<drift.value&&drift.value<=1)
  function ride(hz){
    update({...dry,time:0},0,0)
    assert.equal(drift.value,0)
    for(let i=1;i<=hz;i++)update(deep,1/hz,i/hz)
    const packed=drift.value
    for(let i=1;i<=hz/2;i++)update(jump,1/hz,1+i/hz)
    assert.ok(drift.value<packed&&drift.value>packed*.6)
    return drift.value
  }
  const low=ride(20)
  assert.ok(Math.abs(ride(144)-low)<1e-10)
  record(1.5)
  update(dry,1,2.5)
  record(2.5)
  const live=drift.value
  assert.ok(live<low)
  assert.ok(seek(dry,2))
  assert.ok(Math.abs(drift.value-(low+live)/2)<1e-10)
  assert.ok(seek(jump,1.5))
  assert.ok(Math.abs(drift.value-low)<1e-10)
  update(dry,0,2.5)
  assert.equal(drift.value,live)
  update({...dry,recoveries:1},1/60,2.6)
  assert.equal(drift.value,0)
})

test('a sideways stop keeps the snowboard and shoulders on the uphill edge during a course correction',()=>{
  const {advance,part}=pose()
  const board=part('snowboard'),jacket=part('jacket')
  const shoulders=()=>jacket.localToWorld(new Vector3(0,.453,0)).x
  for(const side of [-1,1]){
    advance({board:true,carve:side,slip:side*.3})
    // The board is still broadside while steering assistance starts to
    // straighten the direction of travel on the opposite side.
    for(let i=0;i<45;i++){
      advance({board:true,speed:15,brake:1,slip:side*.91,carve:-side*.89},1)
      assert.ok(side*board.rotation.z<-.2)
      assert.ok(side*shoulders()>.1)
    }
    advance({board:true,carve:-side,slip:-side*.1},10)
    assert.ok(side*board.rotation.z>.35)
    assert.ok(side*shoulders()<-.1)
  }
})

test('landing bends the knees, then returns the helmet to its gliding height',()=>{
  const {advance,part}=pose()
  const helmet=part('helmet')
  const height=()=>helmet.getWorldPosition(new Vector3()).y
  advance({})
  const neutral=height()
  advance({air:.23,jump:-4.8,load:0},10)
  advance({air:0,load:2},5)
  assert.ok(height()<neutral-.1)
  advance({})
  assert.ok(Math.abs(height()-neutral)<.025)
})

test('a fast jump gathers the knees near the apex and reaches out before the landing',()=>{
  const {root,update}=createRider()
  const hips=root.getObjectByName('pelvis'),helmet=root.getObjectByName('helmet')
  const hands=['left','right'].map(s=>root.getObjectByName('glove-'+s))
  const knees=['left','right'].map(s=>root.getObjectByName('thigh-'+s))
  function flight(board,hz){
    const run=createRun({height:(x,s)=>-.22*s,center:()=>0,width:()=>85,gates:[],length:500})
    Object.assign(run.p,{speed:28,idle:false,board})
    let tick=0
    const clock=motionClock({p:run.p,step:dt=>run.step(dt,{tuck:true,jump:++tick===121})})
    update(run.p,0,0)
    const frames=new Map()
    for(let i=1;i<=hz*2.5;i++){
      const p=clock.advance(1/hz,{})
      update(p,1/hz,i/hz)
      if(i<hz)continue
      const head=helmet.getWorldPosition(new Vector3())
      frames.set(i*120/hz,{head,y:hips.position.y,air:p.air,velocity:p.jump})
      for(const [j,knee] of knees.entries()){
        assert.ok(Math.abs(knee.scale.y-1)<.02)
        assert.ok(hands[j].position.distanceTo(knee.position)>.25)
      }
    }
    return frames
  }
  for(const board of [false,true]){
    const ref=flight(board,120)
    for(const hz of [20,60]){
      const frames=flight(board,hz)
      for(const [tick,{head}] of frames)assert.ok(head.distanceTo(ref.get(tick).head)<.025)
      if(hz!==60)continue
      const poses=[...frames.values()]
      const apex=poses.find(p=>p.air>1&&p.velocity<=0)
      const reach=poses.find(p=>p.air<.45&&p.velocity<-3)
      const contact=poses.findIndex((p,i)=>i&&p.air===0&&poses[i-1].air>0)
      assert.ok(reach.y>apex.y+.1)
      assert.ok(contact>0&&poses[contact+6].y<poses[0].y-.05)
      for(let i=contact;i<=contact+8;i++)assert.ok(poses[i-1].head.y-poses[i].head.y<.08)
    }
  }
})

test('restart and recovery clear the preceding edge on the first displayed frame',()=>{
  const {advance,part}=pose()
  for(const board of [false,true]){
    const deck=part(board?'snowboard':'ski-left')
    for(const next of [{time:1/60},{time:5.2,recoveries:1}]){
      advance({board,time:5,carve:1,steer:1,tuck:1})
      assert.ok(deck.rotation.z<-.6)
      advance({board,speed:4,...next},1)
      assert.ok(Math.abs(deck.rotation.z)<.01)
    }
  }
})

test('a push, edge change and landing follow the same physical run from 20 to 144 Hz',()=>{
  const {root,update}=createRider()
  const parts=['helmet','glove-left','glove-right','thigh-left','thigh-right','sleeve-left','sleeve-right']
    .map(name=>root.getObjectByName(name))
  function replay(board,hz){
    const {p,step}=createRun({height:(x,s)=>-.24*s,center:()=>0,width:()=>90,gates:[],length:500})
    Object.assign(p,{speed:4,idle:false,board})
    update(p,0,0)
    // Change controls on the same simulation tick at every display rate.
    let tick=0
    const clock=motionClock({p,step(dt){
      tick++
      const turn=tick<=144?0:tick<=255?1:tick<=354?-1:0
      step(dt,{tuck:tick<=330,turn,jump:tick===380,brake:tick>545})
    }})
    const frames=new Map()
    for(let i=1;i<=5*hz;i++){
      update(clock.advance(1/hz,{}),1/hz,i/hz)
      if((i*120)%hz===0)frames.set(i*120/hz,parts.map(part=>part.getWorldPosition(new Vector3())))
    }
    assert.ok(p.maxAir>.6 && !p.air)
    return frames
  }
  for(const board of [false,true]){
    const reference=replay(board,120)
    for(const hz of [20,30,50,60,90,144]){
      for(const [tick,points] of replay(board,hz)){
        points.forEach((v,i)=>assert.ok(v.distanceTo(reference.get(tick)[i])<.035,
          `${parts[i].name} diverged at ${hz} Hz on tick ${tick}`))
      }
    }
  }
})

test('fabric gathers at bent joints and replay restores the exact same folds',()=>{
  const {root,update,record,seek}=createRider()
  const panels=root.children.filter(m=>/^(sleeve|forearm|thigh|shin)-/.test(m.name))
  assert.equal(panels.length,8)
  const a={speed:0,idle:true,time:0}, b={speed:33,tuck:1,turn:1,steer:1,carve:.91,load:1.45,time:2}
  function snapshot(){
    return panels.map(({geometry:{attributes:{position,normal}}})=>[position.array.slice(),normal.array.slice()])
  }
  update(a,0,0);record(0);const rest=snapshot()
  update(b,1,2);record(2);const flexed=snapshot()
  for(let i=0;i<panels.length;i++){
    const [p,n]=flexed[i]
    const d=p.reduce((max,v,k)=>Math.max(max,Math.abs(v-rest[i][0][k])),0)
    assert.ok(d>.0005&&d<.01,`${panels[i].name} moved ${d} m`)
    for(let k=0;k<n.length;k+=3)assert.ok(Math.abs(Math.hypot(n[k],n[k+1],n[k+2])-1)<1e-5)
  }
  seek(a,.63);const mid=snapshot()
  seek(a,0);assert.deepEqual(snapshot(),rest)
  seek(b,2);assert.deepEqual(snapshot(),flexed)
  seek(a,.63);assert.deepEqual(snapshot(),mid)
})

test('the shared woven fabric keeps orange shoulder caps and releases its texture',()=>{
  const {root}=createRider(), material=root.getObjectByName('jacket').material
  assert.ok(material.normalMap.isDataTexture)
  for(const name of ['sleeve-left','sleeve-right','thigh-left','shin-right','forearm-left','glove-right'])
    assert.equal(root.getObjectByName(name).material,material)
  const {position,color}=root.getObjectByName('sleeve-left').geometry.attributes
  let count=0
  for(let i=0;i<position.count;i++)if(position.getY(i)>.25){
    assert.ok(color.getX(i)>color.getY(i)*2)
    count++
  }
  assert.ok(count>0)
  let freed=false
  material.normalMap.addEventListener('dispose',()=>{freed=true})
  material.dispose()
  assert.equal(freed,true)
})

test('the toric lens clears the helmet, strap and gasket around the full rim',()=>{
  const {part}=pose(),helmet=part('helmet')
  helmet.updateWorldMatrix(true,false)
  const lamp=part('headlamp')
  lamp.updateMatrix()
  lamp.geometry.computeBoundingBox()
  const brow=lamp.geometry.boundingBox.clone().applyMatrix4(lamp.matrix).min.y
  const {coating,normal,position}=helmet.geometry.attributes
  const ray=new Raycaster(),point=new Vector3(),n=new Vector3()
  ray.far=.2997
  const front=new Vector3(0,0,-1).transformDirection(helmet.matrixWorld)
  let edge=0,span=0,roll=0
  for(let i=0;i<coating.count;i++){
    const glass=coating.getX(i)
    if(!glass)continue
    assert.ok(position.getY(i)+.01<brow)
    n.fromBufferAttribute(normal,i)
    assert.ok(Math.abs(n.length()-1)<1e-5)
    span=Math.max(span,Math.abs(n.x))
    roll=Math.max(roll,Math.abs(n.y))
    if(glass>.2)continue
    edge++
    point.fromBufferAttribute(position,i).applyMatrix4(helmet.matrixWorld)
    for(const outward of [front,n.transformDirection(helmet.matrixWorld)]){
      ray.ray.origin.copy(point).addScaledVector(outward,.3)
      ray.ray.direction.copy(outward).negate()
      assert.equal(ray.intersectObject(helmet,false).length,0,'obscured lens vertex '+i)
    }
  }
  assert.ok(edge>40&&span>.88&&roll>.4)
})

test('the headlamp follows the replayed helmet without blocking the visor or changing the beam origin',()=>{
  const {root,update,record,seek,clearHistory}=createRider()
  const helmet=root.getObjectByName('helmet'),lamp=root.getObjectByName('headlamp')
  assert.ok(!lamp.visible)
  const world={height:()=>0,center:()=>0,width:()=>25,gates:[],length:140}
  const rig=cameraRig(new PerspectiveCamera(),world,root)
  const eye=()=>lamp.getWorldPosition(new Vector3())
  for(const board of [false,true]){
    const {p}=createRun(world)
    Object.assign(p,{idle:false,board,speed:18,steer:.72,carve:.8,weather:3})
    clearHistory()
    rig.reset(p)
    update(p,1/60,1)
    record(1)
    const before=eye()
    assert.ok(lamp.visible)
    assert.ok(helmet.worldToLocal(before.clone()).distanceTo(new Vector3(0,.18,-.205))<1e-10)
    rig.update(p,2,1,1,1/60,1440,860)
    assert.ok(!lamp.visible)
    assert.ok(eye().distanceTo(before)<1e-10)
    rig.reveal()
    update({...p,carve:-1},.05,1.05)
    record(1.05)
    assert.ok(eye().distanceTo(before)>.01)
    for(const weather of [0,1,2,3]){
      assert.ok(seek({...p,weather},1))
      assert.equal(lamp.visible,weather===3)
      assert.ok(eye().distanceTo(before)<1e-10)
    }
  }
})

test('the reflective coating shares live sky inputs and stays off the frame and ski poles',()=>{
  const sky={pano:{value:{}},turn:{value:.4},descent:{value:.2},weather:{value:0},clock:{value:5}}
  const {root}=createRider(null,sky)
  const helmet=root.getObjectByName('helmet')
  const shader={...ShaderLib.phong,uniforms:{}}
  helmet.material.onBeforeCompile(shader)
  for(const key of Object.keys(sky))assert.equal(shader.uniforms[key],sky[key])
  for(const side of ['left','right']){
    const pole=root.getObjectByName('pole-'+side)
    assert.equal(pole.material,helmet.material)
    assert.ok(pole.geometry.attributes.coating.array.every(x=>!x))
  }
  const {index,attributes:{coating}}=helmet.geometry
  let clear=0,coated=0
  for(let i=0;i<index.count;i+=3){
    const a=coating.getX(index.getX(i))>0
    assert.equal(coating.getX(index.getX(i+1))>0,a)
    assert.equal(coating.getX(index.getX(i+2))>0,a)
    if(a)coated++
    else clear++
  }
  assert.ok(clear>coated&&coated>0)
})
