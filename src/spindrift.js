import * as T from 'three'
import {random} from './world.js'

// Seamless noise at two scales. Distortion travels a little more slowly
// than the strands so that gusts continually pull the veil apart.
function turbulence(){
  const size=256,rng=random(789)
  const lattice=Float32Array.from({length:size*size},rng)
  const data=new Uint8Array(size*size*2)
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    let value=0
    for(let k=4,a=.49;k<=128;k*=2,a*=.53){
      const x=i*k/size,y=j*k/size
      const left=Math.floor(x),right=(left+1)%k
      const top=Math.floor(y)*size,bottom=(top+size)%(k*size)
      let u=x-left,v=y-Math.floor(y)
      u*=u*(3-2*u);v*=v*(3-2*v)
      const p=lattice[top+left]*(1-u)+lattice[top+right]*u
      const q=lattice[bottom+left]*(1-u)+lattice[bottom+right]*u
      value+=a*(p+(q-p)*v)
    }
    const n=j*size+i
    data[2*n]=Math.min(255,value*246)
    data[2*n+1]=255*lattice[n]
  }
  const map=new T.DataTexture(data,size,size,T.RGFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.anisotropy=2
  map.needsUpdate=true
  return map
}

// Each wisp follows a curved spine. Frame the wind-blown volume with
// terrain-aligned elliptical sections so that it has depth even when
// seen at eye level. Recycle only outer cells as the rider moves.
export function spindrift(group,world){
  const compact=globalThis.matchMedia?.('(pointer:coarse)').matches
  const bands=world.freeride ? [4.6,12,42] : [4.6,12]
  const shadow=group.parent?.userData.shadowAt
  const steps=compact ? 12 : 18
  const block=(steps+1)*2,count=64*bands.length*block
  const geo=new T.BufferGeometry()
  function attr(name,n,dynamic=true){
    const field=new T.BufferAttribute(new Float32Array(count*n),n)
    if(dynamic)field.setUsage(T.DynamicDrawUsage).onUpload(()=>field.clearUpdateRanges())
    geo.setAttribute(name,field)
    return field
  }
  const xyz=attr('position',3),cell=attr('cell',4),wind=attr('wind',4)
  const axis=attr('axis',3),span=attr('span',4)
  const coords=attr('uv',2,false),indices=[]
  for(let base=0;base<count;base+=block){
    for(let i=0;i<=steps;i++){
      const n=base+i*2,u=i*2/steps-1
      coords.setXY(n,u,-1)
      coords.setXY(n+1,u,1)
      if(i<steps)indices.push(n,n+2,n+1,n+1,n+2,n+3)
    }
  }
  geo.setIndex(indices)
  const attributes=[xyz,cell,wind,axis,span]
  function place(band,col,row){
    const slot=band*64+(row&7)*8+(col&7),base=slot*block
    const rng=random(Math.imul(col,73856093)^Math.imul(row,19349663)^world.seed^(band*16213))
    const dz=bands[band],dx=1.56*dz
    const x=dx*(col+.12+.76*rng()),s=dz*(row+.08+.84*rng())
    const angle=-.18+.37*(rng()-.5),tx=Math.cos(angle),ts=Math.sin(angle)
    const len=dx*(.48+.36*rng()),width=dz*(.19+.16*rng())
    const amplitude=(.078+.055*rng())*dz
    const phase=6.283*rng(),gain=.62+.38*rng()
    const velocity=(3.65+2.25*rng()+band*1.25)/len
    // The cross-slope axis follows the snow on both sides. Estimate the
    // local tangent from neighbouring centres, independent of the viewer.
    const wx=-ts*width,ws=tx*width
    for(let i=0;i<=steps;i++){
      const n=base+2*i,u=coords.getX(n)
      const bend=.27*Math.sin(3.6*u+phase)+.11*Math.cos(6.9*u-phase)
      const px=x+tx*len*u+wx*bend,ps=s+ts*len*u+ws*bend
      const h=world.height(px,ps)
      const dh=(world.height(px+wx,ps+ws)-world.height(px-wx,ps-ws))*.5
      const shade=shadow?.(px,ps,weather)??0
      for(let v=n;v<=n+1;v++){
        xyz.setXYZ(v,px,h,-ps)
        cell.setXYZW(v,col+.5,row+.5,1/dx,1/dz)
        span.setXYZW(v,wx,dh,-ws,shade)
        wind.setXYZW(v,amplitude,phase,gain,velocity)
      }
    }
    for(let i=0;i<=steps;i++){
      const n=base+2*i,b=i===0?n:n-2,e=i===steps?n:n+2
      const vx=xyz.getX(e)-xyz.getX(b),vy=xyz.getY(e)-xyz.getY(b),vz=xyz.getZ(e)-xyz.getZ(b)
      axis.setXYZ(n,vx,vy,vz)
      axis.setXYZ(n+1,vx,vy,vz)
    }
    for(const a of attributes)a.addUpdateRange(base*a.itemSize,block*a.itemSize)
  }
  const time={value:0},rider={value:new T.Vector2()},power={value:0}
  const tint={value:new T.Color()},shade={value:new T.Color()}
  const noise=turbulence()
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
    uniforms:{time,rider,power,tint,shade,driftMap:{value:noise}},
    vertexShader:`
      attribute vec4 cell,wind,span;
      attribute vec3 axis;
      uniform vec2 rider;
      uniform float time,power;
      varying vec2 st;
      varying vec4 veil;
      varying vec3 roll;
      void main(){
        vec2 delta=cell.xy-rider*cell.zw;
        float alpha=(1.-smoothstep(2.4,3.45,abs(delta.x)))
                   *(1.-smoothstep(1.7,2.45,-delta.y))
                   *(1.-smoothstep(3.1,4.45,delta.y));
        if(alpha<=0.){gl_Position=vec4(0.,0.,2.,1.);return;}
        float phase=wind.y;
        float pulse=sin(phase+time*.69)+.49*sin(time*1.34-phase*4.);
        float speed=(time+.13*sin(time*1.17+phase))*wind.w;
        float crest=.55+.16*sin(uv.x*3.2-speed*3.+phase)+.11*cos(uv.x*7.3+phase*2.-speed*4.);
        vec3 p=position;
        float height=wind.x*(.34+crest*.78)*(.87+.17*pulse);
        p.y+=.029+height;
        vec3 eye=normalize(p-cameraPosition);
        vec3 across=cross(eye,normalize(axis));
        vec3 up=vec3(0.,height*1.12,0.);
        vec2 support=vec2(dot(span.xyz,across),dot(up,across));
        // This extremum of the projected ellipse is never thinner than
        // its vertical radius when the viewpoint grazes the slope.
        support/=max(.0001,length(support));
        // Looking along a spine, adjacent sections can fold over each
        // other. Fade before their support vectors reverse in projection.
        float facing=length(across);
        alpha*=smoothstep(.54,.88,facing);
        roll=vec3(support,span.w);
        vec3 crossAxis=support.x*span.xyz+support.y*up;
        float d=length(p-cameraPosition);
        alpha*=smoothstep(1.+wind.x*3.,3.4+wind.x*8.,d);
        // The largest puffs fade out where the finer gusts take over.
        float wide=smoothstep(1.8,3.2,wind.x);
        alpha*=mix(1.,.56*smoothstep(28.,72.,d),wide);
        alpha*=power*wind.z*(.62+.29*pulse);
        p+=crossAxis*uv.y;
        st=uv;
        veil=vec4(alpha,phase,speed,crest);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader:`
      varying vec2 st;
      varying vec4 veil;
      varying vec3 roll;
      uniform sampler2D driftMap;
      uniform vec3 tint,shade;
      void main(){
        // Advect the density in local cross-slope and height coordinates.
        // The eddies then stay on the same side during an orbit.
        vec2 path=st.y*roll.xy+.28*vec2(roll.y,-roll.x)*(1.-st.y*st.y);
        float slice=path.x+path.y*.87;
        float along=st.x-veil.z;
        float swirl=texture2D(driftMap,vec2(.32*(st.x-veil.z*.78),slice*.29)+veil.y).r-.5;
        float eddy=swirl*.79*(1.-st.y*st.y);
        float envelope=(1.-smoothstep(.31,.99,abs(st.x)))*(1.-smoothstep(.03,.99,abs(st.y)));
        vec2 broad=vec2(along,slice+eddy)*vec2(.86,1.62);
        vec2 fine=texture2D(driftMap,broad+swirl*vec2(.15,.8)+veil.y*.91).rg;
        vec2 wisps=vec2(along,path.y-.87*path.x+eddy)*vec2(.28,4.3);
        float strand=texture2D(driftMap,wisps+swirl*vec2(.24,.91)).r;
        float density=smoothstep(.24,.74,fine.x*.64+strand*.36+swirl*.85);
        float alpha=veil.x*envelope*density*(.85+.29*fine.y);
        float light=smoothstep(.37,.74,veil.w*.36+fine.x*.22+strand*.49+path.y*.17);
        vec3 color=mix(shade,tint,light*(1.-roll.z*.83));
        gl_FragColor=vec4(color,alpha);
        #include <colorspace_fragment>
      }
    `
  })
  mat.addEventListener('dispose',()=>noise.dispose())
  const mesh=new T.Mesh(geo,mat)
  mesh.frustumCulled=false
  mesh.renderOrder=1
  group.add(mesh)
  const origins=bands.map(()=>new T.Vector2(Infinity,Infinity))
  let weather=-1
  return (p,t)=>{
    time.value=t
    rider.value.set(p.x,p.s)
    const mode=p.weather||0
    if(mode!==weather){
      weather=mode
      if(shadow)for(const cell of origins)cell.set(Infinity,Infinity)
      power.value=(world.freeride ? 1 : .44)*[.87,.76,.94,.36][mode]
      tint.value.setHex([0xffffff,0xffebce,0xf6fbff,0xccf0ff][mode])
      shade.value.setHex([0x7497c5,0x887da1,0x8ca1bc,0x5276a9][mode])
    }
    for(let i=0;i<bands.length;i++){
      const col=Math.floor(p.x/(1.56*bands[i])),row=Math.floor(p.s/bands[i])
      const prev=origins[i]
      if(prev.x===col&&prev.y===row)continue
      for(let y=row-3;y<=row+4;y++)for(let x=col-4;x<col+4;x++){
        if(x<prev.x-4||x>=prev.x+4||y<prev.y-3||y>prev.y+4)place(i,x,y)
      }
      prev.set(col,row)
      for(const attr of attributes)attr.needsUpdate=true
    }
  }
}
