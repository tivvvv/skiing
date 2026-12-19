import * as T from 'three'
import {smooth} from './world.js'

const {sin,cos,PI,atan2,hypot,abs}=Math
const ochre=0xbf8846,umber=0x563520,chestnut=0x764626,coffee=0x40271c
const primary=0x2f2828,ash=0x625651,ink=0x171417,amber=0xffbb2e

// Local -Z points along the beak. All lengths are in metres. Each rigid
// section is batched so every bird shares the same three vertex buffers.
function plumage(){
  const positions=[],colors=[],indices=[]
  const tint=new T.Color()
  function vertex(x,y,z,color,light=1){
    positions.push(x,y,z)
    tint.setHex(color)
    colors.push(tint.r*light,tint.g*light,tint.b*light)
  }
  function join(i,j){
    indices.push(i,i+1,j,i+1,j+1,j)
  }
  function shape(rows,n=14){
    let prev
    for(const [z,y,rx,ry,col,x=0] of rows){
      const start=positions.length/3
      for(let i=0;i<=n;i++){
        const t=2*PI*i/n
        vertex(x+rx*cos(t),y+ry*sin(t),z,col,.85+.24*sin(t))
        if(i&&prev!==undefined)join(prev+i-1,start+i-1)
      }
      prev=start
    }
  }
  function oval(x,y,z,rx,ry,rz,color){
    shape([-1.56,-1,-.52,0,.52,1,1.56].map(a=>[z+rz*sin(a),y,rx*cos(a),ry*cos(a),color,x]),9)
  }
  // Cambered vanes taper around a raised shaft. A darker narrow side
  // overlaps its neighbour like a shingle. The fingers separate at the tip.
  function plume(a,b,width,base,band,tip,arch=.009){
    const dx=b[0]-a[0],dz=b[2]-a[2],r=width/hypot(dx,dz)
    let prev
    for(const [t,w,col] of [[0,.39,base],[.32,.91,base],[.61,1,band],[.76,.94,band],[.96,.67,tip],[1,.23,tip]]){
      const start=positions.length/3
      const y=a[1]*(1-t)+b[1]*t+sin(t*PI)*arch
      for(let i=-1;i<=1;i++){
        const u=i*w*r
        vertex(a[0]+dx*t-dz*u,y+(i===0?.006:-.002)*w,a[2]+dz*t+dx*u,col,i===0?1.17:i===1?.97:.64)
        if(i>-1&&prev!==undefined)join(prev+i,start+i)
      }
      prev=start
    }
  }
  function batch(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setIndex(indices.slice())
    g.computeVertexNormals()
    g.computeBoundingSphere()
    positions.length=colors.length=indices.length=0
    return g
  }

  // Sloping forehead, heavy brow, a tawny nape and a deep keel.
  const profile=[[-.431,.055,.009,.023,coffee],[-.391,.072,.052,.051,umber],
    [-.34,.076,.064,.067,chestnut],[-.289,.07,.067,.069,ochre],
    [-.225,.034,.076,.083,chestnut],[-.165,.004,.099,.102,umber],
    [-.072,-.015,.121,.12,coffee],[.06,-.022,.112,.093,coffee],
    [.162,-.014,.085,.066,umber],[.265,.003,.054,.03,primary],[.311,0,.002,.002,ink]]
  shape(profile)
  // Contour feathers follow the changing section of the neck and breast.
  // Offset each successive row to break up the edges of the mantle.
  for(let row=2;row<=7;row++)for(let i=0;i<22;i++){
    const angle=PI*(i*2+row%2)/22
    const gold=row===2&&sin(angle)>.06
    const color=gold?ochre:row===3||row===2?chestnut:row===4?umber:coffee
    const fraction=.35+.54*(.5+.5*cos(i*4.3+row))
    const shade=.89+.11*sin(7.15*i+row)+.12*sin(angle)
    let prev
    for(const [k,t,h,w,light] of [[0,.35,0,.4,.63],[0,1,.004,1,.93],[1,fraction*.79,.005,.71,1.16],[1,fraction,.003,.08,.82]]){
      const a=profile[row+k],b=profile[row+k+1]
      const mix=j=>a[j]+t*(b[j]-a[j])
      const start=positions.length/3
      for(let j=-1;j<=1;j++){
        const u=angle+j*.16*w
        const r=h+(j?0:.002)*w
        vertex((mix(2)+r)*cos(u),mix(1)+(mix(3)+r)*sin(u),mix(0),color,shade*light*(j?.89:1.18))
        if(j>-1&&prev!==undefined)join(prev+j,start+j)
      }
      prev=start
    }
  }
  shape([[-.516,.013,.002,.002,ink],[-.52,.041,.011,.026,ink],
    [-.499,.061,.019,.023,primary],[-.467,.069,.029,.024,ash],
    [-.451,.065,.035,.027,primary],[-.442,.06,.036,.03,amber],
    [-.409,.061,.039,.029,amber],[-.384,.063,.023,.019,umber]],10)
  shape([[-.501,.04,.002,.002,ink],[-.456,.039,.024,.012,primary],[-.399,.042,.035,.017,ochre]],8)
  for(const side of [-1,1]){
    oval(side*.056,.083,-.367,.011,.013,.016,amber)
    oval(side*.062,.084,-.372,.007,.01,.009,ink)
    oval(side*.067,.09,-.376,.002,.002,.003,0xffffcf)
    oval(side*.05,.1,-.368,.016,.008,.035,chestnut)
    oval(side*.033,.074,-.434,.003,.004,.007,coffee)
    // Feathered leggings folded against the belly, feet tucked aft.
    const x=side*.067
    oval(x,-.076,.094,.049,.05,.112,chestnut)
    oval(x,-.103,.164,.022,.021,.064,ochre)
    for(let i=-1;i<=1;i++){
      const dx=x+.013*i
      shape([[.157,-.109,.009,.009,ochre,x],[.207,-.12,.007,.008,amber,dx],
        [.222,-.116,.006,.006,primary,dx],[.231,-.104,.004,.005,ink,dx],[.224,-.095,.001,.001,ink,dx]],6)
    }
  }
  for(let i=-6;i<=6;i++){
    const side=i/6
    plume([side*.05,.012,.153],[side*.157,-.01,.522-.052*side*side+.003*cos(5*i)],
      .025,umber,0x524544,primary,.013-.017*abs(side))
  }
  const body=batch()
  // Secondary feathers and overlapping rows of cinnamon coverts.
  for(let i=0;i<12;i++){
    const u=i/11,x=.053+.5*u
    plume([x,.011,-.175+.052*u],[x+.005+.05*u,.003,.212+.058*sin(u*PI)-.06*u+.005*cos(i*4)],
      .04,umber,i%3===1?0x554540:coffee,primary,.016)
  }
  for(let j=0;j<2;j++)for(let i=0;i<11;i++){
    const u=i/10,x=.032+.506*u
    plume([x,.026,-.191+.055*u],[x+.046,.023+j*.011,.113-.106*j+.019*sin(u*PI)-.055*u+.011*cos(9*i+j)],
      .046,coffee,i%3===1?chestnut:umber,j?chestnut:0x665145,.02+j*.012)
  }
  const inner=batch()
  // The primaries describe a rounded hand with the leading fingers
  // curved upwards. Shorter inner fingers close the trailing edge.
  const ends=[[.931,-.236],[1.07,-.21],[1.149,-.151],[1.18,-.057],[1.154,.039],
    [1.11,.132],[1.039,.201],[.974,.233],[.894,.248],[.806,.244],[.714,.235],[.641,.213]]
  for(const [i,[x,z]] of ends.entries()){
    const u=i/(ends.length-1)
    plume([.467+.133*sin(u*PI),.023,-.118+.187*u],
      [x,.02+.093*(1-u)**2,z],.038+.028*u,umber,i%3===1?0x47403c:0x39312e,ink,-.018)
  }
  for(let i=0;i<12;i++){
    const u=i/11
    plume([.465,.04,-.135+.11*u],[.923-.31*u,.034,-.188+.344*u],.042,
      umber,i%4?coffee:chestnut,ash,.016)
  }
  const outer=batch()
  inner.translate(-.065,-.02,.06)
  outer.translate(-.509,-.02,.06)
  return {body,inner,outer}
}

