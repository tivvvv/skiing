import {albumEntries,albumPage,thumbnail,displayPage,photoHint} from './album.js'

// Map coordinates are (s, x) in metres. On a wide screen the summit is
// on the left. In portrait the fall line points up like the skiing HUD.
const clamp=(value,lo,hi)=>Math.max(lo,Math.min(hi,value))
const distance=d=>d<1000?Math.round(d)+' m':(d/1000).toFixed(2)+' km'
const ink='#12364b',orange='#ed501d',teal='#08766f',ochre='#874620'
const paths={
  observatory:'M3 20h18M5 20v-8a7 7 0 0 1 14 0v8M4 12h16M10 20v-4h4v4M12 9l5-6',
  arch:'M2 20h4l1-6a5 5 0 0 1 10 0l1 6h4l-2-10-4-5-6-1-5 4z',
  shrine:'M3 4q9 3 18 0M4 9h16M8 6 6 21m10-15 2 15M4 21h4m8 0h4M12 6v3',
  ice:'M12 2v20M9 5l3 3 3-3M9 19l3-3 3 3M3 7l18 10M3 17 21 7M4 11l4-1-1-4m10 12-1-4 4-1M4 13l4 1-1 4M17 6l-1 4 4 1',
  viaduct:'M2 9h20M3 20V9m18 11V9M3 17a4.5 6 0 0 1 9 0 4.5 6 0 0 1 9 0m-9-3v4M3 5v4m6-4v4m6-4v4m6-4v4',
  wind:'M3 8h10a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 0-2.5-2.5M4 16h10a2.7 2.7 0 1 1-2.7 2.7',
  village:'M2 12l8-7 8 7M4 11v9h12v-9M8 20v-5h4v5M15 6l2-2 5 5m-2-1v10',
  falls:'M2 5h9q5 0 5 5v6M2 9h7q3 0 3 3v4m-4-3v3m12-6v5M2 20q2-3 5 0 2-3 5 0 2-3 5 0 2-3 5 0',
  lake:'M2 14l7-10 5 8 3-5 5 7M3 16h18M7 20h10',
  stop:'M3 6l18-4M12 4v5M7 9h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3zM4 16h16M12 9v7',
  lock:'M6 10h12v10H6zM8 10V7a4 4 0 0 1 8 0v3M12 14v2',
  flag:'M5 21V4c5-3 9 3 15 0v10c-6 3-10-3-15 0',
  sort:'M4 6h11M4 12h8M4 18h5M18 8v12l-3-3m3 3 3-3',
  back:'M5 12h14m-7-7 7 7-7 7',
  fit:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M9 12h6m-3-3v6',
  launch:'M16 4a1.7 1.7 0 1 0 0 .01M6 8l6-1 3 4h5M12 7l-3 5 6 2-4 4M7 8l-5 5M4 21l16-6 1-2',
  carve:'M8 2c-6 4 1 7 6 9s10 6 0 11M12 2c-6 3 1 5 5 7M4 10c1 5 13 5 9 9',
  air:'M1 6q8 0 11 5 3-5 11-5l-3 6-5 1-3 6-3-6-5-1zM5 10h2m10 0h2',
  woods:'M12 2 6 10h3l-5 7h16l-5-7h3zM12 17v5M5 6l-4 6h3l-3 4m18-10 4 6h-3l3 4',
  link:'M6 10 4 8a3.5 3.5 0 0 1 5-5l3 3a3.5 3.5 0 0 1 0 5M18 14l2 2a3.5 3.5 0 0 1-5 5l-3-3a3.5 3.5 0 0 1 0-5M7 7l10 10',
  summits:'M2 21 12 8l10 13zM12 8V2l7 2-7 2M7 15l3 1 2-2 2 2 3-1',
  slalom:'M3 14V3l8 3-8 3M14 21V10l8 3-8 3M10 11c-5 3 3 5-3 9',
  trick:'M4 19a10 10 0 0 1 8-8M3 22h10v-8M16 2l2 5 5 2-5 2-2 5-2-5-5-2 5-2z',
  sprint:'M3 18a9.5 9.5 0 1 1 18 0H3zM12 15l5-6M5 14h2m0-6 1 1m4-3v1',
  album:'M3 6h5l2-3h4l2 3h5v14H3zM16 13a4 4 0 1 0-8 0 4 4 0 1 0 8 0M17 9h1',
  stag:'M3 2q-1 6 6 8L6 2M2 5l3 1M21 2q1 6-6 8l3-8M22 5l-3 1M8 12 3 10q1 5 5 5l2 6 2 1 2-1 2-6q4 0 5-5l-5 2-2-2h-4zM11 19h2',
  ibex:'M8 11C8 5 4 5 2 10Q3-4 11 9h2q8-13 9 1c-2-5-6-5-6 1M8 11l-5 1 4 3 3 4 2 3 2-3 3-4 4-3-5-1M9 13l1 1m5-1-1 1m-3 3h2',
  fox:'M3 3 10 7h4l7-4-2 9 2 3-6 3-3 3-3-3-6-3 2-3zM5 12q5 1 6 6h2q1-5 6-6M9 11h.5m5 0h.5',
  wild:'M6 18c0-2 4-7 6-7s6 5 6 7c0 4-4 1-6 1s-6 3-6-1ZM10 6a1.6 2.6 0 1 1-3.2 0A1.6 2.6 0 1 1 10 6M17 6a1.6 2.6 0 1 1-3.2 0A1.6 2.6 0 1 1 17 6M5 11a1.4 2.2 0 1 1-2.8 0A1.4 2.2 0 1 1 5 11M22 11a1.4 2.2 0 1 1-2.8 0A1.4 2.2 0 1 1 22 11',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14',tick:'M4 12l5 5L20 6'
}
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[k]+'"/></svg>'
const grades=['未获牌','铜牌','银牌','金牌']
const sideOf=site=>site.side<0?'左':'右'
function wildlife(site){
  return `<svg viewBox="0 0 60 66" aria-hidden="true">
    <path d="M30 1 56 16v32L30 64 4 48V16Z" fill="#693b2b" stroke="#fff" stroke-width="2"/>
    <path d="M30 5 52 18v28L30 59 8 46V18Z" fill="#924e31" stroke="#ffca89" stroke-width="1.6"/>
    <path d="M8 46 17 42 26 47 34 46 43 41 52 46 30 59Z" fill="#f3af65"/>
    <path d="${paths[site.kind]}" transform="translate(12 12) scale(1.5)" fill="none" stroke="#fff4dd" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round"/>
  </svg>`
}

