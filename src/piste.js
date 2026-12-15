import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {smooth} from './world.js'
import {nightLight} from './lamplight.js'
import {lightSurface} from './headlamp.js'

export const gateWidth=1.98
const gateHeight=2.74,clothHeight=1.07,clothTop=gateHeight-.19

// Seams, webbing and print live on the same fabric as the folds.
function fabric(style,color){
  const c=document.createElement('canvas').getContext('2d')
  const w=style==='gate'?768:style==='end'?2048:1024,h=style==='gate'?416:256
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
  mat.forceSinglePass=true
  return mat
}

// A struck panel can spring back up between the skier and the chase
// camera. Use the fixed hinge line so the cloth, both rods and the light
// clear together, even when the top of a rod swings downhill.
const panelGLSL=`
  uniform vec4 racer;
  float panelOpacity(vec2 hinge){
    float passed=hinge.y-racer.z;
    vec2 arm=cameraPosition.xz-racer.xz;
    if(racer.w<.5||passed<=0.||arm.y<2.)return 1.;
    vec2 delta=hinge-racer.xz;
    float side=abs(dot(delta,vec2(arm.y,-arm.x)))/length(arm);
    float overlap=1.-smoothstep(1.6,3.6,side);
    return 1.-overlap*smoothstep(.85,min(6.65,.58*arm.y),passed);
  }
`

