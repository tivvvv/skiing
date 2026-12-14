import * as T from 'three'
import {random,smooth,clamp} from './world.js'
import {evening,moon} from './canopy.js'
import {sunrise} from './valleyshade.js'

const {sin,abs,max,min,floor}=Math
const start=32,dx=1.65,dz=1.85,rows=314,cols=205

function center(d){
  const t=d-35
  return -415+1.20*t-.00105*t*t+18*sin(d*.017)
}

function field(){
  const seed=random(3344)
  const table=Float32Array.from({length:16384},()=>seed()*2-1)
  const at=(u,v)=>table[(u&127)+((v&127)<<7)]
  function value(x,z){
    const u=floor(x),v=floor(z)
    const f=smooth(x-u),g=smooth(z-v)
    return (1-g)*((1-f)*at(u,v)+f*at(u+1,v))+g*((1-f)*at(u,v+1)+f*at(u+1,v+1))
  }
  return {value,at}
}

// Stretch the cells across the direction of flow. The warped coordinates
// open up the joints at different scales.
function fracture(x,z,noise){
  const u=floor(x),v=floor(z)
  let first=8,second=8,tilt=0
  for(let i=u-1;i<=u+1;i++)for(let j=v-1;j<=v+1;j++){
    const a=noise(i,j),b=noise(i-24,j+42)
    const f=x-i-.5-a*.44,g=z-j-.5-b*.44
    const r=f*f+g*g
    if(r<first){
      second=first;first=r
      tilt=noise(57+i,j+5)*5.8+(g-.14)*6.1+f*2.8
    }else if(r<second)second=r
  }
  const cut=1-smooth((Math.sqrt(second)-Math.sqrt(first)-.015)*5.7)
  return {cut,tilt}
}