function animalRoute(world,site){
  const piste=s=>({s,x:world.trails(s)[site.lane]})
  const points=[piste(site.entry)]
  const anchors=[site]
  if(site.exit>site.s)anchors.push(piste(site.exit))
  for(const end of anchors){
    const from=points.at(-1).s
    if(world.track)for(let s=from+6;s<end.s;s+=6){
      points.push({s,x:world.track(site,s)})
    }
    points.push(end)
  }
  return points
}

// Space prints in screen pixels so zooming out never turns a trail into
// a dense smear. Foxes leave pads, deer and ibex leave a split hoof.
function prints(ctx,route,site,fox){
  const mark=new Path2D()
  function pad(x,y,w,h,tilt=0){
    mark.moveTo(x+w*Math.cos(tilt),y+w*Math.sin(tilt))
    mark.ellipse(x,y,w,h,tilt,0,2*Math.PI)
  }
  if(fox){
    pad(-1.6,0,2.5,3.4)
    for(const i of [-3,-1,1,3])pad(Math.abs(i)===3?1.6:3.5,i,1.25,.85)
  }else{
    pad(0,-2,4.2,1.4,.21)
    pad(0,2,4.2,1.4,-.21)
  }
  let gap=44,side=1
  ctx.fillStyle=ochre
  ctx.strokeStyle='#fff8e6'
  ctx.lineWidth=3
  for(let i=1;i<route.length;i++){
    const a=route[i-1],b=route[i],dx=b.x-a.x,dy=b.y-a.y
    const length=Math.hypot(dx,dy)
    for(;gap<length;gap+=52){
      const x=a.x+dx*gap/length,y=a.y+dy*gap/length
      if(Math.hypot(site.x-x,site.y-y)<36)continue
      ctx.save()
      ctx.translate(x,y);ctx.rotate(Math.atan2(dy,dx))
      ctx.translate(0,3*side);side=-side
      ctx.stroke(mark);ctx.fill(mark)
      ctx.restore()
    }
    gap-=length
  }
}

function prize({kind,level}){
  const [light,dark]=[['#abc3d3','#66869b'],['#ffd0a0','#ac592f'],['#f4fdff','#819eb9'],['#ffef97','#dc8527']][level]
  return `<svg viewBox="0 0 60 72" aria-hidden="true">
    <path d="M13 44 5 69l12-4 8 7 6-25 5 25 8-7 11 4-8-25" fill="${dark}"/>
    <circle cx="30" cy="29" r="28" fill="${light}" stroke="#172f47"/>
    <path d="M4 38a27.5 27.5 0 0 0 52-18" fill="${dark}"/>
    <circle cx="30" cy="29" r="22" fill="#153750" stroke="${dark}" stroke-width="2"/>
    <path d="${paths[kind]}" transform="translate(14 13) scale(1.33)" fill="none" stroke="${light}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`
}

// Trace elevation along the same checkpoint segments shown on the map.
function profile(world,activity){
  const end=activity.points.at(-1)
  const height=q=>world.altitude+world.height(q.x,q.s)
  const high=height(activity),low=height(end),drop=Math.max(1,high-low)
  let line='M4 5',marks='',prev=activity
  for(const q of activity.points){
    const steps=Math.ceil((q.s-prev.s)/12)
    for(let i=1;i<=steps;i++){
      const s=prev.s+(q.s-prev.s)*i/steps,x=prev.x+(q.x-prev.x)*i/steps
      const u=4+252*(s-activity.s)/(end.s-activity.s),v=5+55*(high-height({x,s}))/drop
      line+=' L'+u.toFixed(1)+' '+v.toFixed(1)
      if(i===steps)marks+='<circle cx="'+u+'" cy="'+v+'" r="2.8"/>'
    }
    prev=q
  }
  return `<div><span>${Math.round(high)} m</span><b>落差 ${Math.round(high)-Math.round(low)} m</b><span>${Math.round(low)} m</span></div>
    <svg viewBox="0 0 260 68" aria-hidden="true">
      <path d="${line} V66 H4Z" fill="#80cccf1a"/>
      <path d="M4 66V5H256M4 36H256V66H4" stroke="#c4ebff38" fill="none" stroke-dasharray="3 4"/>
      <path d="${line}" stroke="#78d6d7" stroke-width="2" fill="none"/>
      <g fill="#ff702e" stroke="#fff" stroke-width="1.2"><circle cx="4" cy="5" r="2.8"/>${marks}</g>
    </svg>`
}

// All badge sizes use the same die, with a distinct enamel for each feat.
function medal(item){
  const colors=['#dc4f24','#157492','#454899','#0c7263','#9e3057','#2a5384','#925416','#874620','#225a73']
  const edge=item.visited?'url(#atlasGold)':'#adc2cd'
  const face=item.visited?colors[item.number-1]:'#627f94'
  const shield='M120 3 230 39v82Q230 207 120 256 10 207 10 121V39Z'
  return `<svg viewBox="0 0 240 260" aria-hidden="true">
    <path d="${shield}" fill="${edge}" stroke="#2d4656" stroke-width="2"/>
    <path d="${shield}" transform="translate(9 10) scale(.925)" fill="${face}" stroke="#173348" stroke-width="6"/>
    <path d="${shield}" transform="translate(15 16) scale(.875)" fill="url(#atlasGloss)" stroke="${edge}" stroke-width="2"/>
    <path d="M28 149 59 126 82 147 103 130 145 152 180 119 211 149Q198 194 120 237 42 193 28 149" fill="#ecfaff" opacity=".47"/>
    <path d="M32 158 71 139 88 149 112 137 143 159 162 148 171 154 193 142 208 158Q189 201 120 235 51 201 32 158" fill="#122f46" opacity=".75"/>
    <path d="M57 86l3 7 7 3-7 3-3 7-3-7-7-3 7-3zm126-20 4 10 9 4-9 4-4 10-4-10-9-4 9-4zM75 55l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="${edge}"/>
    <path d="${paths[item.kind]}" transform="translate(68 39) scale(4.35)" fill="none" stroke="#f3faff" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M68 180h27m50 0h27" fill="none" stroke="${edge}" stroke-width="2"/>
    <text x="120" y="188" font-family="Arial" font-weight="800" font-size="27" text-anchor="middle" fill="${edge}">${String(item.number).padStart(2,'0')}</text>
    <path d="m120 199 5 7-5 7-5-7z" fill="${edge}"/>
  </svg>`
}

