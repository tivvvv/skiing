import {BufferGeometry,Color,Float32BufferAttribute,Mesh,Vector3} from 'three'

export const postOffset=15.36
const alloy=0xc0d0d9,steel=0x758fa5,graphite=0x344c65,navy=0x172b42
const hot=0xff491d,red=0xd62b13,tape=0xfafcfe,snow=0xeaf4ff

// The banner, clocks and luminaires move or change independently. Keep all
// permanent members in one indexed mesh in the banked finish frame.
export function buildGantry(group,material){
  const positions=[],normals=[],colors=[],indices=[]
  const color=new Color()
  function vertex(point,normal,tint,light=1){
    positions.push(...point)
    normals.push(...normal)
    color.setHex(tint).multiplyScalar(light).toArray(colors,colors.length)
  }
  function quad(a,b,c,d){
    indices.push(a,b,c,c,d,a)
  }
  function panel(a,b,c,d,tint){
    const n=positions.length/3
    const normal=new Vector3().subVectors(b,a).cross(new Vector3().subVectors(d,a)).normalize()
    for(const p of [a,b,c,d])vertex(p,normal,tint)
    quad(n,n+1,n+2,n+3)
  }
  function box(x,y,z,w,h,d,tint){
    const p=[]
    for(const k of [-1,1])for(const j of [-1,1])for(const i of [-1,1]){
      p.push(new Vector3(x+i*w/2,y+j*h/2,z+k*d/2))
    }
    for(const [a,b,c,d] of [[4,5,7,6],[1,0,2,3],[0,4,6,2],[5,1,3,7],[6,7,3,2],[0,1,5,4]])
      panel(p[a],p[b],p[c],p[d],tint)
  }

  // Tubes terminate inside a chord or a clamp, so the ends need no caps.
  function tube(a,b,r,tint,n=5){
    const start=positions.length/3
    const axis=new Vector3().subVectors(b,a).normalize()
    const u=Math.abs(axis.z)<.9?new Vector3(0,0,1):new Vector3(1,0,0)
    const v=new Vector3().crossVectors(axis,u).normalize()
    u.crossVectors(v,axis)
    const radial=new Vector3(),point=new Vector3()
    for(let i=0;i<n;i++){
      const theta=i*2*Math.PI/n
      radial.copy(u).multiplyScalar(Math.cos(theta)).addScaledVector(v,Math.sin(theta))
      const light=.92+.14*radial.y+.08*radial.z
      vertex(point.copy(a).addScaledVector(radial,r),radial,tint,light)
      vertex(point.copy(b).addScaledVector(radial,r),radial,tint,light)
      const j=start+2*i,k=start+2*((i+1)%n)
      quad(j,k,k+1,j+1)
    }
  }

  // Soft pads have rounded corners and shallow gathers under the straps.
  // Wrap the bands in the same skin to prevent flicker at long distance.
  function pad(x,z,side){
    const rim=[[-.71,1],[.71,1],[.93,.93],[1,.71],[1,-.71],[.93,-.93],
      [.71,-1],[-.71,-1],[-.93,-.93],[-1,-.71],[-1,.71],[-.93,.93]]
    function band(from,to,r0,r1,tint,arrow=0){
      const start=positions.length/3
      for(const [i,[u,v]] of rim.entries()){
        const nx=Math.sign(u)*Math.max(0,Math.abs(u)-.71)
        const nz=Math.sign(v)*Math.max(0,Math.abs(v)-.71)
        const normal=new Vector3(nx,(r0-r1)*.29/(to-from),nz).normalize()
        const light=.88+.12*v+.06*side*u
        const crest=tint===snow?.023*Math.sin(i*2.5+side):0
        vertex([x+r0*u,from,z+r0*v],normal,tint,light)
        vertex([x+r1*u,to+crest,z+r1*v],normal,tint,light)
        const j=start+2*i,k=start+2*((i+1)%rim.length)
        if(i!==0||!arrow)quad(j,k,k+1,j+1)
      }
      if(!arrow)return
      // Inlay the white print, sharing the exact depth of the outer skin.
      // A decal over the rounded pad flickers on the long approach.
      const normal=new Vector3(0,r0-r1,to-from).normalize()
      const row=(r,t)=>[-.71*r,t-.2,t-.01,t+.2,t+.39,.71*r]
      const lower=row(r0,arrow>0?.04:-.23),upper=row(r1,arrow<0?.04:-.23)
      for(let i=0;i<5;i++){
        const n=positions.length/3,ink=i%2?tape:tint
        for(const j of [i,i+1]){
          vertex([x+side*lower[j],from,z+r0],normal,ink,1+.06*lower[j]/r0)
          vertex([x+side*upper[j],to,z+r1],normal,ink,1+.06*upper[j]/r1)
        }
        if(side>0)quad(n,n+2,n+3,n+1)
        else quad(n,n+1,n+3,n+2)
      }
    }
    band(-.52,.46,.68,.71,red)
    band(.46,.59,.71,.69,navy)
    band(.59,.66,.69,.71,tape)
    band(.66,.98,.71,.728,hot)
    band(.98,1.38,.728,.735,hot,1)
    band(1.38,1.78,.735,.728,hot,-1)
    band(1.78,2.19,.728,.71,hot)
    band(2.19,2.27,.71,.69,tape)
    band(2.27,2.4,.69,.71,navy)
    band(2.4,2.64,.71,.69,red)
    band(2.64,2.72,.69,.71,0xbbcee3)
    band(2.72,2.81,.71,.62,snow)
    const top=positions.length/3
    vertex([x,2.85,z],[0,1,0],snow)
    for(const [i,[u,v]] of rim.entries()){
      vertex([x+.62*u,2.81+.023*Math.sin(i*2.5+side),z+.62*v],[0,1,0],snow)
      indices.push(top,top+1+i,top+1+(i+1)%rim.length)
    }
    for(const y of [.525,2.335]){
      box(x-.28*side,y,z-.708,.2,.151,.054,steel)
      box(x-.28*side,y,z-.738,.114,.089,.021,navy)
    }
  }

  // Three chords in a triangular section. The clock sits forward of the
  // upper rail, while the free edge of the fabric can bow below the beam.
  const chord=(x,top,back=false)=>new Vector3(x,top?8.55:8.075,top?-.24:back?-.57:.09)
  for(const back of [false,true]){
    const end=back?postOffset:15
    tube(chord(-end,false,back),chord(end,false,back),.072,back?steel:alloy,8)
    for(let i=-20;i<20;i++){
      tube(chord(i*.75,i%2===0,back),chord((i+1)*.75,i%2!==0,back),.041,back?graphite:alloy)
    }
  }
  tube(chord(-15.38,true),chord(15.38,true),.085,alloy,8)
  for(let i=-5;i<=5;i++){
    const x=3*i
    tube(chord(x,false),chord(x,false,true),.048,steel)
    box(x,8.55,-.24,.123,.174,.18,graphite)
  }
  // Textile loops grip the pinned hem at y=7.9, leaving the lower
  // fabric free to move. Wrap both faces over the round front rail.
  const loop=[[7.805,.028],[7.903,.031],[8.042,.08],[8.108,.08],[8.155,.033],
    [8.155,-.033],[8.108,-.08],[8.042,-.08],[7.903,-.031],[7.805,-.028]]
  for(let i=-5;i<=5;i++){
    const edge=(n,side)=>new Vector3(2.5*i+.064*side,loop[n][0],.09+loop[n][1])
    for(let j=0;j<loop.length-1;j++){
      panel(edge(j,-1),edge(j,1),edge(j+1,1),edge(j+1,-1),j===0||j===8?steel:navy)
    }
  }
  for(const side of [-1,1]){
    const x=side*postOffset
    pad(x,-.24,side)
    const leg=(j,y)=>new Vector3(x+.36*j*side,y,j===0?-.57:.09)
    for(const j of [-1,0,1]){
      tube(leg(j,2.55),leg(j,8.77),.078,j===0?steel:alloy,8)
      for(let i=0;i<7;i++){
        const k=j===1?-1:j+1
        tube(leg(i%2?j:k,2.72+.77*i),leg(i%2?k:j,3.49+.77*i),.046,j===1?alloy:steel)
      }
    }
    for(const y of [2.9,4.68,7.9]){
      box(x,y,-.24,.94,.16,.87,graphite)
      box(x,y,.208,.84,.082,.034,y===2.9?tape:hot)
    }
    box(x,8.575,-.24,1.04,.41,.97,navy)
    box(x,8.59,.255,.93,.22,.05,hot)
    box(x,8.828,-.24,1.09,.12,1.01,snow)

    // The downhill stay reaches below both slopes, with the lower
    // connection and footing protected by a high visibility cuff.
    const foot=new Vector3(x+.6*side,-1.62,-3.06),head=leg(0,7.9)
    const heel=foot.clone().lerp(head,.195)
    tube(foot,head,.095,steel,7)
    tube(leg(0,4.68),heel,.065,alloy)
    tube(foot,heel,.165,hot,8)
    box(heel.x,heel.y,heel.z,.39,.16,.4,graphite)
    box(heel.x,heel.y+.092,heel.z,.406,.056,.42,snow)

    // Clock brackets and paired floodlight mounts.
    box(side*3.18,8.47,-.023,.24,.16,.62,graphite)
    for(const offset of [-.24,.24]){
      box(side*10+offset,8.605,-.132,.122,.24,.424,steel)
      box(side*10+offset,8.723,0,.2,.054,.218,navy)
    }
  }
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(positions,3))
  g.setAttribute('normal',new Float32BufferAttribute(normals,3))
  g.setAttribute('color',new Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  const frame=new Mesh(g,material)
  frame.name='Finish gantry'
  frame.castShadow=frame.receiveShadow=true
  group.add(frame)
  return frame
}
