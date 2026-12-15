import * as T from 'three'
import {random,clamp} from './world.js'
import {sunrise,valleyCover} from './valleyshade.js'
import {evening,moon} from './canopy.js'
import {snowfallFog} from './mist.js'

// Side, station, inset beyond the run, length, drift across the spur,
// number of seed clusters. Leave the high snowfields mostly wind-scoured.
const spurs=[
  [1,288,69,120,.22,6],[-1,443,55,104,-.36,9],
  [1,510,133,131,-.43,6],[-1,653,87,142,.36,11],
  [1,867,66,163,.31,16],[-1,932,135,89,-.28,7],
  [-1,1208,61,111,-.44,11],[1,1117,73,149,.54,11],
  [-1,1444,96,200,.41,18],[1,1529,63,154,-.28,17],
  [1,1747,127,168,.32,13],[-1,1811,68,106,-.49,15],
  [1,1943,56,118,.35,15],[-1,2116,91,196,.46,22],
  [1,2226,77,147,-.42,21],[-1,2330,150,163,-.72,14],
  [-1,2419,59,98,.38,17],[1,2505,93,206,.46,24],
  [-1,2679,69,161,-.37,16],[1,2768,61,101,-.29,12],
  // Outlying pockets of stunted growth on exposed ribs.
  [-1,809,128,78,.51,6],[1,796,143,132,-.46,8],
  [-1,1280,148,130,-.53,8],[1,1857,156,112,.28,8],
  [-1,2003,135,107,-.61,8],[1,2348,171,89,.3,5]
]

export function groveLayout(world){
  if(!world.freeride)return []
  const {rocks}=valleyCover(world)
  const trees=[],rng=random(8077)
  for(const [side,station,gap,length,bearing,count] of spurs){
    const edge=world.center(station)+side*(world.width(station)+gap)
    for(let i=0;i<count;i++){
      const along=(rng()-.5)*length
      const seed=edge+side*(bearing*along+38*(rng()-.5))
      const spread=8+rng()*17
      const total=3+rng()*11
      for(let j=0;j<total;j++){
        const az=rng()*Math.PI*2,r=rng()**.7*spread
        const x=seed+r*Math.cos(az),s=station+along+1.42*r*Math.sin(az)
        // Keep trunks another 16 m outside the 23 m recovery strip.
        if(side*(x-world.center(s))-world.width(s)<39)continue
        if(rocks.some(b=>Math.abs(s-b.s)<b.d*1.65+4&&Math.abs(x-b.x)<b.w*1.65+4))continue
        const dx=(world.height(x+2,s)-world.height(x-2,s))*.25
        const ds=(world.height(x,s+2)-world.height(x,s-2))*.25
        const slope=Math.hypot(dx,ds)
        if(slope>.85)continue
        const y=world.height(x,s)
        const shelter=clamp(-y/820)
        const height=(.49+rng()*.64)*(10+8*shelter)*(1-.37*slope)*(gap>=125 ? .78 : 1)
        const radius=height*(.123+.088*rng())
        if(trees.some(t=>Math.abs(t.s-s)<9&&(t.s-s)**2+(t.x-x)**2<(1.5+.87*(radius+t.radius))**2))continue
        trees.push({x,s,y,height,radius,dx,ds,variant:Math.floor(8*rng())})
      }
    }
  }
  return trees
}

