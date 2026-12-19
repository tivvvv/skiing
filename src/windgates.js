import * as T from 'three'
import {craft,white} from './landmarkcraft.js'
import {mountainWind} from './wind.js'

const {sin,cos,PI}=Math
// A unit opening shared by all gates. The radial tubes and side ribbons
// are independent of the station, terrain, wind, or run clock.
function wicket(kind){
  const g=craft(),light=craft()
  if(kind==='sprint'){
    for(const side of [-1,1]){
      const x=side*1.011
      g.drum(x,-.28,0,.011,1.34,white,3,8,.008)
      g.drum(x,-.12,0,.039,.43,white,4,10,.034)
      g.drum(x,1.052,0,.024,.035,white,5,10,.017)
      for(let j=0;j<14;j++)for(let i=0;i<8;i++){
        const v=(a,b)=>[x+side*.32*a/8,.14+.89*b/14,0]
        g.face(v(i,j),v(i+1,j),v(i+1,j+1),v(i,j+1),white,6)
      }
    }
  }else{
    const boost=kind==='trick'
    const point=(i,r,z=0)=>[cos(i*PI/48)*r,sin(i*PI/48)*r,z]
    for(let i=0;i<96;i++){
      const tube=(k,j)=>{
        const a=j*PI/5
        const w=boost?.031:.041
        return point(k,1+w*cos(a),w*sin(a))
      }
      for(let j=0;j<10;j++)g.face(tube(i,j),tube(i+1,j),tube(i+1,j+1),tube(i,j+1),white,0)
      light.face(point(i,.79),point(i,1.21),point(i+1,1.21),point(i+1,.79),white,7)
    }
    // A rising pair of swept chevrons crowns each takeoff.
    if(boost)for(const side of [-1,1])for(let j=0;j<2;j++){
      const y=1.203+.122*j
      const a=[0,y,0],b=[side*.281,y-.138,0],c=[side*.258,y-.171,0],d=[0,y-.087,0]
      g.face(a,b,c,d,white,1)
      g.face([0,y+.023,0],[side*.284,y-.121,0],b,a,white,2)
    }
  }
  // A soft footprint is pitched to the snow separately at each foot.
  for(const side of [-1,1])light.face([-1,side,-1],[1,side,-1],[1,side,1],[-1,side,1],white,8)
  // Particle identifiers fit in the finish byte. Emit the four corners
  // in the shader so an arbitrary frame can be drawn without simulation.
  for(let i=0;i<52;i++)light.face([-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],white,i+9)
  const solid=g.geometry(),halo=light.geometry()
  solid.boundingSphere=new T.Sphere(new T.Vector3(),16)
  halo.boundingSphere=new T.Sphere(new T.Vector3(0,0,-7),24)
  return {solid,halo}
}

const vertexShader=`
  attribute float finish;
  uniform float radius,clock,age,pulse,typeId;
  uniform vec2 foot,breeze,anchor;
  uniform vec4 slope;
  varying vec4 local;
  varying vec3 faceNormal,viewRay;
  #include <fog_pars_vertex>
  void main(){
    vec3 q=position;
    local=vec4(position,finish);
    float elapsed=max(age,0.);
    if(finish>8.){
      if(age<0.||pulse==0.){
        gl_Position=vec4(2.,2.,2.,1.);
        return;
      }
      float seed=fract((finish-9.)*.61803399);
      float k=fract(finish*.39581),phase=seed*3.57-.215;
      vec2 radial=vec2(cos(phase),sin(phase));
      float side=sign(radial.x);
      float u=elapsed*(1.05+.43*k);
      vec2 start=radial*radius;
      if(typeId==2.){
        start=vec2(side*radius,.7+4.9*k+(side<0.?foot.x:foot.y));
        radial=normalize(vec2(side,.41+radial.y));
      }
      vec2 tangent=vec2(-radial.y,radial.x);
      float extent=(.11+.74*k*k)*(.45+.55*sin(min(3.14,6.*u)));
      vec2 xy=start+radial*(u*(1.27+2.6*k)+position.x*extent)
        +tangent*(.04*sin(clock*6.+finish)+position.y*(.033+.045*seed));
      q=vec3(xy+vec2(u*breeze.x,.84*u-5.1*u*u),-u*(16.+14.*seed)-position.x*extent);
    }else if(finish==8.){
      vec2 patchCoord=position.xz;
      local.xy=patchCoord;
      vec2 offset=patchCoord*(typeId==2.?1.14:1.68);
      float y=position.y<0.?foot.x:foot.y;
      y+=dot(offset,position.y<0.?slope.xy:slope.zw);
      q=vec3(offset.x+(position.y<0.?anchor.x:anchor.y),y+.041,offset.y);
    }else{
      if(finish==6.){
        float side=sign(q.x),u=(abs(q.x)-1.011)/.32,v=(q.y-.14)/.89;
        local.xy=vec2(u,v);
        float wave=sin(5.*u+2.*v-clock*4.+side)+.34*sin(9.*u-2.*v-clock*5.7);
        local.z=side;
        q.x=side*(1.011+.32*u*(.79+.24*sin(v*2.8)));
        q.y+=u*(.127-.19*pow(max(0.,v),5.)+.015*wave);
        q.z=u*(.067*breeze.y+wave*(.023+.022*breeze.x));
      }
      q*=radius;
      if(typeId==2.)q.y+=q.x<0.?foot.x:foot.y;
      else q.xy*=1.+pulse*elapsed*.65;
    }
    vec4 mvPosition=modelViewMatrix*vec4(q,1.);
    faceNormal=normalMatrix*normal;
    viewRay=-mvPosition.xyz;
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }`