// Open a small sightline to the skier as an object passes the chase camera.
// This affects only the colour pass. The bent rods still cast their shadows.
function sightline(material,focus,night,beam){
  material.transparent=true
  material.depthWrite=!material.map
  material.onBeforeCompile=shader=>{
    shader.uniforms.racer=focus
    lightSurface(shader,beam)
    shader.uniforms.night=night
    const panel='varying float panelAlpha;\n'
    shader.vertexShader=panelGLSL+panel+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          // Individual boundary stakes have no panel.
          panelAlpha=1.;
        #else
          panelAlpha=panelOpacity(modelMatrix[3].xz);
        #endif`)
    shader.fragmentShader=panel+'uniform vec4 racer;uniform float night;\n'+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>',`
        #include <clipping_planes_fragment>
        vec3 target=-(viewMatrix*vec4(racer.xyz,1.)).xyz;
        float visibility=target.z>1.?smoothstep(2.,4.1,vViewPosition.z):smoothstep(.55,1.85,vViewPosition.z);
        visibility*=panelAlpha;
        if(target.z>1.&&vViewPosition.z<target.z+.65){
          float scale=vViewPosition.z/target.z;
          vec2 offset=vViewPosition.xy/max(.05,scale)-target.xy;
          float clear=smoothstep(.69,1.17,length(offset*vec2(1.,.64)));
          visibility*=mix(clear,1.,smoothstep(-.25,.65,vViewPosition.z-target.z));
        }
        if(visibility<.01)discard;
        diffuseColor.a*=visibility;`)
      .replace('#include <map_fragment>',`
        #ifdef TWO_PRINTS
          vec2 uv=gl_FrontFacing?vMapUv:vec2(1.-vMapUv.x,vMapUv.y);
          diffuseColor*=texture2D(map,uv);
        #else
          #include <map_fragment>
        #endif
        #ifdef GATE
          totalEmissiveRadiance+=.32*diffuseColor.rgb;
        #elif defined(USE_MAP)
          totalEmissiveRadiance+=.2*diffuseColor.rgb;
        #endif`)
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        // Reflective print on the opening and sleeves on the poles.
        #ifdef GATE
          float tape=.40+.19*smoothstep(12.,54.,vViewPosition.z);
        #elif defined(USE_MAP)
          float tape=.31+.14*smoothstep(.45,.92,diffuseColor.g);
        #else
          float tape=.094+.53*smoothstep(.59,.91,diffuseColor.g);
        #endif
        totalEmissiveRadiance+=diffuseColor.rgb*(tape*night);`)
  }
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
    colors.setXYZ(i,red?k:k*.14,red?.38*k:.67*k,red?.105*k:k)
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

// Update the actual mesh, so the normals, back face and shadow all follow
// the same sheet. Two-sided gates are tensioned at both ends. Trail flags
// have a fixed sleeve and a free edge.
function sheet(group,mat,phase,{side=0,height=0,flip=false,finish=false}={}){
  const g=new T.PlaneGeometry(1,1,finish?72:side?7:18,side?16:5)
  const pos=g.attributes.position,uv=g.attributes.uv
  if(flip)for(let i=0;i<uv.count;i++)uv.setX(i,1-uv.getX(i))
  const light=new T.BufferAttribute(new Float32Array(pos.count*3),3).setUsage(T.DynamicDrawUsage)
  g.setAttribute('color',light)
  pos.setUsage(T.DynamicDrawUsage)
  g.attributes.normal.setUsage(T.DynamicDrawUsage)
  const mesh=new T.Mesh(g,mat)
  mesh.castShadow=mesh.receiveShadow=true
  group.add(mesh)
  return t=>{
    const wind=.79+.21*Math.sin(phase+.94*t)
    for(let i=0;i<pos.count;i++){
      const u=flip?1-uv.getX(i):uv.getX(i),v=uv.getY(i)
      let shade
      if(side){
        const free=side>0?1-u:u
        const ripple=Math.sin(phase+4.6*t-free*6.7+v*4.7)
        const x=-side*free*height*(.177+.052*v-.011*ripple*free)
        const y=height*(.115+.87*v+.045*free*(1-v)+ripple*.007*free)
        const z=free*(-.26+wind*(.13*ripple+.055*Math.sin(8*t-6*free+13*v)))
        shade=.88+wind*free*.16*ripple
        pos.setXYZ(i,x,y,z)
      }else{
        const loose=Math.sin(Math.PI*u)
        const fold=(finish?44:8)*u-4.1*t+.97*v+phase
        const wave=Math.sin(fold)+.33*Math.sin(1.81*fold-3.2*v+.6*t)
        const x=(u-.5)*(finish?30:gateWidth)
        const y=(finish?6.3:clothTop-.5*clothHeight)+(v-.5)*(finish?3.2:clothHeight)
          +loose*(finish?.32:.036)*(.52*wave-1)
        const z=loose*wind*(finish?.29:.091)*(1.16-.28*v)*wave
        shade=.89+.17*loose*wind*wave
        pos.setXYZ(i,x,y,z)
      }
      light.setXYZ(i,shade,shade,shade)
    }
    pos.needsUpdate=light.needsUpdate=true
    g.computeVertexNormals()
  }
}

export function piste(scene,w){
  if(!w.gates.length)return ()=>{}
  const solid=new T.MeshLambertMaterial({vertexColors:true})
  const trail=fabric('trail','#ff491b'),end=fabric('end','#152e49')
  const red=fabric('gate','#ff2517'),blue=fabric('gate','#005ee4')
  const focus={value:new T.Vector4(0,0,0,0)}
  const night=nightLight(scene)
  for(const mat of [solid,trail,end,red,blue])sightline(mat,focus,night,scene.userData.beam)

  const items=[],markers=[]
  function place(x,s,width,model){
    const y0=w.height(x-width/2,s),y1=w.height(x+width/2,s)
    const group=new T.Group(),frame=new T.Mesh(model,solid)
    group.matrixAutoUpdate=false
    frame.castShadow=frame.receiveShadow=true
    group.add(frame);scene.add(group)
    const item={x,s,width,group,power:0,angle:0}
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
    const item=place(x,s,0,posts(h,.042,graphite))
    item.wave=sheet(item.group,trail,s*.13+side,{side,height:h})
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
      const item={x,s,width:0,power:0,angle:0}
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
    for(const side of [-1,1]){
      const item=place(q.x+side*(q.r+gateWidth/2),q.s,gateWidth,supports[i%2][side>0?1:0])
      item.wave=sheet(item.group,i%2?blue:red,i*.87+side,{flip:side===1})
      const x=q.x+side*q.r
      markers.push({item,x,y:w.height(x,q.s),red:i%2===0,gate:true,height:gateHeight-.03})
    }
  }
  const finish=place(w.center(w.length),w.length,30,posts(9,.24,0xff4c22,30))
  finish.wave=sheet(finish.group,end,0,{finish:true})
  for(const item of items){
    item.wave?.(0)
    // Allow the hinges to fold just above the local slope.
    const {x,s}=item
    item.limit=1.47+Math.atan((w.height(x,s)-w.height(x,s+2))/2)
  }

  const light=markerLights(scene,markers,focus)
  let oldS=0,oldX=0,oldAir=0
  return (p,t,behind=32,replay=false)=>{
    focus.value.set(p.x,p.y+.84-p.sink,-p.s,replay||p.idle?0:1)
    for(const item of items){
      const ds=item.s-p.s
      if(item.group)item.group.visible=ds>=-behind&&ds<445
      // The aerial lens can see flags both well uphill and downhill.
      // Never leave a visible cloth at the time of an earlier visit.
      if(item.group?.visible)item.wave?.(t)
      if(item===finish)continue
      if(ds>3||ds< -45||p.idle){
        if(item.angle)item.rotate(0)
        if(!replay)item.power=0
        if(p.idle)item.brush=0
        continue
      }
      // Predict a brush with the ski tips, then lock in the actual point of
      // contact from the swept segment. This never changes the score or speed.
      const crossing=!replay&&oldS<item.s&&ds<=0
      const f=crossing?(item.s-oldS)/(p.s-oldS):0
      const x=crossing?oldX+(p.x-oldX)*f:p.x+Math.tan(p.yaw)*ds
      const air=crossing?oldAir+(p.air-oldAir)*f:p.air
      const edge=Math.abs(x-item.x)-item.width/2
      const strength=item.limit*(1-smooth((edge-.12)/.5))*(1-smooth((air-1.6)/.78))
      let angle=0
      if(crossing){
        item.brush=item.power=strength
        item.start=t
      }
      // Keep the last strike after the pole has settled. Scrubbing across
      // the gate can then show the same deflection without a second hit.
      const power=replay?item.brush:item.power
      if(ds>0)angle=strength*smooth(1-ds/1.28)
      else if(power){
        if(!replay&&ds> -2.6)item.start=t
        const age=Math.max(0,t-item.start-.08)
        angle=power*Math.exp(-5.8*age)*(Math.cos(15*age)+.387*Math.sin(15*age))
        if(age>1){angle=0;if(!replay)item.power=0}
      }
      if(item.angle!==angle)item.rotate(angle)
    }
    light(!!night.value)
    if(!replay){oldS=p.s;oldX=p.x;oldAir=p.air}
  }
}