// Store the snow load and local branch direction in one mipmapped atlas.
// The sun rotates around each crown instead of following the camera.
let sheet
function firAtlas(){
  if(sheet)return new T.CanvasTexture(sheet)
  const canvas=document.createElement('canvas')
  canvas.width=640
  canvas.height=768
  const c=canvas.getContext('2d'),rng=random(2296)
  function tuft(x,y,w,h,angle,tint){
    c.fillStyle=tint
    c.beginPath()
    c.ellipse(x,y,w,h,angle,0,Math.PI*2)
    c.fill()
  }
  for(let tile=0;tile<8;tile++){
    c.setTransform(1,0,0,1,80+160*(tile%4),384*(tile>>2))
    c.save()
    c.beginPath()
    c.rect(-78,2,156,380)
    c.clip()
    const lean=14*(rng()-.5)
    c.fillStyle='rgb(0,128,210)'
    c.beginPath()
    c.moveTo(-3,382)
    c.lineTo(lean-.86,9)
    c.lineTo(lean+.86,9)
    c.lineTo(3,382)
    c.fill()
    const load=.46+.49*rng(),layers=14+Math.floor(rng()*7)
    for(let k=layers;k>=0;k--){
      const q=k/layers,base=12+q*(275+tile*2)
      const width=3+57*Math.pow(q,.76)
      const angle=rng()*6.28
      // Paint the back of each whorl first, leaving loose branch ends
      // below the ledges of soft snow gathered along each limb.
      const limbs=Array.from({length:6},(_,i)=>angle+i*1.047)
      for(const a of limbs.sort((a,b)=>Math.sin(a)-Math.sin(b))){
        const u=Math.cos(a),v=Math.sin(a)
        const x=width*(.61+.57*rng())*u
        const y=width*(.14+.32*rng()+.14*v)
        const turn=Math.atan2(y,x),origin=lean*(1-base/382)
        const size=(1.4+width*.092)*(.74+.48*rng())
        const frost=248*load*(1-.31*q)*(.69+.31*rng())
        const count=2+Math.ceil(Math.hypot(x,y)/5)
        for(let j=0;j<=count;j++){
          const t=j/count,xx=origin+x*t,yy=base+t*y+4*Math.sin(t*3)
          const h=size*(1.48-.71*t)*(.84+.4*rng())
          const tint=r=>'rgb('+Math.round(r)+','+Math.round(128+111*u)+','+Math.round(128+111*v)+')'
          const needles=tint(2+17*rng())
          tuft(xx,yy,h*1.23,h*.85,turn,needles)
          for(let n=-2;n<=2;n++){
            const angle=-u*.53+n*.21
            const length=h*(.68+1.09*rng())
            const dx=xx+n*.33*h
            tuft(dx,yy+length*.63,h*.22,length,angle,needles)
            if(rng()<.76)tuft(dx,yy+length*.35,h*.15,length*.84,angle,tint(frost*(.25+.46*rng())))
          }
          if(rng()<.95)tuft(xx,yy-h*.39,h*1.24,h*(.43+.5*load),turn,tint(frost))
        }
      }
    }
    c.restore()
  }
  sheet=canvas
  return new T.CanvasTexture(sheet)
}

// A single instanced pass for the whole valley. The mesh stays outside
// the skiable snow even when the camera looks across the fall line.
function firMaterial(scene){
  const {weather,clock,grain}=scene.userData.skyUniforms
  const atlas=firAtlas()
  const mat=new T.ShaderMaterial({
    fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),weather,clock,grain,
      atlas:{value:atlas},sun:{value:new T.Vector3()}},
    vertexShader:`
      #include <fog_pars_vertex>
      attribute vec4 root;
      attribute vec2 crown;
      attribute vec3 shade;
      varying vec2 st;
      varying vec3 point,key;
      varying float light;
      uniform float weather;
      uniform vec3 sun;
      void main(){
        // Sink the crowns behind the last continuous terrain strips.
        float range=distance(root.xyz,cameraPosition);
        if(range>=899.){
          gl_Position=vec4(2.,2.,2.,1.);
          return;
        }
        vec2 right=normalize((cameraPosition-root.xyz).zx*vec2(1.,-1.));
        float farBank=smoothstep(681.,899.,range);
        float span=root.w+.9;
        point=root.xyz+vec3(right.x,0.,right.y)*position.x*crown.x*2.48;
        point.y+=span*(1.04*uv.y-1.2*farBank)-.9;
        st=(uv+vec2(mod(crown.y,4.),floor(crown.y*.25)))/vec2(4.,2.);
        key=vec3(dot(right,sun.xz),sun.y,dot(vec2(-right.y,right.x),sun.xz));
        light=1.-(weather==1.?shade.g:weather==3.?shade.b:shade.r)*(weather==2.?.26:.91);
        vec4 mvPosition=viewMatrix*vec4(point,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      varying vec2 st;
      varying vec3 point,key;
      varying float light;
      uniform sampler2D atlas,grain;
      uniform float weather,clock;
      ${snowfallFog}
      void main(){
        vec4 branch=texture2D(atlas,st);
        if(branch.a<.31)discard;
        vec3 n=normalize(vec3(branch.g*2.-1.,.7,branch.b*1.26-.26));
        float direct=light*clamp(.07+dot(n,key)*1.08,0.,1.);
        vec3 ambient=vec3(.224,.35,.535),beam=vec3(.685,.563,.381);
        if(weather==1.){ambient=vec3(.183,.166,.34);beam=vec3(.83,.46,.234);}
        if(weather==2.){ambient=vec3(.36,.46,.58);beam=vec3(.26,.27,.28);}
        if(weather==3.){ambient=vec3(.027,.056,.108);beam=vec3(.12,.19,.27);}
        vec3 color=ambient*(.48+.48*n.y)+beam*direct;
        // Snow thins towards the sheltered lower branches. Retain a
        // cool core when individual needles merge into a distant pixel.
        float frost=branch.r*(.39+.71*branch.r);
        color*=mix(vec3(.036,.079,.094),vec3(1.),frost);
        if(weather==2.){
          vec3 ray=point-cameraPosition;
          color=snowfall(color,normalize(ray),length(ray),clock);
        }
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
        if(weather!=2.){
          #include <fog_fragment>
        }
      }`
  })
  mat.addEventListener('dispose',()=>atlas.dispose())
  return mat
}

