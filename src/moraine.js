import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {random} from './world.js'
import {snowfallFog} from './mist.js'

// Broken ribs at the ends of spurs. The side, station, dimensions of the
// leading slab, strike and run-out vary with the width of the valley.
const sites=[
  [-1,354, 18,24,22, .31, 75],
  [ 1,608, 22,35,32,-.28,120],
  [ 1,751, 11,19,10,-.35, 46],
  [-1,973, 14,28,17, .46, 68],
  [-1,1122,28,41,42,.21,102],
  [ 1,1289,16,26,21,-.35,67],
  [ 1,1408,20,18,27,-.25,85],
  [-1,1616,18,36,19,-.14,93],
  [ 1,1800,12,22,11, .48,70],
  [-1,1918,23,34,38, .35,115],
  [ 1,2054,17,30,29,-.37,110],
  [ 1,2356,21,29,30,-.26,106],
  [-1,2512,18,38,25, .32,89],
  [-1,2654,10,14,11,-.18,52]
]

const clip=t=>Math.max(-.66,Math.min(.66,t))
const grades=[1,.71,.48,.35],steps=[0,.94,-.76,1.83]
export function moraine(world){
  const rng=random(9302),rocks=[]
  for(const [side,station,width,depth,height,strike,run] of sites){
    const count=7+Math.floor(run*.131)
    for(let i=0;i<count;i++){
      // Parallel joints make a stepped prow. Detached blocks and chips
      // trail down the slope and become more deeply buried in the snow.
      const core=i<grades.length
      const scale=core?grades[i]:(.075+.26*rng())*(1-.61*i/count)
      const ds=core?steps[i]*depth:(rng()*1.61-.39)*run
      const s=station+ds
      const w=width*scale*(.71+.42*rng()),d=depth*scale*(.72+.35*rng())
      const h=height*scale*(.78+.36*rng())
      const gap=core?32+Math.max(w,d)*1.52+8*rng():28+Math.max(w,d)*1.48+44*rng()**2
      const x=world.center(s)+side*(world.width(s)+gap)
      const y=world.height(x,s)-(core?.21:.44)*h
      const slope=(world.height(x,s+d)-world.height(x,s-d))/(2*d)
      const across=(world.height(x+w,s)-world.height(x-w,s))/(2*w)
      const angle=strike+(core?.31:1.15)*(rng()-.5)
      rocks.push({x,s,y,w,d,h,bank:side,slope:clip(slope),across:clip(.72*across),angle})
    }
  }
  return rocks
}

