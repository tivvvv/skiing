import {Box3,Vector3} from 'three'
import {mountainWind} from './wind.js'
import {random} from './world.js'

// Centres of opaque snow pockets in the three branchMap tiles. The two
// hex digits are row and column on a 16 x 16 grid in card UV space.
// Both sides of the drooping fan use these UVs, irrespective of the bend.
const pockets=[
  [0x86,0x88,0x8c,0x9d,0x99,0xa8,0xb9],
  [0x33,0x35,0x46,0x48,0x4a,0x52,0x54,0x57,0x5b,0x61,0x63,0x66,0x68,
    0x6a,0x6d,0x73,0x7c,0x82,0x8b,0x8d,0x94,0x97,0x9c,0xa3,0xa6,0xa9,0xb5,0xb8,0xc9,0xd7],
  [0x24,0x26,0x32,0x37,0x44,0x46,0x48,0x4a,0x51,0x53,0x55,0x59,0x5c,
    0x62,0x64,0x67,0x6b,0x6d,0x70,0x73,0x76,0x79,0x7c,0x84,0x87,0x8a,0x8d,
    0x92,0x95,0x98,0x9b,0xa3,0xa6,0xa9,0xac,0xb5,0xb8,0xc3]
]

// Interpolate the actual bent cards once per model, never per tree.
// No texture readback or expansion of the instanced forest is needed.
const cache=new WeakMap()
function snowCaps(g){
  if(cache.has(g))return cache.get(g)
  const {position,uv}=g.attributes,index=g.index.array
  const points=[]
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2]
    const u=uv.getX(a),v=uv.getY(a),col=Math.floor(2*u),row=Math.floor(2*v)
    const tile=pockets[col+2*(1-row)]
    if(!tile)continue
    const bu=uv.getX(b)-u,bv=uv.getY(b)-v,cu=uv.getX(c)-u,cv=uv.getY(c)-v
    const area=bu*cv-bv*cu
    for(const cell of tile){
      // Match the inset UV rectangle used by crown() inside each tile.
      const du=.5*col+.006+.488*((cell&15)+.5)/16-u
      const dv=.5*row+.006+.488*((cell>>4)+.5)/16-v
      const B=(du*cv-dv*cu)/area,C=(dv*bu-du*bv)/area,A=1-B-C
      if(A<0||B<0||C<0)continue
      points.push(new Vector3(
        A*position.getX(a)+B*position.getX(b)+C*position.getX(c),
        A*position.getY(a)+B*position.getY(b)+C*position.getY(c),
        A*position.getZ(a)+B*position.getZ(b)+C*position.getZ(c)))
    }
  }
  points.sort((a,b)=>a.y-b.y)
  const samples=new Float32Array(points.length*3)
  for(let i=0;i<points.length;i++)points[i].toArray(samples,i*3)
  cache.set(g,samples)
  return samples
}

// Loose powder leaves exposed tips in a gust. The release schedule is
// tied to the tree, so entering a grove halfway through a gust, seeking
// and changing cameras all reveal the same cloud at the same age.
export function windPockets({trees,models}){
  const caps=models.map(snowCaps),wind={},point=new Vector3()
  const known=new WeakMap(),active=[]
  function pocket(tree,seed){
    const points=caps[tree.variant],rnd=random(seed)
    const target=4.8+3.2*rnd()
    let score=-Infinity,index=-1
    for(let i=0;i<60;i++){
      const offset=3*Math.floor(rnd()*points.length/3)
      point.fromArray(points,offset)
      const error=point.y-target
      if(Math.abs(error)>1.1)continue
      point.applyMatrix4(tree.matrix)
      const reach=(point.x-tree.x)*wind.x+(point.z+tree.s)*wind.z-error*error
      if(reach>score){score=reach;index=offset}
    }
    if(index>=0)return new Vector3().fromArray(points,index).applyMatrix4(tree.matrix)
  }
  return (p,t,lifetime)=>{
    active.length=0
    if(!p)return active
    let lo=0,hi=trees.length
    while(lo<hi){
      const mid=(lo+hi)>>1
      if(trees[mid].s<p.s-36)lo=mid+1
      else hi=mid
    }
    for(let i=lo;i<trees.length;i++){
      const tree=trees[i],{x,s,matrix}=tree
      if(s>p.s+36)break
      if(matrix.elements[5]<.52||(x-p.x)**2+(s-p.s)**2>36**2)continue
      // Vary both spacing and offset so adjacent crowns never shed in rows.
      const period=4.25+(i*.382%1)*1.5,phase=.75487766*i
      const cycle=Math.floor(t/period+phase),time=(cycle-phase)*period
      if(t-time>=lifetime)continue
      let event=known.get(tree)
      if(!event||event.time!==time||event.weather!==p.weather){
        mountainWind(time,p.weather,x,s,wind)
        const seed=Math.imul(i+1,0x45d9f3b)^cycle
        const tip=wind.power>.4&&pocket(tree,seed)
        event={time,weather:p.weather,seed,tip,dx:wind.x,dz:wind.z,strength:wind.power}
        known.set(tree,event)
      }
      if(event.tip)active.push(event)
    }
    return active
  }
}