// Sample once on the first visit. Relief and contours use the same height
// field, so the lines follow the actual ridges under the marked trails.
function terrain(world){
  const step=26,margin=44,n=Math.ceil(world.length/step)+2*margin+1,m=201
  const s=i=>(i-margin)*step,x=j=>(j-100)*step
  const z=new Float32Array(n*m)
  const image=document.createElement('canvas')
  image.width=n;image.height=m
  const brush=image.getContext('2d'),pixels=brush.createImageData(n,m)
  const major=new Path2D(),minor=new Path2D(),levels=[]
  for(let i=0;i<n;i++)for(let j=0;j<m;j++){
    z[j*n+i]=world.altitude+world.height(x(j),s(i))
  }
  for(let j=0;j<m;j++)for(let i=0;i<n;i++){
    const k=j*n+i,h=z[k]
    const dx=(z[i<n-1?k+1:k]-z[i?k-1:k])/(2*step)
    const dy=(z[j<m-1?k+n:k]-z[j?k-n:k])/(2*step)
    const light=(.72+dx*.34+dy*.62)/Math.hypot(1,dx,dy)
    const t=clamp(.58+(light-.55)*1.18-.18*Math.hypot(dx,dy),0,1)
    const p=k*4
    pixels.data[p]=116+139*t
    pixels.data[p+1]=158+96*t
    pixels.data[p+2]=182+64*t
    pixels.data[p+3]=255
    if(i===n-1||j===m-1)continue
    const b=z[k+1],c=z[k+n+1],d=z[k+n]
    const lo=Math.min(h,b,c,d),hi=Math.max(h,b,c,d)
    const interval=Math.abs(x(j))>900?50:25
    for(let v=interval*Math.ceil(lo/interval);v<hi;v+=interval){
      const u=s(i),w=x(j),path=v%100===0?major:minor
      let start=true
      const edge=(x,y)=>{
        if(start)path.moveTo(x,y)
        else path.lineTo(x,y)
        start=!start
      }
      if((h>v)!==(b>v)){
        const at=u+step*(v-h)/(b-h)
        edge(at,w)
        if(v%200===0&&Math.abs(w)===step*28&&u>0&&u<world.length&&!levels.some(q=>q.x===w&&q.v===v)){
          levels.push({s:at,x:w,v})
        }
      }
      if((b>v)!==(c>v))edge(u+step,w+step*(v-b)/(c-b))
      if((d>v)!==(c>v))edge(u+step*(v-d)/(c-d),w+step)
      if((h>v)!==(d>v))edge(u,w+step*(v-h)/(d-h))
    }
  }
  brush.putImageData(pixels,0,0)
  const routes=new Path2D(),lifts=new Path2D(),border=new Path2D()
  const lines=world.trails(0).map(()=>new Path2D())
  for(let i=0;i<=Math.ceil(world.length/10);i++){
    const s=Math.min(i*10,world.length)
    world.trails(s).forEach((x,index)=>lines[index].lineTo(s,x))
  }
  for(const path of lines)routes.addPath(path)
  const lake=new Path2D()
  const water=world.lake
  lake.ellipse(water.s,water.x,water.rs,water.rx,0,0,2*Math.PI)
  for(const {lower,upper} of world.lifts){
    lifts.moveTo(upper.s,upper.x);lifts.lineTo(lower.s,lower.x)
  }
  for(const dir of [-1,1]){
    for(let i=0;i<=100;i++){
      const s=world.length*(dir<0?i:100-i)/100
      border.lineTo(s,world.center(s)+dir*world.width(s))
    }
  }
  border.closePath()
  function paint(ctx,scale,trace,focus){
    ctx.drawImage(image,s(-.5),x(-.5),n*step,m*step)
    const stroke=(path,color,width,dash=[])=>{
      ctx.lineWidth=width/scale;ctx.strokeStyle=color
      ctx.setLineDash(dash.map(v=>v/scale));ctx.stroke(path)
    }
    ctx.fillStyle='#f4ffff47';ctx.fill(border)
    stroke(minor,'#234e642f',.65)
    stroke(major,'#26516946',.95)
    // Feather the surrounding terrain into the paper beyond the survey.
    ctx.save()
    ctx.globalCompositeOperation='destination-in'
    function feather(gradient,edge){
      gradient.addColorStop(.01,'transparent');gradient.addColorStop(edge,'#fff')
      gradient.addColorStop(1-edge,'#fff');gradient.addColorStop(.99,'transparent')
      ctx.fillStyle=gradient;ctx.fillRect(s(-1),x(-1),(n+1)*step,(m+1)*step)
    }
    feather(ctx.createLinearGradient(s(0),0,s(n-1),0),.13)
    feather(ctx.createLinearGradient(0,x(0),0,x(m-1)),.36)
    ctx.restore()
    if(focus.badge||focus.album)return
    stroke(border,'#30566d58',1,[3,6])
    ctx.fillStyle='#68bcc8';ctx.fill(lake)
    stroke(lake,'#3097a8',1)
    ctx.lineJoin=ctx.lineCap='round'
    stroke(routes,'#fffefaed',5.6)
    stroke(routes,'#227398',2.8)
    stroke(lifts,'#fcffffd9',3)
    stroke(lifts,'#223a4d',1.3)
    stroke(lifts,'#223a4d',3.5,[1,9])
    if(focus.activity){
      const line=new Path2D()
      line.moveTo(focus.s,focus.x)
      for(const point of focus.points)line.lineTo(point.s,point.x)
      stroke(line,'#152d47c4',9)
      stroke(line,'#fff',7)
      stroke(line,orange,4.5)
    }else if(focus.habitat){
      const route=new Path2D()
      for(const q of focus.points)route.lineTo(q.s,q.x)
      const ring=new Path2D()
      ring.arc(focus.s,focus.x,focus.radius,0,Math.PI*2)
      ctx.fillStyle='#fbad473d';ctx.fill(ring)
      stroke(ring,'#9b491ca8',1.5,[3,5])
      stroke(route,'#fff8e6',6)
      stroke(route,ochre,3,[5,6])
    }else if(trace?.length){
      const tracks=new Path2D()
      for(const q of trace)tracks.lineTo(q.s,q.x)
      stroke(tracks,'#fff',5)
      stroke(tracks,orange,2.6)
    }
  }
  return {paint,levels}
}

