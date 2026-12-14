import {clamp} from './world.js'
import {gateGuide} from './guide.js'

// Bake the route once at map scale. The moving crop below keeps line widths
// constant without tracing the entire mountainside on every animation frame.
export function routeMap(world,ctx){
  const free=world.freeride,sx=free?.84:2.64,sy=free?1.28:2.1
  const forecast=free?null:gateGuide(world)
  const atlas=document.createElement('canvas')
  atlas.width=free?512:384;atlas.height=Math.ceil(world.length*sy)+40
  const paper=atlas.getContext('2d')
  const X=x=>atlas.width/2+x*sx,Y=s=>20+(world.length-s)*sy
  const rows=[]
  for(let s=0;s<world.length;s+=4)rows.push(s)
  rows.push(world.length)
  function line(side,reverse=false){
    for(let j=0;j<rows.length;j++){
      const s=rows[reverse?rows.length-1-j:j]
      paper.lineTo(X(world.center(s)+world.width(s)*side),Y(s))
    }
  }
  paper.beginPath();line(-1);line(1,true);paper.closePath()
  paper.fillStyle=free?'#112e4f8a':'#0f25469c'
  paper.fill()
  paper.clip()
  if(free){
    // Trace constant-elevation contours through the actual bowl. A contour
    // bends into hollows, and tight spacing identifies the steeper sections.
    const step=22,columns=19
    const levels=new Map(),heights=new Float32Array(columns)
    paper.beginPath()
    for(const s of rows){
      const c=world.center(s),w=world.width(s)
      for(let i=0;i<columns;i++){
        const x=c+(i*2/(columns-1)-1)*w
        const h=world.height(x,s),last=heights[i]
        heights[i]=h
        if(!s||h>=last||Math.floor(h/step)===Math.floor(last/step))continue
        const z=Math.floor(last/step)*step
        const t=(last-z)/(last-h)
        if(!levels.has(z))levels.set(z,[])
        levels.get(z)[i]=[X(x),Y(s-4+4*t)]
      }
    }
    for(const line of levels.values()){
      for(let i=1;i<line.length;i++){
        if(!line[i-1]||!line[i]||Math.abs(line[i][1]-line[i-1][1])>58)continue
        paper.moveTo(...line[i-1]);paper.lineTo(...line[i])
      }
    }
    paper.strokeStyle='#d8ffff78';paper.lineWidth=2.5;paper.stroke()
  }
  for(const side of [-1,1]){
    paper.beginPath();line(side);paper.strokeStyle='#eefaffb3'
    paper.lineWidth=4;paper.stroke()
  }
  paper.beginPath();line(0)
  paper.strokeStyle=free?'#e9f5ffc9':'#ffffff83'
  paper.lineWidth=3
  paper.setLineDash(free?[12,10]:[8,9]);paper.stroke()
  const fade=ctx.createLinearGradient(0,0,0,500)
  fade.addColorStop(0,'transparent');fade.addColorStop(.13,'white')
  fade.addColorStop(.82,'white');fade.addColorStop(1,'transparent')
  const path=[]
  function preview(p,{line,gate,crossing}){
    const inRange=crossing!==null,miss=inRange&&Math.abs(crossing-gate.x)>gate.r
    let color
    if(inRange)color=miss?'#ffcb3e':'#54ffda'
    else{
      color=ctx.createLinearGradient(0,Y(p.s),0,Y(line.at(-1).s))
      color.addColorStop(.28,'#dffaffcf');color.addColorStop(1,'#dffaff00')
    }
    let airborne=false
    ctx.beginPath();ctx.moveTo(X(p.x),Y(p.s))
    for(const a of line)if(a.s>p.s){
      ctx.lineTo(X(a.x),Y(a.s))
      if(a.air)airborne=true
    }
    if(inRange){
      ctx.strokeStyle='#061b37b5';ctx.lineWidth=14;ctx.stroke()
    }
    ctx.strokeStyle=color;ctx.lineWidth=inRange?8.7:6
    if(airborne){
      ctx.beginPath();ctx.moveTo(X(p.x),Y(p.s))
      for(const a of line)if(a.s>p.s){
        if(a.air)ctx.moveTo(X(a.x),Y(a.s))
        else ctx.lineTo(X(a.x),Y(a.s))
      }
      ctx.stroke()
      // Draw from touchdown towards takeoff so the gaps stay anchored
      // to the mountain as the rider moves across the airborne segment.
      ctx.beginPath()
      for(let j=line.length-1;j>=0;j--){
        const a=line[j]
        if(a.s<=p.s)break
        if(!a.air)continue
        if(!line[j+1]?.air)ctx.moveTo(X(a.x),Y(a.s))
        const b=line[j-1]?.s>p.s?line[j-1]:p
        ctx.lineTo(X(b.x),Y(b.s))
      }
      ctx.setLineDash([4,16]);ctx.stroke();ctx.setLineDash([])
      // Hollow circles mark the last point of contact before launch.
      // Leave room around the pole symbols on a jump through the gate.
      if(inRange){
        for(let j=0;j<line.length-1;j++){
          const a=line[j]
          if(a.air||!line[j+1].air||a.s<=p.s||gate.s-a.s<16)continue
          ctx.beginPath();ctx.arc(X(a.x),Y(a.s),6,0,Math.PI*2)
          ctx.fillStyle='#062545';ctx.fill()
          ctx.strokeStyle=color;ctx.lineWidth=4;ctx.stroke()
        }
      }
    }else ctx.stroke()
    if(inRange){
      const cx=X(crossing),row=Y(gate.s)
      ctx.beginPath()
      // The amber tip sits at the forecast X and faces the opening.
      // A downward teal tip marks a crossing between the poles.
      if(miss){
        const dx=Math.sign(crossing-gate.x)
        ctx.moveTo(cx,row-21)
        ctx.lineTo(cx+dx*25,row-7)
        ctx.lineTo(cx+dx*20,row-21)
        ctx.lineTo(cx+dx*25,row-35)
      }else{
        ctx.moveTo(cx,row-11);ctx.lineTo(cx-12,row-29);ctx.lineTo(cx+12,row-29)
      }
      ctx.closePath()
      ctx.strokeStyle='#0a2646';ctx.lineWidth=6;ctx.stroke()
      ctx.fillStyle=color;ctx.fill()
    }
  }
  return (p,input)=>{
    // Look into the bend while keeping a skier in the verge on the map.
    const centre=free?world.center(p.s):clamp(world.center(p.s+32),p.x-50,p.x+50)
    const x=160-X(centre),y=404-Y(p.s)
    ctx.clearRect(0,0,320,500)
    ctx.save();ctx.translate(x,y)
    ctx.drawImage(atlas,0,0)
    ctx.lineCap=ctx.lineJoin='round'
    const guide=forecast?.(p,input)
    if(guide?.line.length)preview(p,guide)
    for(let i=p.passed;i<world.gates.length;i++){
      const gate=world.gates[i],row=Y(gate.s)
      if(row+y<0)break
      const c=X(gate.x),w=gate.r*sx
      ctx.strokeStyle='#fff';ctx.lineWidth=4
      ctx.beginPath();ctx.moveTo(c-w,row);ctx.lineTo(c+w,row);ctx.stroke()
      ctx.fillStyle=i%2?'#168df0':'#ff551d'
      for(const side of [-1,1]){
        ctx.beginPath();ctx.arc(c+side*w,row,i===p.passed?8.5:6.5,0,Math.PI*2)
        ctx.fill();ctx.stroke()
      }
    }
    const prev=path.at(-1)
    if(prev&&(p.s<prev.s||p.s-prev.s>5||Math.abs(p.x-prev.x)>5))path.length=0
    if(!path.length||p.s-prev.s>1)path.push({s:p.s,x:p.x,edge:p.carving})
    while(path.length&&path[0].s<p.s-80)path.shift()
    ctx.beginPath()
    for(const point of path)ctx.lineTo(X(point.x),Y(point.s))
    ctx.strokeStyle='#ff7035';ctx.lineWidth=6;ctx.stroke()
    if(free){
      ctx.beginPath()
      for(const point of path){
        if(point.edge)ctx.lineTo(X(point.x),Y(point.s))
        else ctx.moveTo(X(point.x),Y(point.s))
      }
      ctx.strokeStyle='#6cfff1';ctx.lineWidth=8;ctx.stroke()
    }
    ctx.translate(X(p.x),Y(p.s))
    ctx.rotate(free?p.yaw:Math.atan2(sx*Math.sin(p.yaw),sy*Math.cos(p.yaw)))
    if(!free)ctx.scale(.84,.84)
    ctx.beginPath();ctx.moveTo(0,-28);ctx.lineTo(18,14);ctx.lineTo(0,8);ctx.lineTo(-18,14);ctx.closePath()
    ctx.fillStyle='#ff501c';ctx.fill();ctx.lineWidth=5;ctx.strokeStyle='#fff';ctx.stroke()
    ctx.restore()
    ctx.save();ctx.globalCompositeOperation='destination-in';ctx.fillStyle=fade
    ctx.fillRect(0,0,320,500);ctx.restore()
  }
}
