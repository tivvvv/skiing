// The mesh, top binding and swept collision use the same posts. Course
// heights are immutable, so both racers can share one surveyed line.
const layouts=new WeakMap()
export function netAnchors(world){
  if(!layouts.has(world)){
    const points=[]
    if(world.index===1&&world.length>1230){
      for(let i=0;i<=10;i++){
        const s=1195+3.5*i,x=world.center(s)-world.width(s)-1.4
        const h=1.58+.027*Math.sin(i*4.9)+.011*Math.sin(i*2.3)
        points.push({x,s,y:world.height(x,s),h,lean:-.082-.03*Math.sin(i*3.25)})
      }
    }
    layouts.set(world,points)
  }
  return layouts.get(world)
}

export function netTop(points,i,u){
  const a=points[i],b=points[i+1]
  return a.y+a.h+(b.y+b.h-a.y-a.h)*u-(.109+.025*Math.cos(i*3.5))*4*u*(1-u)
}

export function netObstacle(world){
  const points=netAnchors(world)
  if(!points.length)return null
  const first=points[0].s,last=points.at(-1).s
  return {kind:'net',s:(first+last)/2,reach:(last-first)/2+.6,points}
}

const radius=.46
function clears(p,d,top){
  const t=p.airSpeed?d/p.airSpeed:0
  return p.y-p.sink+((p.vy??0)-4.905*t)*t>top
}

// Sweep around each free end as a circle. A straight approach to the
// first pole can use only the distance left in this step to slide aside.
function aroundPost(a,b,p,oldX,prev,dx,ds,travel){
  const x=oldX-a.x,s=prev-a.s
  const toward=-x*dx-s*ds,cross=x*ds-s*dx
  if(toward<=0||Math.abs(cross)>=radius)return
  const d=Math.max(0,toward-Math.sqrt(radius**2-cross**2))
  if(d>travel||clears(p,d,a.y+a.h+.29))return
  const nx=x+dx*d,ns=s+ds*d,normal=Math.sign(nx)||1
  const keep=.25+.63*Math.abs(cross)/radius
  const rest=(travel-d)*keep/Math.max(radius,Math.hypot(nx,ns))
  p.x=oldX+dx*d+normal*Math.max(0,-ns)*rest
  p.s=prev+ds*d+Math.abs(nx)*rest
  // The binding guides the skis back along the wall. Kicking away
  // on the radial tangent can launch a fast rider into the woods.
  const tangent=Math.atan((b.x-a.x)/(b.s-a.s))
  p.yaw=tangent+normal*(.12+.26*(1-keep))
  return {x:a.x,s:a.s,normal,keep}
}

// Project onto the contact chord. A tangent step preserves downhill
// momentum without pulling a landing skier sideways out of the net.
export function catchNet(points,p,oldX,prev,dx,ds,travel){
  const first=points[0],last=points.at(-1)
  if(!travel||p.s<first.s-radius||prev>last.s+radius)return
  if(prev<first.s){
    const post=aroundPost(first,points[1],p,oldX,prev,dx,ds,travel)
    if(post)return post
  }
  for(let i=0;i<points.length-1;i++){
    const a=points[i],b=points[i+1]
    if(prev>b.s+radius||p.s<a.s-radius)continue
    const length=Math.hypot(b.x-a.x,b.s-a.s)
    const tx=(b.x-a.x)/length,ts=(b.s-a.s)/length
    const gap=(oldX-a.x)*ts-(prev-a.s)*tx
    const normal=Math.sign(gap)||1
    const across=normal*(tx*ds-ts*dx)
    if(across<=0||Math.abs(gap)>radius+across*travel)continue
    const d=Math.max(0,(Math.abs(gap)-radius)/across)
    const along=dx*tx+ds*ts
    const station=(oldX-a.x)*tx+(prev-a.s)*ts+d*along
    // Adjacent normals diverge by a few millimetres at a bent post.
    if(station<-.01||station>length+.01)continue
    const u=Math.max(0,Math.min(1,station/length))
    const top=netTop(points,i,u)+(Math.min(station,length-station)<.35?.29:0)
    if(clears(p,d,top))continue

    const keep=.88-.63*across
    const rest=(travel-d)*keep*Math.max(0,along)
    p.s=prev+ds*d+rest*ts
    p.x=oldX+dx*d+rest*tx
    p.yaw=Math.atan2(tx,ts)+normal*(.08+.22*across)
    return {x:a.x+u*(b.x-a.x),s:a.s+u*(b.s-a.s),normal,keep}
  }
  return aroundPost(last,points.at(-2),p,oldX,prev,dx,ds,travel)
}
