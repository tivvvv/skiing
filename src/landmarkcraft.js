import * as T from 'three'
import {random} from './world.js'

// Surface codes travel with the vertices. Stone, ice and lit windows can
// share one opaque batch, including fog and the moving sun's shadow map.
export const ROCK=1,ICE=2,SNOW=3,MASONRY=4,WOOD=5,GLASS=6,LAMP=7,METAL=8,PAINT=9
export const white=0xf1f7ff,iron=0x303c4e,steel=0x869aae,oak=0x624132,brass=0xf3af4d
const {sin,cos,PI}=Math

// Coordinates are local metres: +Z faces uphill, +X goes to skier's right.
export function craft(){
  const xyz=[],normals=[],colors=[],surface=[],index=[]
  const a=new T.Vector3(),b=new T.Vector3(),n=new T.Vector3()
  const tint=new T.Color()
  function vertex(p,normal,color,kind,light){
    xyz.push(p[0],p[1],p[2])
    normals.push(normal.x,normal.y,normal.z)
    tint.setHex(color)
    colors.push(tint.r*light,tint.g*light,tint.b*light)
    surface.push(kind)
  }
  function face(p,q,r,s,color,kind=0,light=1){
    const start=surface.length
    a.set(q[0]-p[0],q[1]-p[1],q[2]-p[2])
    b.set(r[0]-p[0],r[1]-p[1],r[2]-p[2])
    n.crossVectors(a,b).normalize()
    vertex(p,n,color,kind,light)
    vertex(q,n,color,kind,light)
    vertex(r,n,color,kind,light)
    index.push(start,start+1,start+2)
    if(s){
      vertex(s,n,color,kind,light)
      index.push(start,start+2,start+3)
    }
  }
  function box(x,y,z,w,h,d,color,kind=0,tilt=0){
    const c=cos(tilt),k=sin(tilt),p=[]
    for(const t of [-.5,.5])for(const j of [-.5,.5])for(const i of [-.5,.5]){
      p.push([x+c*w*i-k*h*j,y+k*w*i+c*h*j,z+d*t])
    }
    face(p[4],p[5],p[7],p[6],color,kind)
    face(p[1],p[0],p[2],p[3],color,kind)
    face(p[0],p[4],p[6],p[2],color,kind)
    face(p[5],p[1],p[3],p[7],color,kind)
    face(p[2],p[6],p[7],p[3],color,kind)
    face(p[0],p[1],p[5],p[4],color,kind,.72)
  }
  const axis=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3()
  function tube(from,to,r,color,kind=0,sides=8,end=r,caps=false){
    axis.subVectors(a.fromArray(to),b.fromArray(from))
    const slope=(r-end)/axis.length(),start=surface.length
    axis.normalize()
    if(Math.abs(axis.z)<.9)u.set(0,0,1)
    else u.set(1,0,0)
    v.crossVectors(axis,u).normalize()
    u.crossVectors(v,axis)
    const ring=[]
    for(let i=0;i<sides;i++){
      const t=2*PI*i/sides
      a.copy(u).multiplyScalar(cos(t)).addScaledVector(v,sin(t))
      n.copy(a).addScaledVector(axis,slope).normalize()
      const p=[from[0]+r*a.x,from[1]+r*a.y,from[2]+r*a.z]
      const q=[to[0]+end*a.x,to[1]+end*a.y,to[2]+end*a.z]
      vertex(p,n,color,kind,1)
      vertex(q,n,color,kind,1)
      if(caps)ring.push(p,q)
      const j=start+2*i,k=start+2*((i+1)%sides)
      index.push(j,k,k+1,j,k+1,j+1)
    }
    if(caps){
      n.copy(axis).negate()
      for(let i=0;i<sides;i++)vertex(ring[i*2],n,color,kind,.93)
      for(let i=0;i<sides;i++)vertex(ring[i*2+1],axis,color,kind,1)
      for(let i=1;i<sides-1;i++){
        const j=start+2*sides,k=j+sides
        index.push(j,j+i+1,j+i,k,k+i,k+i+1)
      }
    }
  }
  function drum(x,y,z,r,h,color,kind=0,sides=16,end=r){
    tube([x,y,z],[x,y+h,z],r,color,kind,sides,end,true)
  }
  function geometry(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    g.setAttribute('finish',new T.Uint8BufferAttribute(surface,1))
    g.setIndex(index)
    g.computeBoundingSphere()
    return g
  }
  return {box,face,tube,drum,geometry}
}