// Geometry is static. Returning to the valley reuses the CPU buffers,
// while leaving GPU resource release and re-upload to the renderer.
const baked=new WeakMap()
// A feeder glacier turns down-valley behind the left shoulder. The surface
// flows over the same bed as the rest of the basin, outside the playable run.
function tongue(world){
  if(baked.has(world.height))return baked.get(world.height)
  const count=(rows+1)*cols,mid=(cols-1)*.5
  const {value:noise,at}=field(),position=new Float32Array(count*3)
  const depth=new Float32Array(count),colors=new Float32Array(count*3)
  const indices=[]
  for(let j=0;j<=rows;j++){
    const d=start+j*dz,s=world.length+d
    const core=center(d)
    const width=124+13*sin(d*.025)-58*smooth((d-318)/180)
    for(let i=0;i<cols;i++){
      const k=i+cols*j,x=core+(i-mid)*dx
      const u=x-core+22*noise(d*.018,x*.017)+6.2*noise(x*.072,d*.049)
      const edge=abs(u)/width
      const band=smooth((1-edge)*1.26)*smooth((d-start)/102)*smooth((594-d)/150)
      let thickness=-9
      if(band>0){
        // Flow lines bend around the bed; transverse fractures widen where
        // the gradient increases, leaving wind-rounded shelves in between.
        const a=u*.72+5*noise(x*.032,d*.041)
        const b=d+.355*u+.00135*u*u+10*noise(x*.018,d*.022)+2*noise(x*.076,d*.061)
        const saddle=smooth((b-216)/48)*(1-smooth((b-288)/61))
        const drop=smooth((b-278)/99)*(1-smooth((b-386)/79))
        const icefall=.40+.60*smooth((noise(.016*x,.016*d)+.44)*1.18)+.22*drop
        const {cut,tilt}=fracture(a*.036,b*.062,at)
        const seam=abs(noise(a*.02,b*.056)+.21*noise(a*.052,b*.117))
        const gash=1-smooth(seam*4.7)
        const rise=7*noise(a*.017,b*.015)+9*noise(x*.021,d*.012)
        const rubble=2.1*noise(a*.15,b*.16)+1.15*noise(x*.4,d*.37)
        const breakage=icefall*(tilt-10*cut-7*gash+rubble)
        const slab=48+rise+4.6*noise(a*.065,b*.021)-19*saddle+9*drop+4.8*noise(x*.014,d*.012)
        thickness=slab*band+breakage*smooth(band*2.25)-6
        colors[k*3+2]=(cut+.34*gash)*band
      }
      position[k*3]=x
      position[k*3+1]=world.height(x,s)+thickness
      position[k*3+2]=-s
      depth[k]=thickness
      colors[k*3+1]=thickness
    }
  }
  const light=new Float32Array(count*3)
  const y=(i,j)=>position[3*(clamp(j,0,rows)*cols+clamp(i,0,cols-1))+1]
  const lights=[sunrise,evening,moon]
  for(let j=rows-1;j>=0;j--){
    const d=start+j*dz
    const steps=lights.map(([lx,ly,lz])=>{
      const delta=[]
      for(let n=1;n<=14;n++){
        const step=3*n/ly
        const nextD=d-lz*step
        const a=Math.round((center(d)-center(nextD)+lx*step)/dx)
        const b=Math.round((nextD-start)/dz)
        if(b>rows)break
        delta.push({x:a,offset:a+(b-j)*cols})
      }
      return delta
    })
    for(let i=0;i<cols-1;i++){
      const k=i+j*cols
      if(max(depth[k],depth[k+1],depth[k+cols],depth[k+cols+1])>-3.5){
        indices.push(k,k+1,k+cols,k+cols,k+1,k+cols+1)
      }
      if(depth[k]<-7)continue
      // Bake nearby occlusion and three light horizons. No shadow-map
      // enlargement or per-frame ray marching down the glacier.
      const h=y(i,j)
      let shade=0
      for(const r of [1,4]){
        const avg=(y(i+r,j)+y(i-r,j)+y(i,j+r)+y(i,j-r))*.25
        shade+=clamp((avg-h)/(8+1.5*r),-.12,.52)
      }
      colors[k*3]=clamp(.90-.54*shade,.42,1.04)
      for(let m=0;m<3;m++){
        const delta=steps[m]
        let visibility=1
        for(let n=0;n<delta.length&&visibility>0;n++){
          const a=i+delta[n].x
          if(a<0||a>=cols)break
          const other=position[(k+delta[n].offset)*3+1]
          visibility=min(visibility,smooth(.68+(h+(n+1)*3-other)/(2.65+n*.25)))
        }
        light[k*3+m]=visibility
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(position,3))
  g.setAttribute('surface',new T.BufferAttribute(colors,3))
  g.setAttribute('sun',new T.BufferAttribute(light,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  baked.set(world.height,g)
  return g
}

function grainMap(){
  const rnd=random(9311),size=256
  const map=new T.DataTexture(Uint8Array.from({length:4*size*size},()=>rnd()*256),size,size)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.generateMipmaps=true
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter
  map.needsUpdate=true
  return map
}

export function seracs(scene,world){
  const weather={value:0},key={value:new T.Vector3()},grain=grainMap()
  const material=new T.ShaderMaterial({
    fog:true,transparent:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),weather,key,grain:{value:grain}},
    vertexShader:`
      attribute vec3 surface,sun;
      varying vec3 site,n,detail,light;
      #include <fog_pars_vertex>
      void main(){
        site=position;n=normal;detail=surface;light=sun;
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      uniform float weather;
      uniform sampler2D grain;
      uniform vec3 key;
      varying vec3 site,n,detail,light;
      #include <fog_pars_fragment>
      vec4 field(vec2 p){return texture2D(grain,p/256.)-.5;}
      void main(){
        vec3 N=normalize(n);
        vec3 face=normalize(cross(dFdx(site),dFdy(site)));
        vec2 p=vec2(site.x-site.z*.65,site.y-.29*site.z+site.x*.14);
        vec4 macro=field(p*.094);
        vec4 cut=field(p*vec2(.38,.13)+macro.rg*.57);
        vec4 scale=field(p*.89+cut.yz*1.06);
        vec4 blocks=field(p*vec2(1.54,.35)+scale.rb*.61);
        vec4 layer=field(p*vec2(.12,1.15)+macro.xy*.72+cut.ba*.33);
        vec4 veins=field(p*vec2(.31,.053)+cut.br*.56+blocks.rg*.18);
        float grit=.42*macro.x+.43*cut.z+.32*scale.x+.12*layer.x+.24*veins.r;
        float ice=smoothstep(.43,.91,1.-N.y+.35*detail.z+grit);
        ice*=smoothstep(1.5,11.,detail.y);
        N=normalize(mix(N,face,.27+.26*ice)+cut.xyz*.26+scale.xyz*.19);
        float shade=weather==1.?light.g:weather==3.?light.b:light.r;
        float direct=max(0.,dot(N,key));
        vec3 ambient=vec3(.215,.354,.59),sun=vec3(.612,.468,.302);
        if(weather==1.){ambient=vec3(.216,.213,.369);sun=vec3(.642,.367,.219);}
        if(weather==2.){ambient=vec3(.439,.545,.697);sun=vec3(.205,.186,.17);}
        if(weather==3.){ambient=vec3(.028,.059,.129);sun=vec3(.082,.159,.241);}
        vec3 sky=ambient*(.67+.34*N.y);
        float occlusion=detail.x*(1.-min(.56,.38*detail.z));
        vec3 snow=(sky+sun*shade*min(1.,direct*1.32))*.90;
        vec3 cold=vec3(.215,.61,.75)+layer.r*.29+scale.x*.17;
        vec3 blue=cold*(sky+sun*shade*direct*.78)+ambient*vec3(.014,.136,.137);
        float dark=1.-smoothstep(.017,.091,abs(veins.g+.17*blocks.r+.09*layer.z));
        float band=1.-smoothstep(.0,.07,abs(layer.a+.14*scale.b));
        vec3 color=mix(snow,blue,ice)*occlusion*(1.+.22*scale.x+.18*macro.x);
        color*=1.+.20*blocks.b+.29*cut.w+ice*(.22*layer.r-.31*dark+.20*band+.21*veins.w);
        // Taper into the snow below the lip. Fade into fog before reaching
        // the skirt of the basin mesh, even on a long traverse.
        float fade=(1.-smoothstep(554.,788.,cameraPosition.z-site.z))*smoothstep(.7,4.,detail.y);
        if(fade<.001)discard;
        gl_FragColor=vec4(color,fade);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  })
  material.addEventListener('dispose',()=>grain.dispose())
  const ice=new T.Mesh(tongue(world),material)
  ice.visible=false
  scene.add(ice)
  return p=>{
    ice.visible=p.s>world.length-830
    weather.value=p.weather
    key.value.fromArray(p.weather===1?evening:p.weather===3?moon:sunrise).normalize()
  }
}