function eagle(g,mat){
  const root=new T.Mesh(g.body,mat)
  root.name='Golden eagle'
  const wings=[]
  for(const side of [-1,1]){
    const inner=new T.Mesh(g.inner,mat),hand=new T.Mesh(g.outer,mat)
    inner.scale.x=side
    inner.position.set(side*.065,.02,-.06)
    hand.position.x=.444
    root.add(inner)
    inner.add(hand)
    wings.push({side,inner,hand})
  }
  function pose(t,phase,bank){
    // Short bursts of wingbeats followed by longer, quiet glides. The
    // wrist trails the shoulder, flexing into the wind on the recovery.
    const beat=t*14.47+phase
    const burst=smooth((sin(t*.927+phase)-.634)/.353)
    const rise=.116+sin(t*2.53+phase)*.024+burst*(.117+.519*sin(beat))
    for(const {side,inner,hand} of wings){
      inner.rotation.z=side*rise-.058*bank
      hand.rotation.z=-.104+burst*(.377*sin(beat-1.17)-.13)
      hand.rotation.y=-.043-.123*burst*(1.+cos(beat))
    }
    root.position.y+=.039*burst*sin(beat+PI)
  }
  return {root,pose}
}

// Ground-relative oval flights. Time is absolute, so pausing or seeking
// through a pass changes neither its phase nor its banking direction.
// Station, lane, closest time, side, turn radius, reach, height, offset,
// size and angular rate. Nearby pairs share a rate to avoid convergence.
const routes=[
  [74,1,5.11,1,31,42,5.6,3,1,.382],
  [176,1,17,-1,22,32,6.8,15,.92,.382],
  [692,0,25,-1,42,55,29,-32],
  [1030,2,32,-1,43,65,27,14],
  [1325,1,44,1,41,67,18,5],
  [1680,2,48,1,45,61,31,6,.88],
  [1976,1,59.95,-1,27,26,6,5,1,.467],
  [1981,1,65.14,-1,33,29,6,7,.91,.467],
  [2396,1,76,-1,54,67,24,-15],
  [2815,0,91,-1,39,54,20,-7],
  [3200,2,95,1,57,64,31,5],
  [3630,1,112,-1,40,57,13,-5],
  [4210,2,131,-1,44,53,25,-8],
  [4500,0,129,1,47,57,26,-10],
  [4750,1,145,-1,42,53,16,6],
  [5220,2,147,-1,39,71,29,11],
  [5450,1,163,1,47,62,30,-10,1,.243],
  [5485,1,166,1,45,57,34,-9,.83,.243]
]