const fragmentShader=`
  varying vec4 local;
  varying vec3 faceNormal,viewRay;
  uniform float clock,age,pulse,leading,typeId,dark;
  #include <fog_pars_fragment>
  void main(){
    float piece=local.w,e=max(age,0.);
    if((piece<.5||(piece>2.5&&piece<5.5))&&!gl_FrontFacing)discard;
    float flash=pulse*(1.-smoothstep(.0,.32,e));
    vec3 ink=vec3(.011,.048,.088),silver=vec3(.28,.64,.85);
    vec3 gold=vec3(1.,.337,.009),sun=vec3(1.,.895,.48);
    vec3 hue=mix(silver,gold,leading),white=mix(vec3(.88,.99,1.),sun,leading);
    vec3 color=hue;
    float alpha=1.-smoothstep(.015,.15+.17*pulse,e);
    if(piece<.5){
      vec3 N=normalize(faceNormal);
      float a=atan(local.y,local.x);
      float u=abs(length(local.xy)-1.)/(typeId==1.?.031:.041);
      float gleam=pow(max(0.,sin(a*3.-clock*1.65)),18.);
      float facets=pow(max(0.,N.y*.52+abs(N.z)*.86),18.);
      float band=smoothstep(.61,.825,u);
      color=mix(hue*(.72+.31*abs(N.z)),ink,band);
      color+=white*(.33*facets+.42*gleam+.33*dark)*(1.-band);
      color=mix(color,white,1.-smoothstep(.061,.164,u));
      float tick=abs(fract(a*2.54648+.5)-.5);
      color=mix(color,ink,.83*(1.-smoothstep(.021,.04,tick)));
      color+=white*(1.-smoothstep(.003,.012,tick))*.77;
    }else if(piece<2.5){
      color=piece<1.5?mix(hue,white,.31):ink;
    }else if(piece<5.5){
      color=piece<3.5?ink:piece>4.5?white:mix(hue,ink,step(.189,local.y));
      float roundness=clamp(dot(normalize(faceNormal),normalize(viewRay)),0.,1.);
      color*=.37+.5*roundness+.13*pow(roundness,10.);
      if(piece>3.5&&piece<4.5){
        if(abs(local.y-.245)<.018)color=white;
        if(abs(local.y-.054)<.009||local.y<.022)color=ink;
        color*=.56+.44*smoothstep(.0,.17,local.y);
      }
    }else if(piece<6.5){
      float x=local.x,y=local.y;
      float dart=y+.16*abs(x-.51);
      color=mix(ink,hue,smoothstep(.297,.31,dart));
      color=mix(color,ink,smoothstep(.76,.77,dart));
      float stripe=abs(fract(dart*6.4+.06)-.5);
      if(dart>.314&&dart<.76)color=mix(color,vec3(1.),1.-smoothstep(.156,.19,stripe));
      if(abs(dart-.23)<.019||abs(dart-.857)<.026)color=hue;
      if(x<.038||x>.965)color=ink;
      // A bound hem, small eyelets and alternating areas of slack and
      // tension. Phase follows the actual wind displacement above.
      float seam=min(min(x,1.-x),2.7*min(y,1.-y));
      if(seam<.029)color=mix(ink,vec3(.27),.21);
      float grommet=length(vec2(x-.061,2.74*(min(y,1.-y)-.028)));
      if(grommet<.026)color=grommet<.014?ink:vec3(.65);
      float fold=5.*x+2.*y-clock*4.+local.z;
      float ripple=9.*x-2.*y-clock*5.7;
      float shade=.73+.24*cos(fold)+.15*cos(ripple)+.053*sin(16.*y+fold);
      color*=mix(.83,shade,smoothstep(.0,.27,x))*(.89+.11*smoothstep(.0,.12,seam));
    }else if(piece<7.5){
      float d=length(local.xy)-1.,a=atan(local.y,local.x);
      float gleam=pow(max(0.,sin(a*3.-clock*1.65)),6.);
      float trail=1.-smoothstep(.002,.009,abs(d-.079-.014*sin(a*5.-clock)));
      color=mix(hue,white,gleam);
      alpha*=max(exp(-abs(d)*17.)*(.63+.43*dark+.5*flash),trail*gleam);
    }else if(piece<8.5){
      float d=length(local.xy);
      alpha*=(1.-smoothstep(.06,.91,d))*(1.-.75*d);
      if(typeId==2.){
        color=vec3(.039,.114,.19);
        alpha*=.49;
      }else{
        color=mix(hue,white,.45*(1.-d));
        alpha*=.45+.39*dark;
      }
    }else{
      float k=fract(piece*.39581);
      float taper=abs(local.x)+.54*abs(local.y);
      alpha=(1.-smoothstep(.43,.99,taper))*(1.-smoothstep(.1,.72,e*(1.05+.43*k)));
      color=mix(hue,white,step(.55,k));
    }
    if(alpha<.006)discard;
    gl_FragColor=vec4(mix(color,white,.61*flash),alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }`