// Draw text and waymarks in screen space. Reserve room for every pin
// before placing names. Quiet locations lose a label before a symbol.
function waymarks(ctx,frame,points,player,focus,target,angle,scale,levels,course){
  const {left,right,top,bottom}=frame
  const small=right-left<640||bottom-top<330
  const r=clamp(110*scale,6,small?12:16)
  const circle=(x,y,r,color,stroke,width=1)=>{
    ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2)
    ctx.fillStyle=color;ctx.fill()
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}
  }
  const boxes=[],hits=[]
  const box=(x,y,w,h)=>({x,y,w,h})
  const reserve=(x,y,r)=>boxes.push(box(x,y,r+2,r+2))
  const room=({x,y,w,h})=>x-w>left&&x+w<right&&y-h>top&&y+h<bottom&&
    !boxes.some(b=>Math.abs(x-b.x)<w+b.w&&Math.abs(y-b.y)<h+b.h)
  ctx.lineJoin=ctx.lineCap='round'
  ctx.textAlign='center';ctx.textBaseline='middle'
  const glyph=(key,x,y,r,color)=>{
    ctx.save()
    ctx.translate(x,y);ctx.scale(r/12,r/12);ctx.translate(-12,-12)
    ctx.lineWidth=2;ctx.strokeStyle=color
    ctx.stroke(new Path2D(paths[key]))
    ctx.restore()
  }
  const pins=[]
  if(focus.habitat){
    const {x,y}=course[0]
    const site=points.find(q=>q.item===focus)
    if(Math.hypot(site.x-x,site.y-y)>32){
      const end=course.at(-1)
      if(focus.exit>focus.s&&Math.hypot(end.x-x,end.y-y)>225){
        prints(ctx,course,site,focus.kind==='fox')
        circle(end.x,end.y,5,'white',ochre,2)
        reserve(end.x,end.y,7)
        pins.push({...end,item:{...focus,name:'回到雪道'},rad:7,entry:true})
      }
      circle(x,y,8,ochre,'white',2)
      glyph('wild',x,y,6.5,'#fff')
      reserve(x,y,9)
      pins.push({x,y,item:{...focus,name:'向'+sideOf(focus)+'离道'},rad:10,entry:true})
    }
  }else if(course){
    for(const {x,y} of course){
      circle(x,y,clamp(8*scale,3,6),'white',orange,2)
      reserve(x,y,6)
    }
    const {x,y}=course.at(-1)
    circle(x,y,5,ink,'white',2)
    ctx.fillStyle=ink
    ctx.fillRect(x-1,y-27,2,28)
    ctx.fillRect(x,y-27,20,14)
    ctx.fillStyle='white'
    for(let i=0;i<4;i++)for(let j=0;j<3;j++){
      if((i+j)%2===0)ctx.fillRect(x+1+i*4.5,y-26+j*4,4.5,4)
    }
    reserve(x+8,y-14,17)
  }
  for(const q of points){
    const {x,y,item}=q
    if(x<left-10||x>right+10||y<top-10||y>bottom+10)continue
    const active=item===focus,marked=item.id===target
    const primary=item.stop===focus.stop||marked
    const rad=active?r+2:primary?r:3.8
    const color=item.habitat?ochre:active?orange:item.visited?teal:item.stop?'#354865':ink
    const filled=active||item.visited||item.stop
    circle(x,y,rad+1,'#11395438')
    if(active)circle(x,y,rad+6,'#ff733940','#ed501d77')
    circle(x,y,rad,filled?color:item.habitat?'#fff1d4':'#f9fcfc',filled?'#fff':color,primary?1.8:1.1)
    if(rad>=8)glyph(marked&&!item.habitat?'flag':item.kind,x,y,rad*.77,filled?'#fff':color)
    else if(!filled)circle(x,y,2,color)
    reserve(x,y,rad)
    if(primary)pins.unshift({...q,rad,active})
    hits.push({item,x,y,rad:Math.max(rad+5,14)})
  }
  const {x,y}=player
  const heading=angle+player.yaw
  const size=clamp(scale*6,.66,1)
  reserve(x,y,size*13)
  circle(x,y,size*14,'#f2552738')
  ctx.save()
  ctx.translate(x,y);ctx.rotate(heading);ctx.scale(size,size)
  ctx.beginPath()
  ctx.moveTo(18,0);ctx.lineTo(-9,-9);ctx.lineTo(-5,0);ctx.lineTo(-9,9);ctx.closePath()
  ctx.lineWidth=3.5;ctx.strokeStyle='white';ctx.stroke()
  ctx.fillStyle='#eb4214';ctx.fill()
  ctx.restore()
  for(const {item,x,y,rad,active,entry} of pins){
    const h=active?14:small?9:11
    ctx.font=(active?'800 ':'650 ')+(active?small?13:16:small?11:14)+'px "PingFang SC","Microsoft YaHei",sans-serif'
    const w=Math.ceil(ctx.measureText(item.name).width/2)+(active?10:5)
    const side=item.x<0?-1:1,offset=rad+4
    const options=[]
    for(const gap of [0,17,34,54]){
      for(const sign of [side,-side]){
        options.push(box(x,y+sign*(offset+h+gap),w,h),box(x+sign*(offset+w+gap),y,w,h))
        for(const dir of [-1,1])options.push(box(x+dir*w,y+sign*(offset+h+gap),w,h))
      }
    }
    const at=options.find(room)
    if(!at)continue
    boxes.push(at)
    const dx=at.x-x,dy=at.y-y,d=Math.hypot(dx,dy)
    if(d>rad+24){
      ctx.lineWidth=1;ctx.strokeStyle=active?orange:'#355666bf'
      ctx.beginPath()
      ctx.moveTo(x+dx*rad/d,y+dy*rad/d)
      ctx.lineTo(at.x,at.y);ctx.stroke()
    }
    if(active){
      ctx.fillStyle=item.habitat?ochre:ink
      ctx.beginPath();ctx.roundRect(at.x-w,at.y-h,w*2,h*2,6);ctx.fill()
      ctx.fillStyle='#fff'
    }else{
      ctx.strokeStyle='#f6fcf9f2';ctx.lineWidth=4
      ctx.strokeText(item.name,at.x,at.y)
      ctx.fillStyle=item.habitat?ochre:item.visited?'#005951':ink
    }
    ctx.fillText(item.name,at.x,at.y)
    hits.push({item:entry?focus:item,...at})
  }
  if(!small){
    ctx.font='italic 600 11px Arial'
    ctx.strokeStyle='#eef6f7bf';ctx.lineWidth=3;ctx.fillStyle='#41637c'
    for(const {x,y,v} of levels){
      const at=box(x,y,24,9)
      if(!room(at))continue
      ctx.strokeText(v,x,y);ctx.fillText(v,x,y)
      boxes.push(at)
    }
  }
  return hits
}

