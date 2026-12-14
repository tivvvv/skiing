import {DataTexture,LinearFilter,Matrix3,Vector3} from 'three'
import {basketOffset,poleLength} from './poles.js'

// In performance mode the light has no shadow pass. Rasterise a small
// silhouette of the articulated skier in the plane normal to the light.
// Its extent follows the body, not the length of the shadow on the slope.
const size=128,extent=4.2,scale=size/extent,centre=.58
const {abs,min,max,ceil,floor,sqrt}=Math

// Rounded sections in the local coordinates of each moving part. Limb
// transforms already contain the longitudinal stretch from the IK solver.
function sections(root){
  const parts=[]
  function part(name,radius,a,b,blade=false){
    const mesh=root.getObjectByName(name)
    parts.push({mesh,radius,a:new Vector3(...a),b:new Vector3(...b),blade})
  }
  part('pelvis',.115,[-.1,0,0],[.1,0,0])
  part('jacket',.192,[0,.05,0],[0,.355,0])
  part('jacket',.118,[-.145,.418,0],[.145,.418,0])
  part('jacket',.126,[0,.153,.163],[0,.373,.163])
  part('jacket',.091,[0,.474,0],[0,.618,-.018])
  part('helmet',.134,[0,.074,-.029],[0,.148,-.015])
  for(const side of ['left','right']){
    part('sleeve-'+side,.094,[0,0,0],[0,.30,0])
    part('forearm-'+side,.077,[0,.033,0],[0,.30,0])
    part('glove-'+side,.066,[0,-.03,0],[0,.023,0])
    part('thigh-'+side,.106,[0,0,0],[0,.424,0])
    part('shin-'+side,.097,[0,-.055,0],[0,.417,0])
    part('pole-'+side,.012,[0,0,0],[0,-poleLength,0])
    part('pole-'+side,.033,[0,-basketOffset,0],[0,-basketOffset,0])
    part('ski-'+side,.07,[0,.101,-.12],[0,.101,.157])
    part('ski-'+side,.046,[0,.015,-.862],[0,.017,.712],true)
    part('ski-'+side,.039,[0,.022,-.85],[0,.119,-.977],true)
  }
  for(const z of [-.279,.279])part('snowboard',.073,[-.105,.109,z],[.106,.109,z])
  part('snowboard',.135,[0,.017,-.739],[0,.017,.683],true)
  return parts
}

// R stores signed distance from the outline. G stores the caster's depth
// along the light ray. B is the section radius so thin poles and edges
// lose coverage as their penumbra grows instead of turning into thick bars.
function capsule(pixels,a,b,radius){
  const x0=size*.5+scale*a.x-.5,y0=size*.5+scale*(a.y-centre)-.5
  const dx=scale*(b.x-a.x),dy=scale*(b.y-a.y)
  const inv=1/max(.00001,dx*dx+dy*dy),pad=(radius+.16)*scale
  const left=max(0,ceil(x0+min(0,dx)-pad)),right=min(size-1,floor(x0+max(0,dx)+pad))
  const first=max(0,ceil(y0+min(0,dy)-pad)),last=min(size-1,floor(y0+max(0,dy)+pad))
  const width=Math.round(radius*1024)
  for(let y=first;y<=last;y++){
    const v=y-y0
    let i=4*(size*y+left)
    for(let x=left;x<=right;x++,i+=4){
      const u=x-x0,t=min(1,max(0,(u*dx+v*dy)*inv))
      const px=u-t*dx,py=v-t*dy
      // Uint8 truncates. Round to the nearest bin and keep the previous
      // caster on ties to avoid flicker where sections overlap.
      const edge=128.5+800*(radius-sqrt(px*px+py*py)/scale)
      if(edge<pixels[i]+1||pixels[i]===255)continue
      pixels[i]=min(255,edge)
      pixels[i+1]=min(255,max(0,128.5+48*(a.z+t*(b.z-a.z))))
      pixels[i+2]=width
      pixels[i+3]=255
    }
  }
}

const visibility=`
  uniform sampler2D silhouette;
  uniform mat3 sunPlane;
  uniform vec3 casterOrigin;
  float riderVisibility(vec3 site,float sky){
    vec3 p=sunPlane*(site-casterOrigin);
    vec2 uv=(p.xy-vec2(0.,${centre}))/${extent}+.5;
    if(any(greaterThan(abs(uv-.5),vec2(.5))))return 1.;
    vec3 sampleData=texture2D(silhouette,uv).rgb*255.;
    float edge=(sampleData.r-128.)/800.;
    float height=(sampleData.g-128.)/48.-p.z;
    float radius=sampleData.b/1024.;
    float depth=height+radius;
    if(depth<=0.||edge<=-.159)return 1.;
    float penumbra=sky==2.?.062+.066*depth:sky==3.?.041+.021*depth:.029+.011*depth;
    float w=min(.15,penumbra);
    float cover=smoothstep(-w,w,edge)-smoothstep(-w,w,edge-2.*radius);
    float strength=sky==2.?.67:sky==3.?.81:.94;
    return 1.-strength*cover*smoothstep(0.,.058,depth)*(1.-smoothstep(10.,16.,depth));
  }
`

export function riderShadow(root,sun){
  const parts=sections(root)
  const pixels=new Uint8Array(size*size*4),map=new DataTexture(pixels,size,size)
  map.minFilter=map.magFilter=LinearFilter
  const origin=new Vector3(),light=new Vector3(),right=new Vector3(),up=new Vector3()
  const a=new Vector3(),b=new Vector3(),across=new Vector3(),plane=new Matrix3()
  let last
  function update(frame){
    if(frame===last)return
    last=frame
    origin.setFromMatrixPosition(root.matrixWorld)
    light.subVectors(sun.position,sun.target.position).normalize()
    right.set(light.z,0,-light.x).normalize()
    if(!right.lengthSq())right.x=1
    up.crossVectors(light,right)
    plane.set(right.x,right.y,right.z,up.x,up.y,up.z,light.x,light.y,light.z)
    pixels.fill(0)
    for(const part of parts){
      if(!part.mesh.visible)continue
      const matrix=part.mesh.matrixWorld
      a.copy(part.a).applyMatrix4(matrix).sub(origin).applyMatrix3(plane)
      b.copy(part.b).applyMatrix4(matrix).sub(origin).applyMatrix3(plane)
      let r=part.radius
      if(part.blade){
        // Keep the component of deck width perpendicular to the projected
        // running edge. Reserve just over one texel for the edge itself
        // so it stays continuous when the deck turns into the light.
        across.setFromMatrixColumn(matrix,0).applyMatrix3(plane)
        const dx=b.x-a.x,dy=b.y-a.y
        r=.02+r*abs(across.x*dy-across.y*dx)/max(.001,sqrt(dx*dx+dy*dy))
      }
      capsule(pixels,a,b,r)
    }
    map.needsUpdate=true
  }
  function bind(shader){
    shader.uniforms.silhouette={value:map}
    shader.uniforms.casterOrigin={value:origin}
    shader.uniforms.sunPlane={value:plane}
    // Keep the terrain's own ambient light, shelter and specular response.
    shader.fragmentShader=visibility+shader.fragmentShader.replace(
      'min(snowShadow(),','min(riderVisibility(skiP,weather),')
  }
  return {bind,update,dispose:()=>map.dispose()}
}
