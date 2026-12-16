import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {turnLine} from './turnline.js'
import {buildTurnSign,signSite,signPost} from './turnsign.js'
import {buildGantry,postOffset} from './gantry.js'
import {finishTiming} from './timing.js'
import {clamp,gateHeight,smooth,takeoff} from './world.js'
import {mountainWind} from './wind.js'
import {nightLight} from './lamplight.js'
import {sightline,panelGLSL} from './sightline.js'
import {stands} from './stands.js'
import {safetyNet} from './net.js'

export const gateWidth=1.98
const clothHeight=1.07,clothTop=gateHeight-.19

// Seams, webbing and print live on the same fabric as the folds.
function fabric(style,color){
  const c=document.createElement('canvas').getContext('2d')
  const jump=style==='jump'
  const w=jump?360:style==='gate'?768:style==='end'?2048:1024,h=jump?704:style==='gate'?416:256
  c.canvas.width=style==='trail'?h:w
  c.canvas.height=style==='trail'?w:h
  if(style==='trail'){c.translate(0,w);c.rotate(-Math.PI/2)}
  c.fillStyle=color;c.fillRect(0,0,w,h)
  if(style==='trail'){
    c.save();c.transform(1,0,-.19,1,28,0)
    c.fillStyle='white'
    c.beginPath();c.moveTo(62,192);c.lineTo(163,48);c.lineTo(250,192)
    c.lineTo(194,192);c.lineTo(158,124);c.lineTo(116,192);c.fill()
    c.font='900 98px Arial';c.fillText('ALPENGLOW',270,166,710)
    c.restore()
  }else if(jump){
    // A pair of rising chevrons on a short, tapered orange pennant.
    c.fillStyle='#10243e'
    c.fillRect(0,0,w,54)
    c.fillRect(0,h-182,w,182)
    c.fillStyle='#ffb324'
    c.fillRect(0,54,w,16)
    c.fillRect(0,h-182,w,18)
    c.fillStyle='#fff'
    for(const y of [104,286]){
      c.beginPath()
      c.moveTo(38,y+113);c.lineTo(180,y);c.lineTo(322,y+113)
      c.lineTo(322,y+205);c.lineTo(180,y+99);c.lineTo(38,y+205);c.fill()
    }
    for(let j=-2;j<=2;j++){
      const x=180+52*j
      c.beginPath()
      c.moveTo(x-32,641);c.lineTo(x+1,581);c.lineTo(x+32,581);c.lineTo(x-1,641);c.fill()
    }
  }else if(style==='end'){
    c.fillStyle='white'
    for(let y=0;y<4;y++)for(let x=0;x<32;x++){
      if((x+y)%2===0 && (x<8||x>=24))c.fillRect(x*64,y*64,64,64)
    }
    c.font='900 170px Arial';c.textAlign='center';c.fillText('FINISH',w/2,188)
  }else{
    c.fillStyle='#101f4782';c.fillRect(0,0,51,h);c.fillRect(w-51,0,51,h)
    c.fillStyle='#f8ffff'
    for(let i=0;i<2;i++){
      const x=100+i*265
      c.beginPath();c.moveTo(x,49);c.lineTo(x+176,49);c.lineTo(x+304,h/2)
      c.lineTo(x+176,h-49);c.lineTo(x,h-49);c.lineTo(x+128,h/2);c.fill()
    }
    c.fillRect(w-53,0,26,h)
  }
  for(let y=0;y<h;y+=4){
    c.fillStyle='#0000000b';c.fillRect(0,y,w,1)
  }
  c.strokeStyle='#1020334d';c.lineWidth=18;c.strokeRect(9,9,w-18,h-18)
  c.strokeStyle='#ffffff9c';c.lineWidth=3;c.setLineDash([7,5]);c.strokeRect(13,13,w-26,h-26)
  c.strokeStyle='#ffffff54';c.lineWidth=2;c.setLineDash([]);c.strokeRect(20,20,w-40,h-40)
  const map=new T.CanvasTexture(c.canvas)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4
  const mat=new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide,shadowSide:T.DoubleSide})
  // Arrows point towards the opening from either side. Lettering is printed
  // separately on each face so the finish sign also reads from behind.
  mat.defines=style==='gate'?{GATE:1}:{TWO_PRINTS:1}
  if(jump)mat.defines.TAKEOFF=1
  mat.forceSinglePass=true
  return mat
}

