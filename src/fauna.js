import {Color,Group} from 'three'
import {bodyMesh} from './faunamesh.js'

const {sin,cos,abs,PI,acos,hypot,atan2,min,max}=Math
const black=0x271d1d,hoof=0x30272b,cream=0xf2e2c3,white=0xf8efe1
const tau=2*PI
const mix=(a,b,t)=>a+(b-a)*t
function ease(t){
  t=min(1,max(0,t))
  return t*t*(3-2*t)
}

function antlers(m,head,x,y,z){
  const horn=0x84583c,tip=0xebd4a4
  for(const side of [-1,1]){
    const branch=(...points)=>{
      const rows=points.map(([u,v,d,r])=>[x+u*side,y+v,z+d,r])
      m.shape(head,rows,(i,s)=>i===points.length-1?tip:s<-.45?0x69462f:horn,7)
    }
    branch([.061,.086,.001,.048],[.116,.203,.009,.045],[.199,.322,.084,.038],
      [.302,.399,.228,.033],[.351,.479,.341,.027],[.326,.593,.435,.019],[.27,.71,.456,.003])
    branch([.123,.21,.017,.031],[.158,.283,-.092,.026],[.166,.37,-.175,.018],[.145,.447,-.192,.002])
    branch([.202,.32,.085,.026],[.253,.419,.037,.022],[.26,.554,.028,.015],[.234,.64,.066,.002])
    branch([.301,.407,.218,.024],[.35,.518,.183,.019],[.368,.664,.201,.003])
    branch([.343,.478,.338,.022],[.426,.558,.401,.019],[.443,.673,.428,.004])
    branch([.326,.593,.428,.017],[.361,.637,.494,.014],[.352,.712,.549,.003])
  }
}

function horns(m,head,y,z){
  for(const side of [-1,1]){
    const rows=[]
    for(let i=0;i<=31;i++){
      const t=i/31,phi=t*2.61-.23
      const radius=(.087-.082*t)*((i%2&&t<.84)?1.11:.94)
      rows.push([side*(.077+.18*t),y+.187+.527*sin(phi),z+.509-.527*cos(phi),radius*.72,radius])
    }
    m.shape(head,rows,(i,s)=>i===31?0xc8ab84:i%2&&s>.05?0x886245:0x513d32,9)
  }
}

function portrait(m,head,coat,kind){
  const [x,y,z]=head.point,{fur,shadow,light}=coat
  const fox=kind==='fox',goat=kind==='ibex'
  const muzzle=fox?.415:goat?.355:.39
  const drop=fox?.057:goat?.123:.147
  const width=fox?.173:.14
  const nose=fox?.046:.078
  m.shape(head,[
    [0,y,z+.122,.056,.074],[0,y+.018,z+.063,width*.81,.135],
    [0,y,z-.018,width,.161],[0,y-.011,z-.101,width*.96,.147],
    [0,y-drop*.46,z-muzzle*.54,width*.72,fox?.092:.113],
    [0,y-drop*.81,z-muzzle*.79,nose*1.21,fox?.059:.087],
    [0,y-drop,z-muzzle*.97,nose,.053]
  ],(i,s,c)=>{
    if(i>=4&&s>.13)return cream
    if(s>.39)return fox?white:light
    if(goat&&i>=3&&abs(c)<.53)return shadow
    if(i>=4&&s<-.1)return goat?shadow:fur
    return fur
  },14)
  m.oval(head,x,y-drop+.015,z-muzzle,nose,.056,fox?.048:.055,black)
  m.oval(head,x,y-drop-.044,z-muzzle+.069,nose*.85,.031,.086,cream)
  const ears=[]
  const eyes=m.joint('Lids',[0,y+.021,z-.123],head)
  for(const side of [-1,1]){
    const eye=side*width*.808
    m.oval(head,eye,y+.03,z-.117,.024,.031,.047,fox?shadow:goat?0xbb9269:light)
    m.oval(eyes,eye+side*.008,y+.021,z-.123,.024,.023,.037,0x180f0e)
    m.oval(eyes,eye+side*.028,y+.029,z-.141,.005,.006,.006,white,5)
    if(fox){
      m.shape(head,[[side*.117,y-.089,z+.116,.019],[side*.14,y-.046,z+.014,.054,.078],
        [side*.114,y-.043,z-.129,.041,.053],[side*.057,y-.064,z-.247,.022,.021]],white,8)
    }
    const base=[side*.086,y+.087,z+.024]
    const ear=m.joint('Ear '+side,base,head)
    ears.push(ear.bone)
    const length=fox?.234:kind==='doe'?.256:.186
    const spread=fox?.095:kind==='doe'?.225:.194
    const e=(t,w,d)=>[base[0]+side*spread*t,base[1]+length*t,base[2]+t*(fox?.018:.089),w,d*1.25]
    m.shape(ear,[e(0,.046,.035),e(.35,.079,.039),e(.67,.058,.032),e(.9,.029,.012),e(1,.005,.006)],
      (i,s)=>i>=3&&fox?black:s>.65?(fox?0xda9775:0xe5c499):fox?shadow:fur,10)
  }
  if(kind==='stag')antlers(m,head,x,y,z)
  if(goat){
    horns(m,head,y,z)
    for(const side of [-1,0,1]){
      const x=side*.027,h=.047*abs(side)
      m.shape(head,[[x,y-.14,z-.216,.037,.059],[x,y-.228,z-.204,.035,.052],
        [x*.81,y-.316+h,z-.193,.024,.028],[x*.64,y-.376+h,z-.176+.038*side,.003]],
      side?0x442f23:black,7)
    }
  }
  return {ears,eyes}
}