function chart(canvas,world,choose){
  const ctx=canvas.getContext('2d'),touches=new Map()
  const head=canvas.parentElement.querySelector('header')
  const foot=canvas.parentElement.querySelector('footer')
  const scaleText=canvas.parentElement.querySelector('.atlas-scale')
  let paper,pose,state,points,focus,frame,hits=[],scale=1,angle=0,zoom=1,panX=0,panY=0
  let drag=false,raf=0,preview=false
  function project(q){
    const c=Math.cos(angle)*scale,s=Math.sin(angle)*scale
    return {x:frame.cx+panX+c*(q.s-world.length/2)-s*q.x,y:frame.cy+panY+s*(q.s-world.length/2)+c*q.x}
  }
  function draw(){
    raf=0
    if(!pose)return
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w||!h)return
    const ratio=clamp(window.devicePixelRatio,1,2)
    if(canvas.width!==Math.round(w*ratio))canvas.width=Math.round(w*ratio)
    if(canvas.height!==Math.round(h*ratio))canvas.height=Math.round(h*ratio)
    const top=head.offsetHeight,bottom=h-foot.offsetHeight
    const cx=w/2,cy=(top+bottom)/2
    frame={left:7,right:w-7,top,bottom,cx,cy}
    const pad=clamp(w*.055,24,60)
    const width=Math.max(1,w-2*pad),height=Math.max(1,bottom-top-36)
    const tall=height>width*1.06
    angle=tall?-Math.PI/2+.055:clamp((height/width-.23)*.58,0,.31)
    const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
    const across=world.width(0)*2
    scale=Math.min(width/(world.length*c+across*s),height/(world.length*s+across*c))*zoom
    if(preview&&focus.points){
      preview=false
      frameRun()
    }
    const limitX=(world.length*c+across*s)*scale/2
    const limitY=(world.length*s+across*c)*scale/2
    panX=clamp(panX,-limitX,limitX);panY=clamp(panY,-limitY,limitY)
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.clearRect(0,0,w,h)
    ctx.save()
    ctx.translate(cx+panX,cy+panY)
    ctx.rotate(angle);ctx.scale(scale,scale);ctx.translate(-world.length/2,0)
    paper??=terrain(world)
    paper.paint(ctx,scale,state.trace,focus)
    ctx.restore()
    if(focus.badge||focus.album)return
    const p=project(pose)
    const visible=points.filter(item=>item.activity===focus.activity&&item.habitat===focus.habitat).map(item=>({item,...project(item)}))
    visible.sort((a,b)=>priority(a.item)-priority(b.item))
    function priority(item){return item===focus?3:item.id===state.target?2:item.stop===focus.stop?1:0}
    const levels=paper.levels.map(level=>({...project(level),v:level.v}))
    const course=focus.points?.map(project)
    hits=waymarks(ctx,frame,visible,{...p,yaw:pose.yaw},focus,state.target,angle,scale,levels,course)
    const unit=[1000,500,200,100,50,20].find(d=>d*scale<86)||10
    scaleText.style.width=Math.round(unit*scale)+'px'
    scaleText.textContent=unit===1000?'1 km':unit+' m'
  }
  function render(){
    if(!raf)raf=requestAnimationFrame(draw)
  }
  function fit(){
    zoom=1;panX=panY=0;render()
  }
  function magnify(factor,x,y){
    const next=clamp(zoom*factor,1,focus.habitat?18:6)
    // Buttons zoom to the selection. A pinch or wheel stays anchored
    // to the point under the fingers or pointer.
    if(x===undefined){
      const q=project(focus)
      panX=(panX+frame.cx-q.x)*next/zoom
      panY=(panY+frame.cy-q.y)*next/zoom
    }else{
      panX+=(x-frame.cx-panX)*(1-next/zoom)
      panY+=(y-frame.cy-panY)*(1-next/zoom)
    }
    zoom=next
    if(zoom===1)fit()
    else render()
  }
  function position(e){
    const rect=canvas.getBoundingClientRect()
    return {x:e.clientX-rect.left,y:e.clientY-rect.top}
  }
  function hit({x,y}){
    let best,distance=Infinity
    for(const p of hits){
      const d=Math.hypot(x-p.x,y-p.y)
      if(p.w?Math.abs(x-p.x)<p.w&&Math.abs(y-p.y)<p.h:d<=p.rad&&d<=distance){
        best=p.item;distance=d
      }
    }
    return best
  }
  canvas.onwheel=e=>{
    e.preventDefault()
    const {x,y}=position(e)
    magnify(Math.exp(clamp(-e.deltaY*.002,-.5,.5)),x,y)
  }
  canvas.onpointerdown=e=>{
    if(e.button!==0)return
    canvas.setPointerCapture(e.pointerId)
    touches.set(e.pointerId,position(e))
    drag=touches.size>1
  }
  canvas.onpointermove=e=>{
    const p=position(e),q=touches.get(e.pointerId)
    if(!q){
      canvas.style.cursor=hit(p)?'pointer':'grab'
      return
    }
    const dx=p.x-q.x,dy=p.y-q.y
    if(!drag&&Math.hypot(dx,dy)<5)return
    drag=true
    canvas.style.cursor='grabbing'
    touches.set(e.pointerId,p)
    const other=[...touches.values()].find(point=>point!==p)
    if(other){
      const d=Math.hypot(q.x-other.x,q.y-other.y)
      if(d>8)magnify(Math.hypot(p.x-other.x,p.y-other.y)/d,(q.x+other.x)/2,(q.y+other.y)/2)
    }
    panX+=other?dx/2:dx;panY+=other?dy/2:dy
    render()
  }
  canvas.onpointerup=e=>{
    if(touches.delete(e.pointerId)&&!drag){
      const item=hit(position(e))
      if(item)choose(item)
    }
    canvas.style.cursor='grab'
  }
  canvas.onpointercancel=canvas.onlostpointercapture=e=>touches.delete(e.pointerId)
  // Frame each run from its actual start to its last checkpoint. The
  // overview button still restores the complete range for comparison.
  function frameRun(){
    const path=[focus,...focus.points].map(project)
    const xs=path.map(p=>p.x),ys=path.map(p=>p.y)
    const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys)
    const next=clamp(zoom*Math.min((frame.right-80)/(r-l||1),(frame.bottom-frame.top-72)/(b-t||1)),1,focus.habitat?16:4.5)
    panX=(panX+frame.cx-(l+r)/2)*next/zoom
    panY=(panY+frame.cy-(b+t)/2)*next/zoom
    scale*=next/zoom;zoom=next
  }
  const observer=new ResizeObserver(()=>{
    preview=!!focus.points
    fit()
  })
  return {
    open(p,data,items,selected){
      pose=p;state=data;points=items;focus=selected
      zoom=1;panX=panY=0;preview=!!focus.points
      draw();observer.observe(canvas)
    },
    hide(){
      observer.disconnect();cancelAnimationFrame(raf);raf=0;touches.clear()
      pose=null;state=null
    },
    focus(item){
      if(item.album||item.badge){
        if(!focus.album&&!focus.badge)fit()
        focus=item
        return
      }
      if(focus.points&&!item.points)fit()
      focus=item
      if(item.points){preview=true;render();return}
      const {x,y}=project(item)
      if(zoom>1&&(x<44||x>frame.right-44||y<frame.top+24||y>frame.bottom-24)){
        panX+=frame.cx-x;panY+=frame.cy-y
      }
      render()
    },
    fit,magnify
  }
}