// Tiny diffusers on the inner gate poles and trail markers. Keep their
// haloes depth tested against the hillside, trees and athlete. The core
// remains legible down to one pixel on a distant bend.
export function markerLights(scene,markers,focus={value:new T.Vector4(0,0,0,0)}){
  const positions=new T.BufferAttribute(new Float32Array(markers.length*3),3).setUsage(T.DynamicDrawUsage)
  const colors=new T.BufferAttribute(new Float32Array(markers.length*3),3)
  const hinges=new T.BufferAttribute(new Float32Array(markers.length*2),2)
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',positions)
  geometry.setAttribute('tint',colors)
  geometry.setAttribute('hinge',hinges)
  const surface={value:new T.Vector2()}
  const glow=new T.Points(geometry,new T.ShaderMaterial({
    uniforms:{surface,racer:focus},transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    vertexShader:panelGLSL+`
      uniform vec2 surface;
      attribute vec2 hinge;
      attribute vec3 tint;
      varying vec3 lamp;
      void main(){
        vec4 v=modelViewMatrix*vec4(position,1.);
        float d=-v.z;
        float scale=surface.y*projectionMatrix[1][1]*.5/max(1.,d);
        gl_PointSize=clamp(scale,17.,96.);
        lamp=tint*smoothstep(2.,5.,d)*(1.-smoothstep(68.,222.,d));
        if(hinge.y<0.)lamp*=panelOpacity(hinge);
        // Shift the diffuser to the visible side of its own cylinder.
        v.xyz-=normalize(v.xyz)*.064;
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader:`
      varying vec3 lamp;
      void main(){
        vec2 p=2.*gl_PointCoord-1.;
        float r=dot(p,p);
        float light=.97*exp(-73.*r)+.287*exp(-6.1*r);
        gl_FragColor=vec4(lamp,light);
      }`
  }))
  glow.onBeforeRender=renderer=>renderer.getDrawingBufferSize(surface.value)
  glow.frustumCulled=false
  glow.renderOrder=1
  scene.add(glow)
  markers.forEach(({gate,red,item,x},i)=>{
    if(gate)hinges.setXY(i,item.x??x,-item.s)
    const k=gate?1.:.67
    if(item.jump)colors.setXYZ(i,1,.53,.095)
    else colors.setXYZ(i,red?k:k*.14,red?.38*k:.67*k,red?.105*k:k)
  })
  return enabled=>{
    glow.visible=enabled
    if(!enabled)return
    let dirty=false
    for(let i=0;i<markers.length;i++){
      const m=markers[i],{angle,s}=m.item
      if(angle===m.last)continue
      m.last=angle
      const h=m.height??(m.gate?2.42:1.75)
      positions.setXYZ(i,m.x,m.y+h*Math.cos(angle),-s-h*Math.sin(angle))
      dirty=true
    }
    if(dirty)positions.needsUpdate=true
  }
}

const graphite=0x24344a,ice=0xf1f6ff
function posts(height,radius,color,width=0,side=0){
  const parts=[]
  for(const x of width?[-width/2,width/2]:[0]){
    function tube(base,h,r,c){
      const g=new T.CylinderGeometry(r,r,h,9).translate(x,base+h/2,0)
      const tint=new T.Color(c)
      const rgb=new Float32Array(g.attributes.position.count*3)
      for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i)
      g.setAttribute('color',new T.BufferAttribute(rgb,3))
      parts.push(g)
    }
    const inner=x*side<0
    tube(-.035,height+.035,inner?radius*1.22:radius,color)
    tube(-.045,.18,radius*1.55,graphite)
    tube(.14,.055,radius*1.29,ice)
    tube(height-.033,.07,radius*1.29,graphite)
    if(side){
      // The two reinforced sleeves coincide with the edges of the fabric.
      const foot=clothTop-clothHeight
      tube(foot-.02,clothHeight+.04,radius*1.39,color)
      for(const y of [foot-.09,clothTop+.03])tube(y,.065,radius*1.38,ice)
      if(inner){
        tube(.33,.77,radius*1.38,color)
        for(const y of [.34,.87])tube(y,.205,radius*1.43,ice)
      }
    }else if(height<2){
      tube(height-.42,.21,radius*1.05,ice)
    }else if(!width){
      for(const y of [.12,.55,.98])tube(height*y-.025,.05,radius*1.25,ice)
    }
  }
  const model=mergeGeometries(parts)
  for(const g of parts)g.dispose()
  return model
}

// Deform a single mesh so front, reverse and shadow stay aligned. The
// wind and the hinge have an absolute phase, including on a replay seek.
function sheet(item,mat,phase,{side=0,height=0,flip=false,finish=false}={}){
  const cols=finish?72:side?7:18,rows=side?16:5,stride=cols+1
  const g=new T.PlaneGeometry(1,1,cols,rows)
  const pos=g.attributes.position,uv=g.attributes.uv
  if(flip)for(let i=0;i<uv.count;i++)uv.setX(i,1-uv.getX(i))
  const light=new T.BufferAttribute(new Float32Array(pos.count*3),3).setUsage(T.DynamicDrawUsage)
  g.setAttribute('color',light)
  pos.setUsage(T.DynamicDrawUsage)
  g.attributes.normal.setUsage(T.DynamicDrawUsage)
  const mesh=new T.Mesh(g,mat)
  mesh.castShadow=mesh.receiveShadow=true
  item.group.add(mesh)
  const wind={},x=item.x,s=item.s

  // Integrate along each horizontal strip starting at the sleeve. The
  // edge on the upwind side folds further round without stretching the
  // fabric. The top stays taut while the lower corner can snap in a gust.
  function pennant(t,weather,upright,tipped){
    const {x:cross,z,power}=mountainWind(t,weather,x,s,wind)
    const push=(.42*z+(side>0?.047:.008)*cross)*upright
    const flutter=(.21+.46*power)*(side>0?1:.86)*(1-.82*Math.max(0,tipped))
    for(let k=0;k<=rows;k++){
      const v=1-k/rows,hem=(item.jump?.095:.045)*(1-v)
      const span=item.jump?.314+.062*v:.177+.052*v
      const span2=(height/cols)**2*(span*span+hem*hem)
      // Once down, the free end drapes below the high tip of the rod.
      const pressure=push+(.043-.36*v)*tipped
      const loose=1-.62*v*v
      const billow=phase+4.73*t+5.3*v+.52*cross
      const curl=phase*.61+8.26*t-11.7*v+.68*z
      const lift=.014*Math.sin(billow-3.1)
      let dx=0,dz=0,lastY=0
      for(let j=0;j<=cols;j++){
        const free=j/cols,i=k*stride+(side>0?cols-j:j)
        const fold=Math.sin(billow-4.7*free)+.39*Math.sin(curl-8.8*free)
        const y=height*(.115+.87*v+free*(hem+loose*flutter*(lift+.009*fold)))
        if(j){
          // The maximum vertical step is less than the strip pitch.
          const length=Math.sqrt(span2-(y-lastY)**2)
          const bend=pressure*(.42+.79*free)+loose*flutter*(.35+.65*free)*fold
          const angle=T.MathUtils.clamp(bend,-1,1)
          dx-=side*length*Math.cos(angle)
          dz+=length*Math.sin(angle)
        }
        lastY=y
        const shade=.91+.25*free*flutter*fold
        pos.setXYZ(i,dx,y,dz)
        light.setXYZ(i,shade,shade,shade)
      }
    }
  }

  // Both ends of the gate cloth are tied to the poles. As they fold,
  // normal pressure falls away and the loose centre lifts off the snow.
  // The finish hangs from its top seam. Sample all along the truss so a
  // gust can reach the two wings at different times.
  function panel(t,weather,upright,tipped){
    const width=finish?30:gateWidth
    if(!finish)mountainWind(t,weather,x,s,wind)
    for(let j=0;j<=cols;j++){
      const u=j/cols,dx=(u-.5)*width
      if(finish)mountainWind(t,weather,x+dx,s,wind)
      const slack=j===cols?0:Math.sin(Math.PI*u)
      const pressure=(.53*wind.z+.048*wind.x)*upright+.58*tipped
      const ripple=(.43+.57*wind.power)*(1-.64*Math.max(0,tipped))
      const wave=phase+(finish?45:8.3)*u-(finish?3.7:5.2)*t-.59*wind.x
      const crease=1.87*wave+.78*t+.49*wind.z
      for(let k=0;k<=rows;k++){
        const i=k*stride+j,v=1-k/rows
        const loose=slack*(finish?1-v:1)
        const fold=ripple*(Math.sin(wave+1.94*v)+.36*Math.sin(crease-2.6*v))
        const drift=finish?.023*wind.x*loose:0
        const y=(finish?6.3:clothTop-.5*clothHeight)+(v-.5)*(finish?3.2:clothHeight)
          +loose*(finish?.34:.043)*(.49*fold-.95+.15*pressure)
        const z=(finish?.09:0)+loose*(finish?.25:.094)*(.71*pressure+(1.03-.31*v)*fold)
        const shade=.9+.18*loose*fold
        pos.setXYZ(i,dx+drift,y,z)
        light.setXYZ(i,shade,shade,shade)
      }
    }
  }
  const deform=side?pennant:panel
  return (t,weather)=>{
    deform(t,weather,Math.max(0,Math.cos(item.angle)),Math.sin(item.angle))
    pos.needsUpdate=light.needsUpdate=true
    g.computeVertexNormals()
  }
}

// Each racer crosses a hinge at most once per descent. The impulse and
// the time the tails cleared it suffice for any later replay sample.
function brushes(count){
  const power=new Float64Array(count),release=new Float64Array(count)
  let s=-1,x,air,recoveries,last,crossing
  function prepare(p){
    if(s>=0&&(!p||p.idle||p.s<s||p.recoveries!==recoveries)){
      power.fill(0)
      s=-1
    }
  }
  function remember(p,t){
    if(!p||p.idle)return
    s=p.s;x=p.x;air=p.air;recoveries=p.recoveries;last=t
  }
  function sample(item,i,p,t,replay){
    crossing=null
    if(!p||p.idle)return 0
    const ds=item.s-p.s
    if(ds>1.28||ds< -45)return 0
    // Predict a brush with the tips, then lock in the actual contact
    // from the swept segment. Neither skier's motion or score changes.
    if(ds>0||(!replay&&s>=0&&s<item.s)){
      const u=ds>0?0:(item.s-s)/(p.s-s)
      const at=ds>0?p.x+Math.tan(p.yaw)*ds:x+(p.x-x)*u
      const above=ds>0?p.air:air+(p.air-air)*u
      const edge=Math.abs(at-item.x)-item.width/2
      const height=item.height
      const load=(1-smooth((edge-.12)/.5))*(1-smooth((above-height+.94)/.91))
      const hit=item.limit*load
      if(ds>0)return hit*smooth(1-ds/1.28)
      power[i]=hit
      release[i]=t
      // Only a swept crossing releases snow. The bend on approach can
      // still be cancelled if the racer turns away or clears the pole.
      const dt=t-last
      if(load>.025&&p.speed>0&&dt>0&&dt<=.1&&p.s-s<=45*dt+.46){
        crossing={at,time:last+dt*u,load,speed:p.speed}
      }
    }
    if(!power[i])return 0
    if(!replay&&ds> -2.6)release[i]=t
    const age=Math.max(0,t-release[i]-.08)
    if(age>1)return 0
    return power[i]*Math.exp(-5.8*age)*(Math.cos(15*age)+.387*Math.sin(15*age))
  }
  return {prepare,remember,sample,release,get crossing(){return crossing}}
}

// Steer the sound, shoulder and burst from the nearer foot of the panel.
// A second skier cannot strike the same piece of fabric at full height
// while it is still flat on the slope.
function contact(item,i,pass,rival,previous){
  const {at,time,load,speed}=pass
  const strength=load*(.18+.82*clamp(speed/31))*(1-smooth(previous/item.limit))
  if(strength<.025)return
  const {kind,s}=item
  const offset=kind==='sign'?signPost:kind==='gate'?gateWidth/2:0
  const axis=item.group?.matrix.elements[12]??item.x
  const x=axis+(at<axis?-offset:offset)
  const side=at<x?1:-1
  const fabric=kind==='flag'||kind==='gate'
  const cloth=fabric?.32+.68*smooth(Math.abs(x-at)/.64):0
  const seed=(Math.imul(i+1,0x45d9f3b)^(rival?0x9b1:0))>>>0
  return {kind,x,s,time,side,strength,speed,seed,rival,cloth}
}

export function piste(scene,w,onContact){
  if(!w.gates.length)return ()=>{}
  const solid=new T.MeshLambertMaterial({vertexColors:true})
  const trail=fabric('trail','#ff491b'),end=fabric('end','#152e49')
  const red=fabric('gate','#ff2517'),blue=fabric('gate','#005ee4')
  const focus={value:new T.Vector4(0,0,0,0)}
  const night=nightLight(scene)
  for(const mat of [solid,trail,end,red,blue])sightline(mat,focus,night,scene.userData.beam)
  const net=safetyNet(scene,w,focus)
  const cheer=stands(scene,w,focus)

  const items=[],markers=[]
  function place(x,s,width,model,kind='sign',height=gateHeight){
    const y0=w.height(x-width/2,s),y1=w.height(x+width/2,s)
    const group=new T.Group()
    group.matrixAutoUpdate=false
    if(model){
      const frame=new T.Mesh(model,solid)
      frame.castShadow=frame.receiveShadow=true
      group.add(frame)
    }
    scene.add(group)
    const item={x,s,width,group,kind,height,angle:0}
    item.rotate=angle=>{
      item.angle=angle
      group.matrix.makeRotationX(-angle)
      // Keep both hinge pins planted even on a banked turn.
      if(width)group.matrix.elements[1]=(y1-y0)/width
      group.matrix.setPosition(x,(y0+y1)/2,-s)
      group.matrixWorldNeedsUpdate=true
    }
    item.rotate(0)
    items.push(item)
    return item
  }
  function banner(x,s,side,scale){
    const h=4.15*scale
    const item=place(x,s,0,posts(h,.042,graphite),'flag',h)
    item.wave=sheet(item,trail,s*.13+side,{side,height:h})
    item.x-=side*.1*h
    item.width=.2*h
  }
  // Frame the first gate from the launch platform, including the outer
  // sleeve on the far side of the turn.
  const first=w.gates[0]
  const outward=Math.abs(first.x-w.center(32))+first.r+gateWidth
  for(const side of [-1,1]){
    banner(w.center(21)+side*Math.max(10.1,.4*outward+2.5),21,side,1.02)
    banner(w.center(32)+side*Math.max(10.8,.45*outward+1.9),32,side,.91)
    for(let s=260;s<w.length;s+=420)banner(w.center(s)+side*(w.width(s)-1.6),s,side,.88)
    banner(w.center(w.length)+side*13,w.length-11,side,1.3)

    const n=Math.ceil((w.length-36)/22)
    const marks=new T.InstancedMesh(posts(1.78,.043,side===1?0xff501b:0x0c6cb1),solid,n)
    marks.castShadow=marks.receiveShadow=true
    marks.instanceMatrix.setUsage(T.DynamicDrawUsage)
    const matrix=new T.Matrix4()
    for(let i=0;i<n;i++){
      const s=36+i*22
      const x=w.center(s)+side*(w.width(s)-.45),y=w.height(x,s)
      const item={x,s,width:0,angle:0,kind:'marker',height:1.78}
      item.rotate=angle=>{
        item.angle=angle
        marks.setMatrixAt(i,matrix.makeRotationX(-angle).setPosition(x,y,-s))
        marks.instanceMatrix.needsUpdate=true
      }
      item.rotate(0)
      items.push(item)
      markers.push({item,x,y,red:side===1})
    }
    scene.add(marks)
  }

  const supports=[0xff271b,0x005afd].map(color=>[-1,1].map(side=>posts(gateHeight,.043,color,gateWidth,side)))
  for(const [i,q] of w.gates.entries()){
    const line=turnLine(w,q)
    if(line){
      const site=signSite(w,q,line)
      if(site){
        const item=place(site.x,site.s,site.width)
        buildTurnSign(item.group,solid,line.side)
      }
    }
    for(const side of [-1,1]){
      const item=place(q.x+side*(q.r+gateWidth/2),q.s,gateWidth,supports[i%2][side>0?1:0],'gate')
      item.wave=sheet(item,i%2?blue:red,i*.87+side,{flip:side===1})
      const x=q.x+side*q.r
      markers.push({item,x,y:w.height(x,q.s),red:i%2===0,gate:true,height:gateHeight-.03})
    }
  }
  // The crest is beyond the painted takeoff point. Carry the cloth
  // outside each pole, leaving an open view of the landing between them.
  if(w.takeoff){
    const jump=fabric('jump','#ff6205')
    sightline(jump,focus,night,scene.userData.beam)
    const tall=1.52,short=.96
    const rods=new Map()
    for(let k=0,s=takeoff.first;s<w.length-80;s+=takeoff.spacing,k++){
      // Keep a nearby gate in sight, even from under the helmet.
      const h=w.gates.some(g=>Math.abs(g.s-s)<8)?short:tall
      if(!rods.has(h))rods.set(h,posts(h,.041,0xff6800))
      for(const side of [-1,1]){
        const x=w.center(s)+takeoff.offset(k)+side*takeoff.post
        const item=place(x,s,0,rods.get(h),'flag',h)
        item.jump=true
        item.group.name='takeoff'
        item.wave=sheet(item,jump,s*.13+side,{side:-side,height:h})
        item.width=.345*h
        item.x+=side*item.width/2
        markers.push({item,x,y:w.height(x,s),height:h})
      }
    }
  }
  const finish=place(w.center(w.length),w.length,30)
  buildGantry(finish.group,solid)
  const timing=finishTiming(scene,w,finish.group,solid,focus)
  finish.wave=sheet(finish,end,0,{finish:true})
  for(const item of items){
    item.wave?.(0,scene.userData.weather??0)
    // Allow the hinges to fold just above the local slope.
    const {x,s}=item
    item.limit=(item.jump?1.44:1.47)+Math.atan((w.height(x,s)-w.height(x,s+2))/2)
  }

  const light=markerLights(scene,markers,focus)
  const player=brushes(items.length),other=brushes(items.length)
  return (p,t,behind=32,replay=false,rival=null,official=null)=>{
    // At a wide finish the last frame can put a whole padded leg
    // through the rider. Clear the near support in the colour pass.
    const post=replay&&p.done&&Math.abs(Math.abs(p.x-finish.x)-postOffset)<1.65
    focus.value.set(p.x,p.y+.84-p.sink,-p.s,post?-1:replay||p.idle?0:1)
    const weather=p.weather??scene.userData.weather??0
    if(p.idle)rival=null
    net(p,t,weather,behind,rival)
    cheer(p,t,rival)
    if(!replay){
      player.prepare(p)
      other.prepare(rival)
    }
    for(let i=0;i<items.length;i++){
      const item=items[i]
      const ds=item.s-p.s
      if(item.group)item.group.visible=ds>=-behind&&ds<445
      if(item===finish){
        if(item.group.visible){
          item.wave(t,weather)
          timing(p,official)
        }
        continue
      }
      let angle=player.sample(item,i,p,t,replay)
      const second=other.sample(item,i,rival,t,replay)
      if(onContact&&(player.crossing||other.crossing)){
        const local=player.crossing
        let prior=0
        if(local&&!other.crossing&&rival?.s>=item.s)prior=second
        if(!local&&ds<=0)prior=angle
        const event=contact(item,i,local||other.crossing,!local,prior)
        if(event)onContact(event,p)
      }
      if(second){
        // One hinge, one angle. The player takes priority during contact.
        // A second pass can interrupt the spring without doubling its bend.
        if(!angle)angle=second
        else if(ds>0||t>player.release[i]+.08){
          if(ds>0||rival.s<item.s)angle=Math.max(angle,second)
          else if(other.release[i]>player.release[i])angle=second
        }
      }
      if(item.angle!==angle)item.rotate(angle)
      // Sample after the hinge, even on an out-of-order photo seek.
      if(item.group?.visible)item.wave?.(t,weather)
    }
    light(weather===3)
    if(!replay){
      player.remember(p,t)
      other.remember(rival,t)
    }
  }
}