function coatFor(kind,variant){
  const palette={
    stag:[0xac6331,0x573421,0xe4bf8b],
    doe:[0xbc743e,0x764529,0xf0d7b1],
    ibex:[0x986c4d,0x503728,0xe9c896],
    fox:[0xcf561b,0x7b2e19,0xffbb70]
  }
  const [fur,shadow,light]=palette[kind]
  return {fur:new Color(fur).multiplyScalar(1+.13*sin(variant*3.45)),shadow,light}
}

function trunk(m,kind,coat){
  const fox=kind==='fox',goat=kind==='ibex',doe=kind==='doe'
  const {fur,shadow,light}=coat
  const H=fox?.76:goat?.86:1
  const width=fox?.174:goat?.241:doe?.195:.219
  const body=m.joint('Breastbone',[0,H,0])
  const neck=m.joint('Withers',[0,H+.12,-.404],body)
  const head=m.joint('Nape',[0,H+(fox?.35:goat?.432:.601),fox?-.758:goat?-.667:-.708],neck)
  const toNeck=f=>[body,neck,f],toHead=f=>[neck,head,f]
  const color=new Color(),base=new Color()
  const chest=fox?.84:goat?1.07:1
  m.shape(body,[
    [0,H-.033,-.622,.055,.083,toNeck(.31)],
    [0,H-.004,-.562,width*.83,.242*chest,toNeck(.18)],
    [0,H+.011,-.411,width*1.01,.314*chest],
    [0,H-.007,-.246,width*1.13,.306*chest],
    [0,H-.016,-.081,width*1.17,.299*chest],
    [0,H+.006,.122,width*1.09,.274*chest],
    [0,H+.04,.258,width*.89,.218*chest],
    [0,H+.033,.423,width,.257*chest],
    [0,H+.024,.554,width*.96,.241*chest],
    [0,H+.003,.657,width*.73,.198*chest],
    [0,H+.021,.714,width*.37,.109]
  ],(i,s,c,j)=>{
    if(i>=9&&s<.55&&!fox)return i===10?cream:light
    if(s<-.59)return s<-.9||fox?cream:light
    const tint=kind==='stag'&&i<4?.73*(1-i/4):goat&&s>.4?.29:.04
    base.copy(fur).lerp(color.set(shadow),s>.88?max(.32,tint):tint)
    return base.multiplyScalar(.96+.081*sin(i*25+j*11))
  },14,true)
  const end=head.point
  const r=fox?.156:kind==='stag'?.168:.142
  const mane=[.04,.29,.64,.87,.82,.72]
  m.shape(neck,[
    [0,H-.09,-.36,width*.9,.207,toNeck(.13)],
    [0,H+.088,-.431,width,.244,toNeck(.37)],
    [0,H+.194,-.494,r*1.21,.224,toNeck(.72)],
    [0,H+(end[1]-H)*.74,mix(-.404,end[2],.73),r,.182],
    [0,end[1]-.047,end[2]+.054,r*.86,.144,toHead(.47)],
    [0,end[1]+.043,end[2]-.025,.087,.089,head]
  ],(i,s)=>{
    if(fox)return s>.55&&i>=1?white:fur
    if(s>.53&&i===4)return light
    return base.copy(fur).lerp(color.set(shadow),kind==='stag'?mane[i]:s>.65?.57:.05)
  },12)
  if(kind==='stag'||fox){
    for(let i=-1;i<=1;i++){
      const x=i*.058
      m.shape(neck,[[x,H+.252,-.56,.066,.069,toNeck(.85)],
        [x,H+.099,-.61,.056,.074,toNeck(.49)],
        [x,H-.04+.034*abs(i),-.61,.042,.055,toNeck(.17)],
        [x,H-.129+.051*abs(i),-.597,.006,.008,body]],fox?cream:0x71412b,7)
    }
  }
  const {ears,eyes}=portrait(m,head,coat,kind)
  const tail=m.joint('Tail',[0,H+.11,.625],body)
  const plume=m.joint('Brush',[0,H-.09,fox?1.325:.756],tail)
  if(fox){
    m.shape(tail,[
      [0,H+.11,.572,.074],[0,H+.094,.715,.093],
      [0,H+.034,.951,.133],[0,H-.064,1.222,.161,.17,[tail,plume,.27]],
      [0,H-.112,1.443,.186,.174,[tail,plume,.77]],
      [0,H-.139,1.653,.164,.162,plume],
      [0,H-.125,1.854,.134,.126,plume],[0,H-.092,2.034,.089,.088,plume],
      [0,H-.047,2.207,.019,.014,plume]
    ],(i,s)=>i>=6?cream:s<-.47?shadow:fur,11)
  }else{
    m.shape(tail,[
      [0,H+.117,.584,.063],[0,H+.108,.698,.081],[0,H+.044,.755,.078],
      [0,H-.048,.764,.067],[0,H-.136,.735,.019]
    ],(i,s)=>goat?shadow:i>2||s<.1?cream:fur,9)
  }
  return {body,neck,head,tail,plume,ears,eyes,H,width}
}