// A seamless field for chipped rock, timber and ribbons of trapped air.
// The four bands attenuate independently as the mip level increases.
function grain(){
  const rand=random(8433),n=256,data=new Uint8Array(n*n*4)
  for(let c=0;c<4;c++){
    const m=[8,32,83,256][c]
    const tile=Float32Array.from({length:m*m},rand)
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const x=i*m/n,y=j*m/n,l=Math.floor(x),t=Math.floor(y)
      const u=x-l,v=y-t,r=(l+1)%m,b=(t+1)%m
      data[(i+j*n)*4+c]=255*((1-v)*((1-u)*tile[t*m+l]+u*tile[t*m+r])
        +v*((1-u)*tile[b*m+l]+u*tile[b*m+r]))
    }
  }
  const m=new T.DataTexture(data,n,n)
  m.wrapS=m.wrapT=T.RepeatWrapping
  m.minFilter=T.LinearMipmapLinearFilter
  m.magFilter=T.LinearFilter
  m.generateMipmaps=m.needsUpdate=true
  return m
}

export function landmarkMaterial(dark){
  const map=grain()
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  mat.addEventListener('dispose',()=>map.dispose())
  mat.onBeforeCompile=shader=>{
    shader.uniforms.stoneGrain={value:map}
    shader.uniforms.siteNight=dark
    const vary='varying vec4 site;varying vec3 siteNormal;\n'
    shader.vertexShader=vary+'attribute float finish;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      site=vec4(position,finish);
      siteNormal=normal;
    `)
    shader.fragmentShader=vary+'uniform sampler2D stoneGrain;uniform float siteNight;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float type=site.w;
      vec3 p=site.xyz;
      vec3 eye=normalize(vViewPosition);
      float glancing=1.-clamp(dot(normal,eye),0.,1.);
      if(type>.5&&type<5.5){
        vec3 N=abs(siteNormal);
        vec2 plane=N.y>max(N.x,N.z)?p.xz:vec2(N.x>N.z?p.z:p.x,p.y);
        vec4 mass=texture2D(stoneGrain,plane*.048)-.5;
        vec4 grain=texture2D(stoneGrain,plane*.29+mass.xy*.046)-.5;
        if(type<1.5){
          // Follow a tilted bedding plane across both sides of a crag.
          // Break up the joints and trap rime in all but the deepest cuts.
          vec2 fault=vec2(p.x+.58*p.z,p.y+.36*p.x-.31*p.z);
          vec4 layer=texture2D(stoneGrain,vec2(.021,.132)*fault+.026*mass.rg)-.5;
          vec4 grit=texture2D(stoneGrain,vec2(.213,.57)*fault+.093*layer.rb)-.5;
          vec4 split=texture2D(stoneGrain,vec2(.088,.017)*fault+.032*mass.bg)-.5;
          vec4 fine=texture2D(stoneGrain,plane*1.27+.12*grit.rg)-.5;
          float fissure=abs(dot(split.xyz,vec3(.64,.41,.23))+.23*grit.y);
          float joint=abs(dot(layer.xyz,vec3(.61,.43,.36))+.14*grit.z);
          float seam=smoothstep(.21,.43,max(fissure,joint));
          float slab=layer.x+.56*layer.z+.76*split.x+.54*mass.b;
          float relief=dot(grit,vec4(.68,.47,.34,.27))+dot(fine.rgb,vec3(.46,.24,.24));
          float chill=dot(grain.xyz,vec3(.21,.39,.19))+.38*mass.y+.46*slab;
          float shelf=siteNormal.y+.43*relief+.74*chill;
          float film=smoothstep(.22,.59,shelf-.27*seam);
          float exposed=smoothstep(-.41,.55,shelf);
          vec3 shale=outgoingLight*clamp(1.08+.54*slab+.73*relief-.72*seam,.28,1.83);
          vec3 chalk=mix(vec3(.33,.41,.58),vec3(.76,.85,.94),exposed)
            *(.84+.24*relief+.19*mass.x)*(1.-.78*siteNight);
          outgoingLight=mix(shale,chalk,film);
        }else if(type<2.5){
          vec4 veins=texture2D(stoneGrain,plane*vec2(.39,.018)+.027*mass.xy)-.5;
          vec4 air=texture2D(stoneGrain,plane*vec2(.96,.058)+.059*veins.gb)-.5;
          vec4 slab=texture2D(stoneGrain,plane*vec2(.044,.38)+.074*mass.gb)-.5;
          float ribbon=dot(veins.xyz,vec3(.56,.29,.18))+.49*air.g+.32*air.r;
          float band=smoothstep(.17,.43,abs(.53*mass.x+.57*slab.x+.19*veins.y));
          float vacuum=smoothstep(.22,.46,abs(veins.r+.24*air.y));
          float milk=smoothstep(.21,.63,.66*mass.y+.64*ribbon+.37*slab.g+.27*grain.b+.34*band);
          outgoingLight*=.87+.55*ribbon+.28*mass.y+.26*grain.b-.36*vacuum;
          outgoingLight+=vec3(.57,.72,.83)*(.33*milk+.13*band+.33*glancing*glancing)*(1.-.62*siteNight);
          outgoingLight+=vec3(.012,.069,.118)*(.81+.8*mass.x+.86*ribbon);
        }else if(type<3.5){
          outgoingLight*=.98+.12*mass.x+.08*grain.y+.09*grain.a;
        }else if(type<4.5){
          vec2 block=plane*vec2(.85,1.84)+.022*grain.xy;
          block.x+=.5*floor(block.y);
          vec2 joint=abs(fract(block)-.5);
          float seam=smoothstep(.435,.489,max(joint.x,joint.y))*(1.-smoothstep(.018,.29,fwidth(block.y)));
          float tone=texture2D(stoneGrain,(floor(block)+.5)/256.).a;
          vec4 stain=texture2D(stoneGrain,plane*vec2(.152,.012)+mass.gb*.019)-.5;
          outgoingLight*=.79+.44*tone-.39*seam+.35*grain.b+.28*mass.x+.24*grain.a+.38*stain.x;
        }else{
          vec4 rings=texture2D(stoneGrain,plane*vec2(.042,.94)+.033*mass.xy)-.5;
          float stripe=abs(fract(plane.y*3.18)-.5);
          float seam=smoothstep(.397,.494,stripe)*(1.-smoothstep(.03,.41,fwidth(plane.y*3.18)));
          outgoingLight*=.98+.53*rings.r+.29*rings.g+.16*grain.b+.23*mass.x-.43*seam;
        }
      }else if(type>5.5){
        if(type<6.5){
          vec3 pane=reflect(-eye,normal);
          float sky=smoothstep(-.24,.3,pane.y+.36*pane.x);
          float strip=fract(p.y*1.72+.23*p.x);
          vec3 daylight=vec3(.034,.067,.102)*sky+vec3(.19,.24,.29)*smoothstep(.78,1.,sky);
          vec3 interior=vec3(.79,.36,.11)*(.57+.56*strip+.16*sin(p.x*4.+p.z*3.));
          outgoingLight+=mix(daylight,interior,siteNight);
        }else if(type<7.5){
          outgoingLight+=vColor.rgb*(.54+1.19*siteNight);
        }else if(type<8.5){
          vec3 reflected=reflect(-eye,normal);
          float gleam=pow(max(0.,1.-abs(reflected.y-.39*reflected.x-.28)),11.);
          outgoingLight+=vColor.rgb*(.083+.49*gleam+.18*glancing);
        }else if(type<9.5){
          outgoingLight+=vColor.rgb*(.18+.39*siteNight);
        }else{
          vec2 st=vec2(p.x,-p.y);
          float rim=.035+.966*st.x;
          float x=st.x;
          float ridge=min(.235+abs(x-.49)*1.37,.45+abs(x-.73)*1.21);
          float edge=max(.003,fwidth(st.y)*.61);
          vec3 red=vec3(.98,.076,.012),ink=vec3(.013,.118,.178);
          vec3 patchColor=mix(red,vec3(1.,.72,.079),1.-smoothstep(.081,.085,distance(st,vec2(.68,.281))));
          patchColor=mix(patchColor,vec3(.98),smoothstep(ridge-edge,ridge+edge,st.y));
          patchColor=mix(patchColor,ink,smoothstep(ridge+.142-edge,ridge+.142+edge,st.y));
          patchColor=mix(patchColor,vec3(.094,.793,.717),smoothstep(.894,.91,st.y));
          patchColor=mix(patchColor,ink,1.-smoothstep(.054,.064,rim));
          outgoingLight=patchColor*(outgoingLight+.34+.28*siteNight)*(.97+.053*sin(p.z*7.));
        }
      }
      #include <opaque_fragment>
    `).replace('#include <fog_fragment>',`
      #ifdef USE_FOG
        // Match the haze of the surrounding snow. A fully fogged cliff
        // would cut a flat, bright silhouette into the darker terrain.
        float depth=fogDensity*vFogDepth;
        float farBank=smoothstep(160.,680.,vFogDepth);
        depth*=1.-.32*farBank;
        float haze=(1.-exp(-depth*depth))*(1.-.26*farBank);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,haze);
      #endif
    `)
  }
  return mat
}