export function debris(scene,rocks,grain,cover,weather,lightDir,clock={value:0}){
  // Use sharp split faces for the stone, with a round windward cap. Carve
  // each block in its own local frame before batching into a single mesh.
  const rng=random(459)
  // Weld the seed once, before repeating it. The shared vertices carry
  // a smooth normal for the snow over the sharper joints of the stone.
  const seed=new T.IcosahedronGeometry(1,2)
  seed.deleteAttribute('uv')
  seed.deleteAttribute('normal')
  const stone=mergeVertices(seed),verts=stone.attributes.position
  seed.dispose()
  const positions=[],color=[],indices=[]
  const squash=t=>Math.sign(t)*Math.pow(Math.abs(t),.76)
  for(const {x,s,y,w,d,h,slope,across,angle,bank} of rocks){
    const a=Math.cos(angle),b=Math.sin(angle),grain=.53+rng()*.65
    const tilt=.18+rng()*.25,cut=.79+rng()*.17
    const start=positions.length/3
    for(const i of stone.index.array)indices.push(start+i)
    for(let i=0;i<verts.count;i++){
      const u=verts.getX(i),v=verts.getY(i),q=verts.getZ(i)
      const joint=Math.sin(4.5*u+q*1.4+x)*Math.sin(6*v-q)
      const f=(1+.17*joint+.07*Math.sin(8*q+u*7+s))*(1-.39*Math.max(0,v))
      const dx=w*(squash(u)*f+bank*v*tilt)
      const dz=d*(squash(q)*f-.21*u+.11*v)
      const dy=Math.min(cut+.19*q+.33*u*bank,squash(v)*(1+.12*joint))
      const offset=a*dz+b*dx,side=a*dx-b*dz
      positions.push(x+side,y+h*dy-slope*offset+across*side,-s+offset)
      color.push(grain,dy,h)
    }
  }
  stone.dispose()
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  g.setAttribute('block',new T.Float32BufferAttribute(color,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const mat=new T.ShaderMaterial({
    fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),grain:{value:grain},
      cover:{value:cover},mapSize:{value:new T.Vector2(cover.image.width,cover.image.height)},weather,lightDir,clock},
    vertexShader:`
      #include <fog_pars_vertex>
      attribute vec3 block;
      varying vec3 site,n,params;
      void main(){
        site=position;
        n=normal;
        params=block;
        // Sink the outcrops below the terrain before its distant skirt.
        float horizon=smoothstep(534.,742.,distance(cameraPosition,site));
        site.y-=horizon*(2.*block.z+18.);
        vec4 mvPosition=modelViewMatrix*vec4(site,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      uniform vec3 lightDir;
      uniform vec2 mapSize;
      uniform float weather,clock;
      uniform sampler2D grain,cover;
      varying vec3 site,n,params;
      ${snowfallFog}
      vec4 faults(vec3 p,vec3 w){
        return (texture2D(grain,p.zy/512.)-.5)*w.x+(texture2D(grain,p.xz/512.)-.5)*w.y+(texture2D(grain,p.xy/512.)-.5)*w.z;
      }
      void main(){
        if(distance(cameraPosition,site)>805.)discard;
        vec3 face=normalize(cross(dFdx(site),dFdy(site)));
        vec3 slope=normalize(n);
        vec3 w=slope*slope;
        vec3 rock=vec3(site.x-.19*site.z,site.y+site.z*.27-site.x*.17,site.z);
        // Continuous foliation crosses the separate blocks. Snow survives
        // on broken ledges as well as the large upward-facing shelves.
        vec4 bed=faults(rock*vec3(.082,.23,.097),w);
        vec4 slab=faults(rock*vec3(.34,1.24,.38)+bed.xyz*1.48,w);
        vec4 chips=faults(rock*vec3(1.36,3.8,1.27)+slab.xyz*1.22,w);
        vec4 grit=faults(rock*4.63,w);
        vec4 f=texture2D(cover,(vec2(site.x,96.-site.z)*.25+vec2(mapSize.x*.5,0.))/mapSize);
        float shadow=weather==1.?f.b:weather==3.?f.a:f.g;
        vec3 normal=normalize(mix(slope,face,.34)+.37*bed.xyz+.47*slab.xyz+.27*chips.xyz+.16*grit.xyz);
        float high=params.y;
        float ledge=1.-smoothstep(.016,.126,abs(slab.g+.23*chips.z+.12*grit.b));
        float frost=smoothstep(.41,.76,normal.y+.15*high+.41*bed.y+.45*slab.w+.3*chips.w+.16*grit.x+.18*ledge);
        float key=clamp(dot(normal,lightDir)*1.26+.04,0.,1.)*(1.-shadow*(weather==2.?.26:.74));
        vec3 sky=vec3(.216,.33,.53),sun=vec3(.68,.555,.376);
        if(weather==1.){sky=vec3(.186,.167,.345);sun=vec3(.81,.47,.252);}
        if(weather==2.){sky=vec3(.36,.46,.58);sun=vec3(.26,.27,.28);}
        if(weather==3.){sky=vec3(.027,.056,.108);sun=vec3(.119,.195,.274);}
        float crack=smoothstep(.24,.43,abs(.69*bed.a+.59*slab.z+.39*chips.g+.21*grit.z));
        float split=clamp(.82+.47*bed.z+.59*slab.z+.59*chips.g+.48*grit.r-.42*crack,.17,1.52);
        vec3 stone=params.x*split*(sky*vec3(.35,.297,.247)+sun*.22*key);
        vec3 snow=(sky*(.69+.28*normal.y)+sun*key)*(.71+.14*slab.a+.29*split);
        vec3 color=mix(stone,snow,frost)*clamp(.74+.29*high-.18*f.r,.41,1.);
        if(weather==2.){
          vec3 ray=site-cameraPosition;
          color=snowfall(color,normalize(ray),length(ray),clock);
        }
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
        if(weather!=2.){
          #include <fog_fragment>
        }
      }`
  })
  scene.add(new T.Mesh(g,mat))
}