function limb(m,anatomy,coat,kind,front,side){
  const {body,H,width}=anatomy,{fur,shadow,light}=coat
  const fox=kind==='fox',ibex=kind==='ibex'
  const x=side*width*(front?.544:.714)
  const z=front?-.416:.46
  const sign=front?1:-1
  const toe=fox?.065:.082,thickness=ibex?1.19:fox?.93:1
  const A=[x,H,z],B=[x,H*.73,z+sign*(front?.104:.186)]
  const C=[x,H*.362,z+(front?.012:.073)]
  const D=[x,toe,z-(front?.016:.026)]
  const label=(front?'Fore ':'Hind ')+side
  const upper=m.joint(label+' upper',A,body)
  const lower=m.joint(label+' lower',B,upper)
  const shank=m.joint(label+' cannon',C,lower)
  const foot=m.joint(label+' foot',D,shank)
  const broad=front?.148:.195
  const between=(a,b,k,w,d,skin)=>[x,mix(a[1],b[1],k),mix(a[2],b[2],k),w*thickness,d,skin]
  m.shape(upper,[
    [x,H+.16,z,.07,.098,[body,upper,.23]],
    [x,H+.055,z,.099,broad,[body,upper,.48]],
    between(A,B,.37,.114,broad,[body,upper,.73]),
    between(A,B,.65,.098,broad*.78,upper),
    between(A,B,.82,.086,.112,upper),
    between(A,B,1,.072,.085,[upper,lower,.5]),
    between(B,C,.25,.062,.071,lower),
    between(B,C,.68,.043,.047,lower),
    between(B,C,1,.05,.062,[lower,shank,.5]),
    between(C,D,.25,.035,.04,shank),
    between(C,D,.78,.028,.033,shank),
    between(C,D,1,.045,.053,[shank,foot,.5])
  ],(i,s)=>{
    if(fox&&i>=6)return black
    if(ibex&&i>=5)return shadow
    if(s<-.36&&i>=5)return light
    return i>7?shadow:fur
  },9)
  const Z=D[2]
  if(fox)m.shape(foot,[[x,.103,Z,.038,.048],[x,.077,Z-.019,.051,.072],
    [x,.055,Z-.049,.061,.093],[x,.024,Z-.055,.063,.098],
    [x,0,Z-.047,.057,.084]],black,9,'down')
  else for(const half of [-1,1]){
    const X=x+half*.023*thickness
    m.shape(foot,[[X,.105,Z+.01,.021,.037],[X,.058,Z-.015,.035,.061],
      [X,.019,Z-.038,.033,.079],[X,0,Z-.041,.032,.074]],hoof,7,'down')
  }
  const length=(a,b)=>hypot(a[1]-b[1],a[2]-b[2])
  const angle=(a,b)=>atan2(b[2]-a[2],a[1]-b[1])
  const L=length(A,B),M=length(B,C),N=length(C,D)
  const alpha=angle(A,B),beta=angle(B,C),gamma=angle(C,D)
  const phase=side<0?0:.5
  function solve(lift,pitch,walk,run,step,gallop){
    const w=step-tau*(phase+(front?0:.49))
    const g=gallop-tau*((side<0?-.044:.044)+(front?.469:0))
    const arch=walk*ease((.22-cos(w))/.97)
    const tuck=run*ease((.66-cos(g))/1.59)
    // Shorten the gathered half of the stride. A full forward reach
    // on the hind pair would drive both hocks through the front legs.
    const reach=(front?.699:.753)*sin(g)
    const stride=walk*.232*sin(w)+run*(sign*reach>0?.318*Math.tanh(reach/.318):reach)
    const peak=(arch*.122+tuck*(front?.38:.345))*H
    // Solve in the uncompensated ground frame. The shin angle follows
    // the stride while the hock folds the other way from the wrist.
    const dy=H+lift-z*sin(pitch)-toe-peak
    const dz=D[2]-z*cos(pitch)+stride
    const q=gamma+atan2(stride,dy)*.92+sign*(.54*arch+.91*tuck)
    const a=dy-N*cos(q),b=dz-N*sin(q)
    const raw=hypot(a,b),limit=L+M-.0007
    const soft=.018+(.041+(1-H)*.18)*run
    const d=max(abs(L-M)+.002,raw<limit-soft?raw:limit-max(0,limit+soft-raw)**2/(4*soft))
    const theta=atan2(b,a)
    const first=theta+sign*acos((L*L+d*d-M*M)/(2*L*d))
    const second=theta-sign*acos((M*M+d*d-L*L)/(2*M*d))
    upper.bone.rotation.x=alpha-first-pitch
    upper.bone.rotation.z=front?0:side*.083*tuck
    lower.bone.rotation.x=beta-second-alpha+first
    shank.bone.rotation.x=gamma-q-beta+second
    foot.bone.rotation.x=q-gamma-.61*tuck-.29*arch
  }
  return solve
}