// Bake before the terrain uploads its four-metre valley texture. Cache
// the original mountain light on the trees to avoid self-shadowing on
// subsequent visits. Red carries contact shade, GBA the three light paths.
const baked=new WeakMap()
export function groveInstances(world){
  const field=valleyCover(world)
  if(baked.has(field))return baked.get(field)
  const {data,width,height,shadowAt}=field
  const trees=groveLayout(world),roots=[],crowns=[],shades=[]
  const lights=[sunrise,evening,moon]
  for(const t of trees){
    roots.push(t.x,t.y,-t.s,t.height)
    crowns.push(t.radius,t.variant)
    for(const w of [0,1,3])shades.push(shadowAt(t.x,t.s,w))
  }
  function stamp(x,s,r,channel,density){
    const u=x*.25+width*.5-.5,v=(s+96)*.25-.5
    const d=r*.25
    for(let j=Math.ceil(v-d);j<=v+d;j++)for(let i=Math.ceil(u-d);i<=u+d;i++){
      if(i<0||j<0||i>=width||j>=height)continue
      const t=1-((u-i)**2+(v-j)**2)/(d*d)
      if(t<=0)continue
      const k=4*(i+width*j)+channel
      data[k]=Math.max(data[k],density*t*t)
    }
  }
  for(const {x,s,height:h,radius,dx,ds} of trees){
    stamp(x,s,4.5+radius,0,98)
    for(let k=0;k<lights.length;k++){
      // Intersect the projected crown with the local slope. Cap grazing
      // casts where this tangent plane becomes a poor fit for the ridge.
      const [a,b,c]=lights[k]
      const range=Math.hypot(a,c)
      const ux=-a/range,us=c/range
      const reach=h/Math.max(.46,b/range+ux*dx+us*ds)
      for(let i=0;i<reach;i+=2){
        const t=i/reach
        stamp(x+i*ux,s+i*us,3.3+radius*(1-t*t),k+1,178*(1-t*t))
      }
    }
  }
  const attributes={root:new Float32Array(roots),crown:new Float32Array(crowns),shade:new Float32Array(shades)}
  baked.set(field,attributes)
  return attributes
}

export function createGroves(scene,world){
  const {root,crown,shade}=groveInstances(world)
  const geometry=new T.InstancedBufferGeometry().copy(new T.PlaneGeometry())
  geometry.instanceCount=root.length/4
  for(const [name,data,n] of [['root',root,4],['crown',crown,2],['shade',shade,3]]){
    geometry.setAttribute(name,new T.InstancedBufferAttribute(data,n))
  }
  const material=firMaterial(scene)
  const mesh=new T.Mesh(geometry,material)
  mesh.name='Alpine firs'
  mesh.frustumCulled=false
  scene.add(mesh)
  function update(){
    const w=scene.userData.weather
    material.uniforms.sun.value.fromArray(w===1?evening:w===3?moon:sunrise).normalize()
  }
  update()
  return {obstacles:[],update}
}