function instance(parent,geometry){
  const uniforms={...T.UniformsUtils.clone(T.UniformsLib.fog),foot:{value:new T.Vector2()},
    slope:{value:new T.Vector4()},breeze:{value:new T.Vector2()},anchor:{value:new T.Vector2()}}
  for(const key of ['radius','clock','age','pulse','typeId','dark','leading'])uniforms[key]={value:0}
  const group=new T.Group()
  const mesh=halo=>{
    const mat=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,
      side:T.DoubleSide,transparent:true,depthWrite:!halo,fog:true})
    mat.forceSinglePass=true
    const part=new T.Mesh(halo?geometry.halo:geometry.solid,mat)
    part.renderOrder=halo?2:1
    group.add(part)
    return part
  }
  parent.add(group)
  return {group,solid:mesh(false),halo:mesh(true),uniforms}
}

export function windgates(scene,world){
  const shapes={},pool=[],wind={}
  let root
  function update(p,t,weather,activity,events){
    if(!activity){
      if(root?.visible){
        root.visible=false
        scene.remove(root)
      }
      return
    }
    if(!root){
      root=new T.Group()
      root.name='Wind gates'
    }
    if(!root.parent)scene.add(root)
    root.visible=true
    const {kind,points}=activity
    const geometry=shapes[kind]??=wicket(kind)
    let next=true
    for(let i=0;i<points.length;i++){
      const point=points[i],event=events?.[i]
      const n=pool[i]??=instance(root,geometry)
      const {group,solid,halo,uniforms:u}=n
      const {x,s,r,angle}=point
      const age=event?p.time-event.at:-1
      // The landing may subsequently revise the score. A verified aerial
      // crossing still emits the same gust on either side of a rewind.
      const passed=age>=0&&(event.hit||event.landed!=null)
      const current=age<0&&next
      if(current)next=false
      group.visible=s-p.s>-240&&Math.hypot(p.x-x,p.s-s)<575&&age<(passed?.72:.15)
      if(!group.visible)continue
      if(n.point!==point||solid.geometry!==geometry.solid){
        solid.geometry=geometry.solid
        halo.geometry=geometry.halo
        group.position.set(x,world.height(x,s)+(kind==='sprint'?0:kind==='trick'?2.4:1.5),-s)
        group.rotation.y=-angle
        const a=sin(angle),b=cos(angle)
        const foot=(dx,z=0)=>world.height(x+dx*b-z*a,s-dx*a-z*b)-group.position.y
        const cross=dx=>foot(dx+.5)-foot(dx-.5)
        const along=dx=>foot(dx,.5)-foot(dx,-.5)
        // Locate the two arc intersections independently on banked snow.
        function edge(side){
          if(kind==='sprint')return side*r*1.011
          let lo=0,hi=r
          for(let j=0;j<10;j++){
            const d=(lo+hi)*.5,y=foot(side*d)
            if(d*d+y*y>r*r)hi=d
            else lo=d
          }
          return side*(lo+hi)*.5
        }
        const l=edge(-1),h=edge(1)
        u.anchor.value.set(l,h)
        u.foot.value.set(foot(l),foot(h))
        u.slope.value.set(cross(l),along(l),cross(h),along(h))
        n.point=point
      }
      mountainWind(t,weather,x,s,wind)
      u.radius.value=r
      u.typeId.value=kind==='sprint'?2:kind==='trick'?1:0
      u.clock.value=t+i*1.17
      u.dark.value=weather===3?1:0
      u.age.value=age
      u.pulse.value=passed?1:0
      const previous=events?.[i-1]
      u.leading.value=age>=0?1:current?(previous?Math.min(1,(p.time-previous.at)*6):1):0
      u.breeze.value.set(wind.x,wind.z*cos(angle)+wind.x*sin(angle))
    }
    for(let i=points.length;i<pool.length;i++)pool[i].group.visible=false
  }
  return {update}
}