function orbit(world,[s,lane,start,side,r,d,height,offset,scale=1,pairedRate],index){
  const x=world.trails(s)[lane]+offset
  const grade=Math.min(.25,Math.max(.06,(world.height(x,s-d)-world.height(x,s+d))/(2*d)))
  const rate=pairedRate??(13.8+1.4*sin(7*index))/Math.sqrt(r*d)
  const phase=index*3.482
  let y=world.height(x,s)+height
  const lift=angle=>9*(1-cos(angle))-grade*d*sin(angle)+.51*sin(3*angle+phase)
  // Fit the entire circuit to the relief, retaining the smooth tangent
  // of a glide instead of bobbing over individual moguls.
  for(let k=0;k<96;k++){
    const a=k*PI/48
    const ground=world.height(x+side*r*(1-cos(a)),s+d*sin(a))
    y=Math.max(y,ground+5.3-lift(a))
  }
  return {x,s,d,scale,phase,locate(root,pose,t){
    const a=(t-start)*rate,c=cos(a),b=sin(a)
    const vx=side*r*b*rate,vs=d*c*rate,speed=hypot(vx,vs)
    const climb=(9*b-grade*d*c+1.53*cos(3*a+phase))*rate
    const bank=-atan2(side*r*d*rate**3,9.81*speed)
    root.position.set(x+side*r*(1-c),y+lift(a),-s-d*b)
    root.rotation.set(atan2(climb,speed),-atan2(vx,vs),bank,'YXZ')
    pose(t,phase,bank)
  }}
}

export function eagles(scene,world){
  if(!world.explore)return {update(){},dispose(){}}
  const g=plumage(),mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  const flights=routes.map((route,i)=>orbit(world,route,i))
  const pool=[]
  function update(p,t,weather){
    let n=0
    if(weather!==3)for(const [i,path] of flights.entries()){
      if(abs(p.s-path.s)>path.d+286||weather===2&&i%3)continue
      const bird=pool[n]??=eagle(g,mat)
      const {root}=bird
      path.locate(root,bird.pose,t)
      const dist=hypot(p.x-root.position.x,p.s+root.position.z,p.y-root.position.y)
      const weight=1-smooth((dist-155)/131)
      if(weight<=0)continue
      if(!root.parent)scene.add(root)
      root.visible=true
      root.scale.setScalar(path.scale*weight)
      const near=dist<69
      if(root.castShadow!==near)root.traverse(mesh=>{mesh.castShadow=near})
      n++
    }
    for(let i=n;i<pool.length;i++)pool[i].root.visible=false
  }
  function dispose(){
    for(const bird of pool)bird.root.removeFromParent()
    for(const geo of Object.values(g))geo.dispose()
    mat.dispose()
  }
  return {update,dispose}
}
