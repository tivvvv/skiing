import test from 'node:test'
import assert from 'node:assert/strict'
import {DoubleSide,Line3,PerspectiveCamera,Raycaster,ShaderLib,Vector3} from 'three'
import {cameraRig} from '../src/camera.js'
import {createRider,placeRider} from '../src/rider.js'
import {createReplay} from '../src/replay.js'
import {course,createRun} from '../src/world.js'
import {BACKFLIP,FRONTFLIP,LEFT_SPIN,RIGHT_SPIN,GRAB} from '../src/stunts.js'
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

test('a fast reversal rolls the feet through flat as the lateral load changes sign',()=>{
  const {root,update}=createRider()
  const hips=root.getObjectByName('pelvis'),jacket=root.getObjectByName('jacket')
  const helmet=root.getObjectByName('helmet'),point=new Vector3()
  function reversal(board,sign,hz){
    const run=createRun({height:(x,s)=>-.24*s,center:()=>0,width:()=>90,gates:[],length:500})
    Object.assign(run.p,{speed:26,idle:false,board})
    update(run.p,0,0)
    const deck=root.getObjectByName(board?'snowboard':'ski-left')
    let tick=0
    const clock=motionClock({p:run.p,step(dt){
      run.step(dt,{tuck:true,turn:sign*(++tick<=90?1:-1)})
    }})
    const previous={},crossing={}
    for(let i=1;i<=1.2*hz;i++){
      const p=clock.advance(1/hz,{}),t=i/hz
      update(p,1/hz,t)
      if(i===Math.floor(.7*hz)){
        const shoulder=-Math.asin(point.set(1,0,0).applyQuaternion(jacket.quaternion).y)
        const lean=Math.atan2(hips.position.x,hips.position.y)
        assert.ok(sign*(lean-shoulder)>.12)
      }
      if(t<.75)continue
      const sample={load:p.carve,edge:-deck.rotation.z,head:helmet.getWorldPosition(point).x}
      for(const [key,value] of Object.entries(sample)){
        const from=previous[key]
        if(sign*from>0&&sign*value<=0)crossing[key]=t-value/(value-from)/hz
        previous[key]=value
      }
    }
    assert.ok(Math.abs(crossing.edge-crossing.load)<.02)
    assert.ok(crossing.head>crossing.edge&&crossing.head-crossing.edge<.05)
    return crossing.edge
  }
  for(const board of [false,true])for(const sign of [-1,1]){
    const reference=reversal(board,sign,120)
    for(const hz of [20,60,144])assert.ok(Math.abs(reversal(board,sign,hz)-reference)<.01)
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

test('a slow snowboard push compresses both legs and drives the hips over the front boot',()=>{
  const {part,kneeAngle,advance}=pose()
  function press(time,turn=0){
    advance({board:true,speed:.4,tuck:1,turn,time})
    const lead=part('glove-left').position,trail=part('glove-right').position
    return {hip:part('pelvis').position.clone(),front:kneeAngle('left'),rear:kneeAngle('right'),
      hand:lead.clone(),span:lead.distanceTo(trail),roll:part('snowboard').rotation.z}
  }
  const load=press(.27),low=press(.54),drive=press(.81),rise=press(1.08)
  assert.ok(rise.hip.y-low.hip.y>.06)
  assert.ok(low.front+.16<rise.front&&low.rear+.16<rise.rear)
  assert.ok(load.hip.z-drive.hip.z>.09&&load.hand.z-drive.hand.z>.18)
  assert.ok(drive.rear-drive.front>.38&&low.span>.84)
  for(const sign of [-1,1]){
    const pivot=press(2.16,sign*1.9)
    assert.ok(sign*pivot.roll<-.08&&sign*(pivot.hip.x-rise.hip.x)>.035)
  }
})

test('the push phase cannot drive a braking, airborne or fast board, or a ski',()=>{
  const {part,advance}=pose()
  for(const state of [{brake:1},{air:1,flight:.3},{speed:14},{board:false},{idle:true},{tuck:0}]){
    const p={board:true,tuck:1,speed:.4,...state}
    advance({...p,time:.27})
    const hip=part('pelvis').position.clone()
    advance({...p,time:.81})
    assert.ok(Math.abs(part('pelvis').position.z-hip.z)<1e-5)
  }
})

test('a low speed hop unloads the board stroke smoothly and gives the landing priority',()=>{
  const {root,update}=createRider(),helmet=root.getObjectByName('helmet')
  function hop(hz){
    const run=createRun({height:()=>0,center:()=>0,width:()=>50,length:200,gates:[]})
    Object.assign(run.p,{speed:1.92,idle:false,board:true})
    let tick=0
    const clock=motionClock({p:run.p,step:dt=>run.step(dt,{tuck:true,jump:++tick===191})})
    update(run.p,0,0)
    const frames=[]
    for(let i=1;i<=3*hz;i++){
      const p=clock.advance(1/hz,{})
      update(p,1/hz,i/hz)
      const head=helmet.getWorldPosition(new Vector3())
      if(hz===60&&i>1)assert.ok(head.distanceTo(frames.at(-1))<.06)
      frames.push(head)
    }
    assert.ok(run.p.maxAir>.8)
    return frames
  }
  const reference=hop(120)
  for(const hz of [20,60])hop(hz).forEach((v,i)=>assert.ok(v.distanceTo(reference[(i+1)*120/hz-1])<.017))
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

test('a short snowboard backflip pulls the tail clear even when started just beyond the lip',()=>{
  const dt=1/120,point=new Vector3()
  for(const [index,at,spin] of [[1,150.8,RIGHT_SPIN],[1,174,RIGHT_SPIN],[0,175,LEFT_SPIN]]){
    const world=course(index),run=createRun(world),clock=motionClock(run)
    const {root,update}=createRider(null,null,world.height)
    const deck=root.getObjectByName('snowboard'),vertices=deck.geometry.attributes.position
    Object.assign(run.p,{board:true,idle:false,speed:4})
    const glide={assist:true,tuck:true}
    while(run.p.s<at&&run.p.time<15){
      const p=clock.advance(dt,glide)
      if(p.s<at-25)continue
      placeRider(root,world.height,p)
      update(p,dt,p.time)
    }
    for(let i=0;i<22;i++){
      const p=clock.advance(dt,i?glide:{...glide,tricks:BACKFLIP|spin})
      placeRider(root,world.height,p)
      update(p,dt,p.time)
      deck.updateWorldMatrix(true,false)
      if(p.air<.05)continue
      for(let k=0;k<vertices.count;k++){
        point.fromBufferAttribute(vertices,k).applyMatrix4(deck.matrixWorld)
        assert.ok(point.y>world.height(point.x,-point.z))
      }
    }
    assert.ok(run.p.flip>1&&Math.abs(run.p.spin)>1)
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
  const centers=[]
  for(let i=0;i<a.count;i++){
    if(!a.getY(i))continue
    const face=Number(a.getX(i)>.7)
    centers[face]??=(a.getX(i)+b.getX(i))*.5
    assert.equal(a.getY(i),b.getY(i))
    assert.ok(Math.abs(a.getX(i)+b.getX(i)-2*centers[face])<1e-6)
  }
  assert.ok(centers[1]>centers[0])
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
      assert.ok(top.uv.y>0&&Math.abs(top.uv.y-base.uv.y)<1e-6)
      assert.ok(top.uv.x<.7&&base.uv.x>.7)
      const {data,width,height}=deck.material.map.image
      const pixel=Math.floor(base.uv.y*height)*width+Math.floor(base.uv.x*width)
      assert.equal(data[4*pixel+3],0)
      assert.ok(data[4*pixel]+data[4*pixel+1]+data[4*pixel+2]>0)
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
      if(!uv.getY(i)||uv.getX(i)>.7)continue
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

test('a deflection loads the knees without snapping the head or hands into the new direction',()=>{
  const {root,update}=createRider()
  const part=name=>root.getObjectByName(name)
  const helmet=part('helmet'),hands=['left','right'].map(s=>part('glove-'+s))
  function strike(board,speed,jump,hz){
    const world={height:(x,s)=>-.19*s,center:()=>0,width:()=>10,gates:[],length:200}
    const tree={x:13.14,s:speed*.56+.94,r:.30}
    const run=createRun(world,[tree])
    Object.assign(run.p,{x:13,powder:1,sink:.2,idle:false,board,speed})
    let tick=0
    const clock=motionClock({p:run.p,step:dt=>run.step(dt,{tuck:true,jump:jump&&++tick===35})})
    update(run.p,0,0)
    const frames=new Map()
    let before
    for(let i=1;i<=hz*1.2;i++){
      const p=clock.advance(1/hz,{})
      update(p,1/hz,i/hz)
      const head=helmet.getWorldPosition(new Vector3())
      const grips=hands.map(hand=>hand.position.clone())
      if(p.collision){
        frames.set(i*120/hz,head)
        if(hz===60){
          assert.ok(before.head.distanceTo(head)<.07)
          for(const [k,wrist] of grips.entries())assert.ok(wrist.distanceTo(before.grips[k])<.125)
          for(const s of ['left','right']){
            const deck=part(board?'snowboard':'ski-'+s)
            const socket=board?new Vector3(-.024,.155,s==='left'?-.279:.279):new Vector3(0,.157,.018)
            socket.applyQuaternion(deck.quaternion).add(deck.position)
            assert.ok(socket.distanceTo(part('shin-'+s).position)<1e-8)
            if(!board)assert.ok(part('pole-'+s).position.equals(part('glove-'+s).position))
          }
        }
      }
      before={head,grips}
    }
    assert.ok(frames.size>hz*.4)
    return frames
  }
  for(const [board,speed,jump] of [[true,4,false],[true,32,false],[true,26,true],[false,4,false],[false,32,false]]){
    const reference=strike(board,speed,jump,120)
    for(const hz of [20,60,144]){
      for(const [tick,head] of strike(board,speed,jump,hz)){
        if(reference.has(tick))assert.ok(head.distanceTo(reference.get(tick))<.018)
      }
    }
  }
})

test('a midair deflection preserves the incoming pitch and replays through the contact',()=>{
  const world={height:(x,s)=>-.19*s,center:()=>0,width:()=>10,gates:[],length:200}
  const run=createRun(world,[{x:13.18,s:15.5,r:.3}])
  Object.assign(run.p,{x:13,powder:1,sink:.2,idle:false,board:true,speed:26})
  const {root}=createRider(),replay=createReplay()
  let previous
  for(let i=1;i<=120;i++){
    run.step(1/120,{tuck:true,jump:i===35})
    const p=run.p
    placeRider(root,world.height,p)
    replay.record(i/120,p,1,0)
    if(p.collision){
      assert.ok(p.air>.8&&p.collision.jump-p.jump>2)
      const struck=root.quaternion.clone()
      assert.ok(previous.angleTo(struck)<.01)
      for(const u of [0,.25,.5,.75,1]){
        const pose=replay.sample((i-1+u)/120)
        placeRider(root,world.height,pose)
        assert.ok(root.quaternion.angleTo(struck)<.01)
      }
      return
    }
    previous=root.quaternion.clone()
  }
  assert.fail('Expected a tree strike before landing')
})

test('the rider shields the struck side and replay preserves the exact recovery pose',()=>{
  const {root,update,record,seek,clearHistory}=createRider()
  const read=()=>['helmet','pelvis','glove-left','glove-right'].map(name=>
    root.getObjectByName(name).getWorldPosition(new Vector3()))
  for(const board of [false,true]){
    function react(side){
      clearHistory()
      const p={time:0,board,speed:18,tuck:1}
      update(p,0,0)
      p.collision={at:0,strength:1,speed:18,side,turn:0,slip:0,carve:0}
      let saved
      for(let i=1;i<=30;i++){
        p.time=i/60
        update(p,1/60,p.time)
        record(p.time)
        if(i===7)saved=read()
      }
      const recovered=read()
      assert.ok(recovered[1].y-saved[1].y>.04)
      assert.ok(seek(p,7/60))
      assert.deepEqual(read(),saved)
      assert.ok(seek(p,.5))
      assert.deepEqual(read(),recovered)
      return saved
    }
    const left=react(-1),right=react(1)
    assert.ok(left[0].x-right[0].x>.12)
    assert.ok(left[2].x-right[2].x>.24)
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

test('a brush draws in the exposed elbow on the flag clock without changing the line or the pole plant',()=>{
  const h=(x,s)=>.03*x-.22*s
  const clean=createRider(null,null,h),touch=createRider(null,null,h)
  const part=(r,name)=>r.root.getObjectByName(name)
  const head=r=>part(r,'helmet').getWorldPosition(new Vector3())
  for(const board of [false,true])for(const side of [-1,1]){
    const name=side>0?'right':'left'
    const elbow=r=>part(r,'sleeve-'+name).position
    const flag={time:6.2,side,speed:28,strength:1,kind:'gate',cloth:.32}
    const p={x:0,boardYaw:0,air:0,jump:0,flight:0,sink:0,load:1,speed:28,tuck:1,board}
    let reference
    for(const hz of [20,60,120]){
      touch.clearHistory()
      let saved
      for(let i=0;i<=hz*.6;i++){
        p.time=i/hz
        const t=6+p.time
        p.s=p.speed*p.time
        p.y=h(0,p.s)
        for(const rider of [clean,touch]){
          placeRider(rider.root,h,p)
          rider.update({...p,flagTouch:rider===touch?flag:null},i?1/hz:0,t)
        }
        touch.record(t)
        for(const key of ['pelvis','thigh-left','thigh-right',board?'snowboard':'ski-'+name]){
          const a=part(clean,key),b=part(touch,key)
          assert.ok(a.position.equals(b.position)&&a.quaternion.equals(b.quaternion))
        }
        if(!board){
          const pole=part(touch,'pole-'+name)
          const tip=pole.localToWorld(new Vector3(0,-1.149,0))
          assert.ok(pole.position.equals(part(touch,'glove-'+name).position))
          assert.ok(Math.abs(tip.y-h(tip.x,-tip.z)+.027)<.001)
        }
        if(i<=.2*hz||i===.6*hz)assert.ok(elbow(clean).equals(elbow(touch)))
        if(i===.3*hz){
          const delta=side*(elbow(clean).x-elbow(touch).x)
          const lean=side*(head(clean).x-head(touch).x)
          assert.ok(delta>.055&&delta<.14)
          assert.ok(lean>.022&&lean<.065)
          assert.ok(reference===undefined||Math.abs(delta-reference)<.001)
          reference=delta
          saved=elbow(touch).clone()
        }
      }
      assert.ok(touch.seek(p,6.3)&&saved.equals(elbow(touch)))
      assert.ok(touch.seek(p,6.6)&&elbow(clean).equals(elbow(touch)))
    }
  }
})

test('an obstacle overrides a flag brush and suppressed gestures do not restart after a hit or a grab',()=>{
  const clean=createRider(),touch=createRider()
  const elbow=r=>r.root.getObjectByName('sleeve-right').position
  const flag={time:4.5,side:1,speed:28,strength:1,kind:'flag',cloth:.6}
  for(const board of [false,true])for(const at of [.025,.5,.6,null]){
    const hit={at,side:-1,speed:28,strength:1,turn:0,slip:0,carve:0}
    for(let i=0;i<=54;i++){
      const time=i/60
      const collision=at!==null&&time>=at&&time<at+.525?hit:null
      const grab=at===null&&time<.59?1:0
      const p={time,board,collision,grab,fold:grab,air:grab,speed:28,tuck:1}
      clean.update(p,i?1/60:0,time+4)
      touch.update({...p,flagTouch:flag},i?1/60:0,time+4)
      const diff=elbow(clean).distanceTo(elbow(touch))
      if(at!==.6||time>=.72)assert.equal(diff,0)
      else if(time===at)assert.ok(diff>.035)
    }
  }
})

test('the leading snowboard elbow keeps its bend plane as a deflection takes over',()=>{
  const clean=createRider(),touch=createRider()
  const elbow=r=>r.root.getObjectByName('sleeve-left').position
  const flag={time:1,side:-1,speed:29,strength:1,kind:'gate',cloth:.32}
  const hit={at:1.05,side:-1,speed:29,strength:.88,turn:-1,slip:-.17,carve:-1}
  let previous
  for(let i=0;i<=143;i++){
    const time=i/120
    const p={time,board:true,tuck:.8,speed:29,turn:-1,slip:-.17,carve:-1,collision:time>=hit.at?hit:null}
    clean.update(p,1/120,time)
    touch.update({...p,flagTouch:flag},1/120,time)
    const delta=elbow(touch).clone().sub(elbow(clean))
    if(time>1.13)assert.ok(delta.distanceTo(previous)<.015)
    previous=delta
  }
})

test('a combined rotation leads with the shoulder, draws in the hands and spots the landing',()=>{
  const world={height:(x,s)=>-.29*s,center:()=>0,width:()=>80,gates:[],length:300}
  const active=createRider(),fixed=createRider()
  const get=(r,name)=>r.root.getObjectByName(name)
  const span=r=>get(r,'glove-left').position.distanceTo(get(r,'glove-right').position)
  const head=get(active,'helmet')
  const dt=1/120
  for(const board of [false,true])for(const pitch of [BACKFLIP,FRONTFLIP])for(const spin of [LEFT_SPIN,RIGHT_SPIN]){
    const run=createRun(world),frames=[]
    Object.assign(run.p,{board,idle:false,speed:23})
    for(let i=0;i<180;i++){
      run.step(dt,{tuck:true,tricks:i?0:pitch|spin})
      frames.push({...run.p})
      if(!run.p.flight)break
    }
    const end=frames.at(-1),landing=new Vector3(end.x,end.y,-end.s)
    function error(r){
      const eye=get(r,'helmet')
      return new Vector3(0,0,-1).transformDirection(eye.matrixWorld)
        .angleTo(landing.clone().sub(eye.getWorldPosition(new Vector3())))
    }
    let samples=0,gain=0,narrower=0,twist=0,previous
    for(const p of frames){
      for(const r of [fixed,active]){
        // Keep the identical banked rotation at the root. Compare only
        // the local joints against a rider holding the single-axis tuck.
        placeRider(r.root,world.height,p)
        r.update(r===fixed?{...p,cork:0}:p,dt,p.time)
        r.root.updateMatrixWorld()
      }
      if(previous)assert.ok(previous.angleTo(head.quaternion)<.119)
      previous=head.quaternion.clone()
      assert.ok(Math.abs(head.quaternion.w)>Math.cos(.58))
      if(Math.abs(p.cork)>.95){
        narrower=Math.max(narrower,span(fixed)-span(active))
        twist=Math.max(twist,get(fixed,'jacket').quaternion.angleTo(get(active,'jacket').quaternion))
      }
      if(p.cork&&p.touchdown-p.time<.49){
        gain+=error(fixed)-error(active)
        samples++
      }
    }
    assert.ok(narrower>.045&&twist>.08)
    assert.ok(samples>20&&gain/samples>.08)
  }
})

test('a rotating grab keeps the rail fixed under the glove through a rewind',()=>{
  const world={height:(x,s)=>-.29*s,center:()=>0,width:()=>80,gates:[],length:300}
  const rider=createRider(),part=name=>rider.root.getObjectByName(name)
  const hand=part('glove-right'),head=part('helmet')
  for(const board of [false,true]){
    const run=createRun(world)
    Object.assign(run.p,{board,idle:false,speed:23})
    const rail=part(board?'snowboard':'ski-right')
    const grip=board?new Vector3(.189,.022,.009):new Vector3(.124,.054,-.336)
    const wrist=()=>rail.worldToLocal(hand.getWorldPosition(new Vector3()))
    rider.clearHistory()
    let shot,count=0
    for(let i=0;i<180;i++){
      run.step(1/120,{tuck:true,tricks:i?0:BACKFLIP|RIGHT_SPIN|GRAB})
      const p=run.p
      placeRider(rider.root,world.height,p)
      rider.update(p,1/120,p.time)
      rider.record(p.time)
      if(p.grab===1&&p.cork){
        assert.ok(wrist().distanceTo(grip)<.001)
        if(++count===30)shot={time:p.time,q:head.quaternion.clone()}
      }
      if(!p.flight)break
    }
    assert.ok(shot&&rider.seek({board},shot.time))
    assert.ok(wrist().distanceTo(grip)<.001)
    assert.ok(head.quaternion.equals(shot.q))
  }
})

test('the rival checks either side above the snow, then turns the shoulders without steering the poles',()=>{
  const h=(x,s)=>.04*x-.29*s
  const [downhill,rider]=[0,1].map(()=>createRider(null,null,h,{rival:true}))
  const part=(r,k)=>r.root.getObjectByName(k)
  const chest=part(rider,'jacket'),head=part(rider,'helmet')
  for(const side of [-1,1])for(const hz of [30,120]){
    const p={x:0,boardYaw:0,air:0,jump:0,flight:0,sink:0,load:1,speed:24,tuck:1,carve:.31*side}
    rider.clearHistory()
    let saved
    for(let i=0;i<=hz;i++){
      const t=p.time=i/hz
      p.s=24*t
      p.y=h(0,p.s)
      const envelope=age=>side*Math.max(0,Math.min(1,4*age,4*(.84-age)))
      for(const r of [downhill,rider]){
        placeRider(r.root,h,p)
        r.update(r===rider?{...p,glance:envelope(t),shoulderCheck:envelope(t-.06)}:p,1/hz,t)
      }
      rider.record(t)
      for(const name of ['pelvis','ski-left','ski-right','glove-left','glove-right','pole-left','pole-right']){
        const a=part(rider,name),b=part(downhill,name)
        assert.ok(a.position.equals(b.position)&&a.quaternion.equals(b.quaternion))
      }
      const twist=chest.quaternion.angleTo(part(downhill,'jacket').quaternion)
      if(i===1){
        assert.ok(head.quaternion.angleTo(part(downhill,'helmet').quaternion)>.01)
        assert.ok(twist<1e-6)
      }
      if(t===.5){
        const aim=new Vector3(0,0,-1).applyQuaternion(head.quaternion).applyQuaternion(chest.quaternion)
        assert.ok(Math.abs(Math.atan2(aim.x,-aim.z)-side)<.01&&aim.y>.04)
        assert.ok(twist>.13&&twist<.24)
        saved=[head,chest,part(rider,'sleeve-left')].map(node=>[node,node.quaternion.clone()])
      }
    }
    assert.ok(head.quaternion.equals(part(downhill,'helmet').quaternion))
    assert.ok(rider.seek(p,.5))
    for(const [node,q] of saved)assert.ok(node.quaternion.equals(q))
  }
})

test('a side check cannot replace a player pose, a double push, a collision or an airborne grab',()=>{
  for(const rival of [false,true]){
    const r=createRider(null,null,null,{rival})
    const snapshot=p=>{
      r.update({time:0,speed:22,tuck:1,...p},0,0)
      return ['helmet','jacket','sleeve-right','glove-left'].map(k=>r.root.getObjectByName(k).quaternion.toArray())
    }
    const collision={at:0,side:1,strength:1,speed:22}
    for(const p of rival?[{board:true},{pole:.5},{collision,hit:.6},{air:1,flight:.4},{air:1,flight:.4,fold:1,grab:1}]:[{}]){
      assert.deepEqual(snapshot({...p,glance:1,shoulderCheck:1}),snapshot(p))
    }
  }
})