// Small overlapping probes follow the articulated meshes. In particular
// the hands can pass above a low fir while one ski sweeps a lower branch.
function sweep(root){
  const joints=[]
  root.traverse(part=>{
    function add(y,r,z=0,x=0){
      joints.push({part,local:new Vector3(x,y,z),start:new Vector3(),end:new Vector3(),
        delta:new Vector3(),radius:r+.027,inverse:0,active:false})
    }
    switch(part.name.split('-')[0]){
      case 'helmet':add(.105,.154);break
      case 'jacket':add(.06,.193);add(.26,.19);add(.44,.19);add(.33,.12,.14);break
      case 'sleeve':add(.03,.099);add(.17,.101);add(.31,.098);break
      case 'forearm':add(.085,.071);add(.19,.08);add(.298,.074);break
      case 'glove':add(0,.064);break
      case 'thigh':case 'shin':add(.06,.095);add(.218,.1);add(.38,.094);break
      case 'ski':
        add(.13,.113)
        for(let i=-8;i<=6;i++)add(i===-8?.097:.025,.057,i*.12)
        break
      case 'snowboard':
        for(let i=-6;i<=6;i++)for(const side of [-1,1])add(Math.abs(i)===6?.074:.018,.079,i*.13,side*.07)
        break
    }
  })
  const bounds=new Box3()
  function update(tracked,x,y,s){
    root.updateMatrixWorld(true)
    bounds.makeEmpty()
    for(const joint of joints){
      const {part,start,end,delta,local}=joint
      const previous=tracked&&joint.active
      joint.active=part.visible
      if(!joint.active)continue
      start.copy(end)
      end.copy(local).applyMatrix4(part.matrixWorld)
      if(!previous)start.set(end.x-x,end.y-y,end.z+s)
      bounds.expandByPoint(start).expandByPoint(end)
      delta.subVectors(end,start)
      joint.inverse=1/Math.max(1e-12,delta.lengthSq())
    }
    bounds.expandByScalar(.22)
  }
  function touching(q){
    for(const joint of joints){
      if(!joint.active)continue
      const {start,delta,inverse,radius}=joint
      const x=q.x-start.x,y=q.y-start.y,z=q.z-start.z
      const t=Math.max(0,Math.min(1,(x*delta.x+y*delta.y+z*delta.z)*inverse))
      if((x-t*delta.x)**2+(y-t*delta.y)**2+(z-t*delta.z)**2<radius*radius)return true
    }
    return false
  }
  function brush(points,matrix,world,q){
    const e=matrix.elements
    for(let i=0;i<points.length;i+=3){
      const y=e[13]+e[5]*points[i+1]
      if(y>bounds.max.y)break
      if(y<bounds.min.y)continue
      q.fromArray(points,i).applyMatrix4(matrix)
      if(bounds.containsPoint(q)&&touching(q)&&q.y>world.height(q.x,-q.z)+.065)return true
    }
    return false
  }
  return {update,brush}
}

// Seek separated pockets on the same bough and its neighbours. A low
// ski touch can shake the snow just above the ski, not the buried tips.
function sources(points,matrix,world,at,hit){
  const q=new Vector3(),result=[]
  const spread=hit?1.3:.78
  const focus=at.clone()
  if(!hit)focus.y=Math.max(focus.y,world.height(at.x,-at.z)+.91)
  for(const [x,y,z] of [[0,0,0],[.3,.36,-.33],[-.38,.66,.16],[.03,1.01,.34],[.42,.71,.17]]){
    let best=hit&&!result.length?Infinity:spread**2*1.4,chosen=-1
    for(let i=0;i<points.length;i+=3){
      q.fromArray(points,i).applyMatrix4(matrix)
      const dy=q.y-focus.y-y*spread
      if(dy*dy>best){
        if(dy>0)break
        continue
      }
      const d=(q.x-focus.x-x*spread)**2+dy*dy+(q.z-focus.z-z*spread)**2
      if(d>=best||result.some(p=>q.distanceToSquared(p)<.24**2))continue
      if(q.y-world.height(q.x,-q.z)<.55)continue
      chosen=i
      best=d
    }
    if(chosen<0)continue
    const cap=new Vector3().fromArray(points,chosen).applyMatrix4(matrix)
    result.push(cap)
    if(result.length===1)focus.copy(cap)
  }
  return result
}