export function createAtlas(world,{close,select,travel,challenge}){
  const root=document.createElement('section')
  root.id='atlas'
  root.hidden=true
  root.setAttribute('role','dialog')
  root.setAttribute('aria-modal','true')
  root.setAttribute('aria-labelledby','atlasName')
  root.innerHTML=`
    <div class="atlas-chart">
      <canvas aria-hidden="true"></canvas>
      <header>
        <div class="atlas-title">
          <strong id="atlasName">千岚山域</strong>
          <small>纵深 ${(world.length/1000).toFixed(1)} km <i></i> 落差 ${world.drop} m</small>
        </div>
        <div class="atlas-prize" hidden></div>
        <div class="album-title" hidden>${icon('album')} <strong id="atlasAlbum">千岚影集</strong><b></b></div>
        <button data-op="close" aria-keyshortcuts="Escape M">继续滑行 ${icon('back')}</button>
      </header>
      <div class="atlas-award" hidden>
        <svg width="0" height="0" aria-hidden="true"><defs>
          <linearGradient id="atlasGold" x2=".6" y2="1">
            <stop stop-color="#dc9353"/><stop offset=".28" stop-color="#fff6bf"/>
            <stop offset=".53" stop-color="#e9a153"/><stop offset=".86" stop-color="#ffedb1"/><stop offset="1" stop-color="#c0793c"/>
          </linearGradient>
          <linearGradient id="atlasGloss" x2=".32" y2="1">
            <stop stop-color="white" stop-opacity=".38"/><stop offset=".44" stop-color="white" stop-opacity=".08"/>
            <stop offset=".45" stop-color="#071f36" stop-opacity=".06"/><stop offset="1" stop-color="#081634" stop-opacity=".68"/>
          </linearGradient>
        </defs></svg>
        <div class="atlas-gem"></div><strong></strong><small></small>
        <div class="atlas-shelf"></div>
      </div>
      ${albumPage}
      <footer>
        <div class="atlas-key">
          <span>压雪道</span><span>索道</span><span class="atlas-track">滑行轨迹</span>
          <b class="atlas-scale"></b>
        </div>
        <div class="atlas-tools">
          <button data-op="fit" title="全览 0" aria-label="全览">${icon('fit')}</button>
          <button data-op="out" title="缩小 -" aria-label="缩小">${icon('minus')}</button>
          <button data-op="in" title="放大 +" aria-label="放大">${icon('plus')}</button>
        </div>
      </footer>
    </div>
    <div class="atlas-journal">
      <div class="atlas-tabs">
        <button data-op="places">景点 <b></b></button>
        <button data-op="stops">缆车站 <b></b></button>
        <button data-op="badges">徽章 <b></b></button>
        <button data-op="activities">挑战 <b></b></button>
        <button data-op="habitats">寻踪 <b></b></button>
        <button data-op="album">影集 <b></b></button>
      </div>
      <div class="atlas-sort">
        <span></span><button data-op="sort" title="切换排序">${icon('sort')} <b></b></button>
      </div>
      <div class="atlas-list" role="group" aria-label="山域探索"></div>
      <div class="atlas-profile"></div>
      <div class="atlas-detail" aria-live="polite">
        <div><strong></strong><small></small></div>
        <p></p>
        <div class="atlas-tracking" hidden></div>
        <div id="albumHint" hidden></div>
        <div class="atlas-goal" hidden></div>
        <button data-op="end" hidden>结束挑战</button>
        <button data-op="confirm"></button>
      </div>
      <div class="atlas-tips keyboard-tips">方向键选择 <i></i> Enter 确认 <i></i> Esc 继续</div>
      <div class="atlas-tips pad-tips">十字键选择 <i></i> A 确认 <i></i> B 继续</div>
    </div>`
  document.getElementById('game').append(root)
  const find=selector=>root.querySelector(selector)
  const op=key=>find('[data-op="'+key+'"]')
  const list=find('.atlas-list'),detail=find('.atlas-detail'),confirm=op('confirm')
  const award=find('.atlas-award'),shelf=find('.atlas-shelf'),end=op('end')
  const heading=find('.atlas-prize'),goal=find('.atlas-goal')
  const album=find('.atlas-album'),albumTitle=find('.album-title'),hint=find('#albumHint')
  const map=chart(find('canvas'),world,choose)
  const items=[...world.places.map(p=>({...p,stop:false})),...world.stops.map(p=>({...p,stop:true,kind:'stop'}))]
  const groups=[items.filter(i=>!i.stop),items.filter(i=>i.stop)]
  const tabs=['places','stops','badges','activities','habitats','album']
  const tab=item=>item.album?5:item.habitat?4:item.activity?3:item.badge?2:+item.stop
  let state,active,sort=0
  function order(){
    for(const group of [groups[0],groups[1],groups[4]])group.sort((a,b)=>{
      if(sort===1)return a.distance-b.distance
      if(sort===2&&a.visited!==b.visited)return (a.stop?-1:1)*(a.visited-b.visited)
      return a.s-b.s
    })
  }
  function collection(){
    shelf.replaceChildren()
    for(const item of groups[2]){
      const button=document.createElement('button')
      button.tabIndex=-1
      button.title=item.name
      button.setAttribute('aria-label',item.name)
      button.innerHTML=medal(item)
      button.onclick=()=>choose(item)
      shelf.append(button)
    }
  }
  function renderList(){
    tabs.forEach((key,i)=>op(key).setAttribute('aria-pressed',i===tab(active)))
    const group=groups[tab(active)]
    root.classList.toggle('show-medals',!!active.badge)
    root.classList.toggle('show-events',!!active.activity)
    root.classList.toggle('show-wild',!!active.habitat)
    root.classList.toggle('show-album',!!active.album)
    root.setAttribute('aria-labelledby',active.album?'atlasAlbum':active.habitat?'atlasAnimal':active.activity?'atlasTrial':'atlasName')
    heading.hidden=!(active.habitat||active.activity)
    album.hidden=albumTitle.hidden=hint.hidden=!active.album
    find('.atlas-title').hidden=!heading.hidden||!!active.album
    find('.atlas-track').textContent=active.habitat?'兽迹':active.activity?'挑战路线':'滑行轨迹'
    goal.hidden=!active.activity
    find('.atlas-tracking').hidden=!active.habitat
    award.hidden=!active.badge
    op('sort').hidden=!!(active.badge||active.activity||active.album)
    find('.atlas-sort span').textContent=active.album?'景点和寻踪照片':active.habitat?'沿兽迹寻找动物':active.activity?'选择挑战':active.badge?'山域徽章':active.stop?'已解锁可返回':'选择景点设为目标'
    find('.atlas-sort b').textContent=['沿途顺序','距离优先',active.stop?'已解锁优先':'未发现优先'][sort]
    if(active.badge)collection()
    list.replaceChildren()
    for(const item of group){
      const row=document.createElement('button')
      row.dataset.id=item.id
      row.onclick=()=>choose(item)
      list.append(row)
      const marked=item.id===(item.activity?state.activity:state.target)
      row.className=item.visited?'visited':''
      if(item.album){
        thumbnail(row,item,icon)
        if(marked){
          row.classList.add('has-flag')
          row.querySelector('span').insertAdjacentHTML('beforeend',icon('flag'))
        }
        continue
      }
      const status=item.activity?(marked?'进行中':grades[item.level]):item.badge?(item.visited?'已获得':'未获得'):
        marked?'目标':item.stop?(item.visited?'已解锁':'未解锁'):item.visited?'已发现':'未发现'
      const suffix=item.badge||item.activity?'':distance(item.distance)
      row.setAttribute('aria-label',item.name+', '+status+(suffix?', '+suffix:''))
      row.innerHTML='<i>'+icon(item.kind)+'</i><span></span><small>'+(suffix||status)+'</small>'
      if(item.activity)row.dataset.level=item.level
      row.querySelector('span').textContent=item.name
      if(marked||item.visited&&!item.activity||item.stop){
        const symbol=marked?'flag':item.visited?'tick':'lock'
        row.classList.add('has-'+symbol)
        row.querySelector('span').insertAdjacentHTML('beforeend',icon(symbol))
      }
    }
  }
  function renderDetail(){
    const group=groups[tab(active)]
    const row=list.children[group.indexOf(active)]
    for(const button of list.children){
      button.setAttribute('aria-pressed',button===row)
      button.tabIndex=button===row?0:-1
    }
    // The caption can wrap to an extra line, changing how many rows fit.
    renderSelection()
    row.scrollIntoView({block:'nearest',inline:'nearest'})
    return row
  }
  function renderSelection(){
    confirm.disabled=!!active.stop&&!active.visited
    end.hidden=!(active.activity&&active.id===state.activity)
    if(active.album){
      displayPage(album,active,icon)
      detail.querySelector('strong').textContent=active.name
      detail.querySelector('small').textContent=(active.animal?'寻踪':'景点')+' / '+(active.shot?'已收录':'待拍摄')
      hint.innerHTML=photoHint(active.animal)
      confirm.innerHTML=icon('flag')+(state.target===active.id?'取消目标':'设为目标')
      return
    }
    if(active.activity){
      const label=active.level?grades[active.level]:'挑战'
      heading.innerHTML=prize(active)+'<div><strong id="atlasTrial"></strong><small></small></div>'
      heading.querySelector('strong').textContent=active.name
      const unit={slalom:' 个风环',trick:' 个光环',sprint:' 道旗门'}
      heading.querySelector('small').textContent=label+' / '+active.points.length+unit[active.kind]
      find('.atlas-profile').innerHTML=profile(world,active)
      detail.querySelector('strong').textContent='起点 / '+active.station
      detail.querySelector('small').textContent='个人最佳 / '+active.record
      detail.querySelector('p').textContent=active.description
      goal.replaceChildren()
      for(const part of active.goal.split(' / ')){
        const grade=document.createElement('span')
        grade.textContent=part
        if(goal.childElementCount)goal.append(' / ')
        goal.append(grade)
      }
      confirm.textContent=end.hidden?'前往起点开赛':'回到起点重试'
      return
    }
    if(active.badge){
      find('.atlas-gem').innerHTML=medal(active)
      award.querySelector('strong').textContent=active.name
      award.querySelector('small').innerHTML=active.visited?icon('tick')+' 已获得':icon('lock')+' 未获得'
      for(const [i,button] of [...shelf.children].entries())button.setAttribute('aria-pressed',i===active.number-1)
      detail.querySelector('strong').textContent='获得条件'
      detail.querySelector('small').textContent=active.goal
      detail.querySelector('p').textContent=''
      confirm.innerHTML='继续滑行 '+icon('back')
      return
    }
    detail.querySelector('strong').textContent=active.name
    const status=active.stop?(active.visited?'已解锁':'未解锁'):(active.visited?'已发现':'未发现')
    const altitude=Math.round(world.altitude+world.height(active.x,active.s))
    detail.querySelector('small').textContent=status+' / 海拔 '+altitude+' m / 距离 '+distance(active.distance)
    if(active.habitat){
      const side=sideOf(active)
      heading.innerHTML=wildlife(active)+'<div><strong id="atlasAnimal"></strong><small></small></div>'
      heading.querySelector('strong').textContent=active.name
      heading.querySelector('small').textContent=status+' / 海拔 '+altitude+' m'
      const lane=['西线','中线','东线'][active.lane]
      detail.querySelector('small').textContent=lane+side+'侧 '+distance(Math.abs(active.offset))+' / '+distance(active.radius)+' 内可发现'
      const hint=find('.atlas-tracking')
      hint.innerHTML=icon('wild')+`<div><span class="keyboard-tips">按 ${active.side<0?'A':'D'} 向${side}转</span><span class="pad-tips">向${side}推左摇杆</span><span class="wild-touch">向${side}滑动转向</span>, 离开雪道后跟着足迹滑行.</div>`
    }
    detail.querySelector('p').textContent=active.stop?
      active.visited?'返回缆车站, 从这里开始新的滑行.':'滑到缆车站附近即可解锁返回点.':active.description
    const cancel=state.target===active.id
    confirm.innerHTML=active.stop?icon('stop')+(active.visited?'返回此站':'尚未解锁'):
      icon('flag')+(cancel?'取消目标':'设为目标')
  }
  function choose(item,focus=false){
    const change=tab(active)!==tab(item)
    active=item
    if(change)renderList()
    const row=renderDetail()
    if(focus)row.focus({preventScroll:true})
    map.focus(item)
  }
  function switchTo(index,focus=false){
    if(tab(active)===index)return
    const group=groups[index]
    const target=index===3?state.activity:state.target
    const preferred=index===5?group.find(item=>item.shot)||group.find(item=>item.id===active.id):
      index===3?group[0]:group.find(item=>item.visited===(index===1||index===2))
    choose(group.find(item=>item.id===target)||preferred||group[0],focus)
  }
  function accept(){
    if(active.activity)return challenge(document.activeElement===end?null:active.id)
    if(active.badge)return close()
    if(active.stop){
      if(active.visited)travel(active.id)
    }else select(state.target===active.id?null:active.id)
  }
  function navigate(action){
    if(root.hidden)return
    if(action==='cancel')close()
    if(action==='confirm')accept()
    if(action==='left'||action==='right'){
      const available=tabs.map((_,i)=>i).filter(i=>groups[i].length)
      const i=available.indexOf(tab(active))+(action==='left'?-1:1)
      switchTo(available[(i+available.length)%available.length],true)
    }
    if(action==='next'||action==='prev'){
      if(!end.hidden){
        if(action==='next'&&document.activeElement!==end)return end.focus({preventScroll:true})
        if(action==='prev'&&document.activeElement===end)return choose(active,true)
      }
      const all=groups.flat()
      choose(all[(all.indexOf(active)+(action==='next'?1:-1)+all.length)%all.length],true)
    }
  }
  op('close').onclick=()=>close()
  tabs.forEach((key,i)=>op(key).onclick=()=>switchTo(i,true))
  op('sort').onclick=()=>{
    sort=(sort+1)%3
    order();renderList();renderDetail()
  }
  op('fit').onclick=map.fit
  op('in').onclick=()=>map.magnify(1.5)
  op('out').onclick=()=>map.magnify(1/1.5)
  end.onclick=()=>challenge(null)
  confirm.onclick=()=>active.activity?challenge(active.id):accept()
  function keydown(e){
    e.stopImmediatePropagation()
    if(e.isComposing||e.metaKey||e.ctrlKey||e.altKey)return
    const k=e.code
    if(k==='Tab'){
      const controls=[...root.querySelectorAll('button:not(:disabled)')].filter(b=>b.tabIndex===0&&b.offsetWidth)
      const i=controls.indexOf(document.activeElement)
      controls[(i+(e.shiftKey?-1:1)+controls.length)%controls.length].focus()
      e.preventDefault()
      return
    }
    const action={Escape:'cancel',KeyM:'cancel',ArrowUp:'prev',ArrowDown:'next',ArrowLeft:'left',ArrowRight:'right'}[k]
    if(action){
      e.preventDefault()
      if(!e.repeat||action==='next'||action==='prev')navigate(action)
    }else if(k==='Enter'||k==='NumpadEnter'||k==='Space'){
      e.preventDefault()
      if(e.repeat)return
      if(e.target.dataset?.op)e.target.click()
      else accept()
    }else if(!active.badge&&!active.album&&(k==='Minus'||k==='Equal'||k==='Digit0')){
      e.preventDefault()
      if(k==='Digit0')map.fit()
      else map.magnify(k==='Equal'?1.5:1/1.5)
    }
  }
  function open(p,data){
    state=data
    for(const item of items){
      item.visited=(item.stop?state.unlocked:state.found).has(item.id)
      item.distance=Math.hypot(p.x-item.x,p.s-item.s)
    }
    groups[2]=(state.challenges??[]).map((item,i)=>({...item,badge:true,number:i+1,
      kind:item.id==='lift'?'stop':item.id,visited:state.medals.has(item.id)}))
    groups[3]=(state.activities??[]).map(item=>({...item,activity:true,visited:item.level>0}))
    groups[4]=(state.habitats??[]).map(site=>({...site,habitat:true,points:animalRoute(world,site),
      visited:state.sightings.has(site.id),distance:Math.hypot(p.x-site.x,p.s-site.s)}))
    groups[5]=albumEntries(world,state)
    root.classList.toggle('has-wildlife',groups[4].length>0)
    root.classList.toggle('has-album',groups[5].length>0)
    order()
    for(const [i,key] of tabs.entries()){
      const group=groups[i]
      op(key).hidden=!group.length
      op(key).querySelector('b').textContent=group.filter(item=>item.visited).length+'/'+group.length
    }
    albumTitle.querySelector('b').textContent=op('album').querySelector('b').textContent
    const suggested=state.target??state.suggested
    active=groups[4].find(item=>item.id===suggested)||groups[0].find(item=>item.id===suggested)||groups[0].find(item=>!item.visited)||groups[0][0]
    root.hidden=false
    renderList()
    renderDetail().focus({preventScroll:true})
    map.open(p,state,items.concat(groups[3],groups[4]),active)
    window.addEventListener('keydown',keydown,true)
  }
  function hide(){
    window.removeEventListener('keydown',keydown,true)
    root.hidden=true
    state=null
    map.hide()
  }
  return {open,hide,navigate,dispose(){hide();root.remove()}}
}
