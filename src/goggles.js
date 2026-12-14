import {BufferGeometry,Float32BufferAttribute} from 'three'

function panel(points,indices,colors){
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(points,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  g.userData.panel=colors
  return g
}

// A toric shield, with a separate radius for face wrap and vertical roll.
// Cut the outline out of the smooth surface so the reflection doesn't kink
// across the bridge of the nose. Dimensions and trim offsets are in metres.
export function goggles(){
  const cols=36,rows=14
  const points=[],indices=[],colors=[],normals=[],coating=[],outline=[]
  function sample(u,v,width=0,inset=0){
    const theta=u*(1.29-.094*v**8+width*.042)
    const y=.093+.007*u*u+v*(.044-.012*u**8+width*.005)
      +.010*(1-v)*Math.exp(-66*u*u)
    const phi=Math.asin((y-.084)/.112)
    const r=.033+(.112-inset)*Math.cos(phi)
    points.push(r*Math.sin(theta),y,-.047-r*Math.cos(theta))
    return [theta,phi]
  }
  for(let j=0;j<=rows;j++){
    for(let i=0;i<=cols;i++){
      const u=1-2*i/cols,v=1-2*j/rows
      const a=colors.length,b=a+cols+1
      const [theta,phi]=sample(u,v)
      normals.push(Math.cos(phi)*Math.sin(theta),Math.sin(phi),-Math.cos(phi)*Math.cos(theta))
      colors.push(0x166391)
      const edge=Math.min((1-Math.abs(u))*8,(1-Math.abs(v))*3.8)
      coating.push(Math.round(36+219*Math.min(1,edge)))
      if(j<rows&&i<cols)indices.push(a,b,a+1,b,b+1,a+1)
      // Wind the seal around the exact boundary, duplicating the outer
      // vertices to keep the bevel's normals off the reflective surface.
      if(!j)outline[i]=[u,v]
      else if(i===cols)outline[cols+j]=[u,v]
      else if(j===rows)outline[2*cols+rows-i]=[u,v]
      else if(!i)outline[2*(cols+rows)-j]=[u,v]
    }
  }
  // Lip, metal bevel, rubber gasket, foam backing against the face.
  const profile=[
    [0,0,0x112339],[.24,-.001,0x263f54],[.44,-.0014,0xa3c2ce],
    [.66,-.001,0x27333f],[1,.002,0x121b26],[.91,.014,0x243342],[.63,.049,0x101822]
  ]
  const count=outline.length
  for(const [width,inset,color] of profile){
    const start=colors.length
    for(let i=0;i<count;i++){
      const a=start+i,b=start+(i+1)%count
      sample(...outline[i],width,inset)
      colors.push(color)
      if(start>coating.length)indices.push(a-count,b-count,a,a,b-count,b)
    }
  }
  const g=panel(points,indices,colors)
  g.attributes.normal.array.set(normals)
  g.userData.coating=coating
  return g
}

// A moulded side buckle overlaps the end of the strap. The two inlays
// form the mountain chevron used on the gloves and the ski pole caps.
export function buckle(s){
  const xyz=[],colors=[],indices=[]
  function vertex(color,x,y,z){
    xyz.push(s*(x+.061*(z+.025)),y,z)
    colors.push(color)
  }
  function patch(color,x,z,y,w,h,slope=0){
    const k=colors.length
    for(const a of [-1,1]){
      for(const b of [-1,1]){
        vertex(color,x,y+a*h+slope*b*w,z+b*w)
      }
    }
    if(s>0)indices.push(k,k+2,k+1,k+1,k+2,k+3)
    else indices.push(k,k+1,k+2,k+1,k+3,k+2)
  }
  patch(0x141e2a,.1365,-.034,.116,.032,.015)
  // Return the edges into the band so the buckle has thickness in profile.
  for(const [a,b] of [[0,2],[2,3],[3,1],[1,0]]){
    const k=colors.length
    for(const x of [.119,.1365])for(const j of [a,b]){
      vertex(0x141e2a,x,xyz[3*j+1],xyz[3*j+2])
    }
    if(s>0)indices.push(k,k+1,k+2,k+2,k+1,k+3)
    else indices.push(k,k+2,k+1,k+2,k+3,k+1)
  }
  patch(0xe14a21,.137,-.026,.116,.019,.010)
  patch(0xff7529,.1375,-.026,.123,.019,.003)
  patch(0xfff9e9,.138,-.032,.116,.0065,.0025,.85)
  patch(0xfff9e9,.138,-.019,.116,.0065,.0025,-.85)
  patch(0x354d5f,.137,-.055,.116,.004,.0155)
  patch(0x83919b,.1375,-.052,.116,.0009,.013)
  return panel(xyz,indices,colors)
}

// Sample the live panorama in the reflected world direction. The camera,
// weather and replay clock all come from the same frame as the sky.
export function mirror(shader,sky){
  for(const k of ['pano','weather','turn','descent','clock'])shader.uniforms[k]=sky[k]
  shader.vertexShader='attribute float coating; varying float mirrorMask;\n'+(shader.vertexShader||'')
    .replace('#include <begin_vertex>','#include <begin_vertex>\nmirrorMask=coating;')
  shader.fragmentShader=`
    varying float mirrorMask;
    uniform sampler2D pano;
    uniform float weather,turn,descent,clock;
  `+shader.fragmentShader.replace('#include <opaque_fragment>',`
    if(mirrorMask>0.){
      vec3 reflected=reflect(-view,normal);
      vec3 ray=inverseTransformDirection(reflected,viewMatrix);
      bool dusk=weather==1.,storm=weather==2.;
      float az=atan(ray.x,-ray.z);
      float u=(dusk?.48:turn)+.343*az*inversesqrt(1.+.25*az*az);
      float v=(dusk?.447:.541)+.615*ray.y-.015*descent;
      v+=.08*smoothstep(.46,.62,abs(u-.5));
      vec3 photo=texture2D(pano,vec2(u,v),-.34).rgb;
      // Fade the edges of the panorama into soft uphill snow and sky.
      float cover=smoothstep(-.12,.078,u)*(1.-smoothstep(.922,1.12,u));
      cover*=smoothstep(-.78,-.47,ray.y)*(1.-smoothstep(.55,.93,ray.y));
      vec3 bank=mix(vec3(.046,.084,.22),vec3(.36,.57,.83),smoothstep(-1.,-.06,ray.y));
      bank*=1.-.82*smoothstep(.03,.82,ray.y);
      vec3 reflection=mix(bank,photo,cover);
      float edge=1.-saturate(dot(view,normal));
      // The short-wave coating shifts towards indigo at grazing angles.
      vec3 tint=mix(vec3(.035,.63,1.08),vec3(.19,.082,.58),smoothstep(.09,.62,edge));
      if(dusk){
        tint+=vec3(.53,.106,.02);
        reflection*=vec3(1.,.87,.85);
      }else if(storm){
        reflection=mix(vec3(.43,.61,.795),vec3(dot(reflection,vec3(.21,.7,.09))),.52);
        tint=mix(tint,vec3(.41,.56,.78),.48);
      }else if(moonlit){
        // Resolve the bright lower fringe and a diffuse violet band.
        float t=clock*.046;
        float wave=ray.y-.198-.029*sin(az*4.+t*.72)-.041*sin(az*9.-t);
        float fall=max(0.,wave);
        float rays=(.81+.19*sin(24.*az+t))*(.69+.31*cos(4.*az-t));
        reflection*=vec3(.19,.24,.29);
        reflection+=rays*vec3(.03,1.29,.61)*smoothstep(-.06,.018,wave)*exp(-10.*fall);
        reflection+=rays*vec3(.71,.12,.37)*exp(-10.*abs(wave-.163));
      }
      vec3 film=reflection*tint*(.62+.31*edge)+vec3(.003,.005,.014);
      film+=smoothstep(.3,.96,reflection.g)*reflection*vec3(.15,.15,.32);
      #if NUM_DIR_LIGHTS > 0
        float beam=length(reflected-sun);
        // Preserve the glint's energy when the whole disc fits in a pixel.
        vec3 footprint=fwidth(reflected);
        float width=.0016+.22*dot(footprint,footprint);
        float disc=.0027/width*exp(-beam*beam/width);
        film+=directionalLights[0].color*(storm?.08:1.)*(.19*exp(-8.*beam)+disc);
      #endif
      outgoingLight=film*mirrorMask+sheen*(.008+.37*grazing);
    }
    #include <opaque_fragment>
  `)
}