function distanceToStep(x,s,dx,dz,length){
  const u=Math.min(0,Math.max(-length,x*dx-s*dz))
  return Math.hypot(x-u*dx,s+u*dz)
}

// One live sweep per rider. Replay only needs the emitted snapshots.
export function branchContacts(trees,models,world){
  const used=new Map(),q=new Vector3(),capsByVariant=models.map(snowCaps)
  let first=0,lastX,lastS,lastY,lastT,lastCollision,lastSpeed,recoveries,rig,body,tracked=false
  function reset(){
    used.clear()
    first=0
    lastT=undefined
    tracked=false
  }
  function sample(p,root,t,emit){
    if(!p||!root||p.idle||p.done||!Number.isFinite(t+p.x+p.s+p.y))return reset()
    if(t===lastT)return
    const dt=t-lastT,x=p.x-lastX,s=p.s-lastS,y=p.y-lastY
    const length=Math.hypot(x,s)
    if(!(dt>0&&dt<=.1)||p.recoveries!==recoveries||root!==rig||s<-.1||
      length>dt*46+.4||Math.abs(y)>dt*50+.4)reset()
    const moving=lastT!==undefined&&length>.0001
    // The physical trunk has the same coordinates as its instance.
    // A nearby mast or a second trunk must not dislodge this tree's snow.
    const impact=p.collision?.kind==='tree'&&p.collision!==lastCollision?p.collision:null
    const speed=Math.min(1,Math.max(0,p.speed||0,lastSpeed||0)/33)
    lastT=t;lastX=p.x;lastS=p.s;lastY=p.y
    lastCollision=p.collision;lastSpeed=p.speed;recoveries=p.recoveries
    if(root!==rig){rig=root;body=undefined}
    if(!moving){tracked=false;return}

    // The layout is sorted by station. Even the largest tree is under
    // 5 m in radius. Include a spare frame of travel to prime the sweep.
    const dx=x/length,dz=-s/length
    let ready=false
    while(first<trees.length&&trees[first].s<p.s-12)used.delete(trees[first++])
    for(let i=first;i<trees.length;i++){
      const tree=trees[i],along=tree.s-p.s,across=tree.x-p.x
      if(along>12)break
      if(Math.abs(across)>12)continue
      const matrix=tree.matrix,e=matrix.elements
      const width=Math.hypot(e[0],e[2]),radius=width*2.7+10*Math.abs(e[4])
      const distance=distanceToStep(across,along,dx,dz,length)
      if(distance>radius+2.1+dt*45||p.y>e[13]+10.3*e[5]+2.1+Math.abs(y))continue
      if(!ready){
        body??=sweep(root)
        body.update(tracked,x,y,s)
        ready=true
      }
      if(distance>radius+2.1)continue
      // Allow one brush followed by one stronger trunk impulse.
      const hit=!!impact&&tree.x===impact.x&&tree.s===impact.s
      if(used.has(tree)&&(!hit||used.get(tree)))continue
      const points=capsByVariant[tree.variant]
      const vx=hit?Math.sin(impact.yaw):dx,vz=hit?-Math.cos(impact.yaw):dz
      if(hit)q.set(tree.x-.65*vx,p.y+1.83,-tree.s-.65*vz)
      else if(!body.brush(points,matrix,world,q))continue
      const caps=sources(points,matrix,world,q,hit)
      if(!caps.length)continue
      used.set(tree,hit)
      const seed=(Math.imul(i+1,0x45d9f3b)^world.seed^(hit?0x69a3:0))>>>0
      emit({tree,time:t,x:caps[0].x,y:caps[0].y,z:caps[0].z,dx:vx,dz:vz,
        strength:hit?1-.78*Math.exp(-4.6*impact.strength):.4+.25*speed,hit,seed,sources:caps})
    }
    tracked=ready
  }
  return {sample,reset}
}