// The lead animal has no phase shift. The portrait lens can wait for
// open eyes on that same clock without building another skeleton.
export function blink(cycle){
  const phase=sin(cycle*1.51+.37*sin(cycle*2.53))
  return ease((phase-.993)/.006)
}

export function animal(kind,variant=0){
  const root=new Group(),m=bodyMesh(),coat=coatFor(kind,variant)
  const a=trunk(m,kind,coat),legs=[]
  for(const fore of [true,false])for(const side of [-1,1])legs.push(limb(m,a,coat,kind,fore,side))
  const fox=kind==='fox',ibex=kind==='ibex'
  const size={stag:1,doe:.84,ibex:.824,fox:.36}[kind]*(1+.032*sin(variant*1.94))
  const mesh=m.finish(size)
  mesh.name=kind
  root.add(mesh)
  const shift=variant*2.013
  function pose(t,speed=0,alert=0){
    // Frequencies are independent of instantaneous speed. A change of
    // pace crossfades the strides, retaining the phase on a replay seek.
    const cycle=t*(1+.026*sin(shift))+shift
    const run=ease((speed-.84)/(fox?3.6:5.5))
    const walk=ease(speed/1.35)*(1-run)
    const still=1-run-walk
    const step=cycle*tau*(fox?1.63:1.018),gallop=cycle*tau*(fox?2.76:ibex?2.06:1.87)
    const push=sin(gallop)
    const breath=sin(cycle*2.87)
    const pitch=run*.133*cos(gallop)+walk*.024*cos(2*step)+still*.007*breath
    const lift=run*(.219*max(0,push)**2-.08)+walk*(.016*sin(step*2)-.025)+still*.007*breath
    a.body.bone.position.y=a.H+lift
    a.body.bone.rotation.x=pitch
    for(const solve of legs)solve(lift,pitch,walk,run,step,gallop)
    const look=.22*sin(.94*cycle)+.084*sin(1.41*cycle)
    const dip=still*(1-alert)*ease((sin(.79*cycle)-.31)/.68)
    const yaw=look*(1-.82*run)+alert*(.26+.14*sin(shift))
    a.neck.bone.rotation.set(-.069+.052*breath-.49*dip+.126*alert-.386*run+.032*walk*sin(step),
      yaw*.37,0,'YXZ')
    a.head.bone.rotation.set(-.063+.059*sin(cycle*2)-.34*dip+.18*run-.53*pitch,
      yaw*.77,.054*sin(cycle*1.7),'YXZ')
    a.eyes.bone.scale.y=1-.94*blink(cycle)
    for(let i=0;i<2;i++){
      const ear=a.ears[i],sign=i===0?-1:1
      const flick=ease((sin(cycle*5.83+sign*1.7)-.86)/.14)
      ear.rotation.set(.13*flick+.24*run-.16*alert,.37*sign*flick,-sign*.21*alert)
    }
    a.tail.bone.rotation.set(fox?.38*still-.097*alert-.125*push*run:-.048-.64*run-.22*alert,
      .15*sin(cycle*2.24)+.084*run*sin(gallop),0)
    a.plume.bone.rotation.set(-.18*still+.14*run*cos(gallop),.18*sin(cycle*2.83),0)
  }
  pose(0)
  return {root,pose}
}
