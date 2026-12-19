import {white,steel,iron,oak,SNOW,METAL,LAMP,PAINT} from './landmarkcraft.js'
import {crag} from './outcrops.js'

const {cos,sin,PI}=Math
const blue=0x156182,red=0xe93c23,teal=0x26b5b8,amber=0xffac21

// Parked ice yachts. The outrigger and the keel meet three steel runners.
// The cambers of the two sails follow opposite sides of the same spar.
function iceboat({g,ground,post},x,z,yaw,k,color,accent){
  const p=(d,h,w=0)=>[x+k*(d*cos(yaw)-w*sin(yaw)),y+k*h,z+k*(w*cos(yaw)+d*sin(yaw))]
  const y=ground(x,z)
  for(const [d,w] of [[-2.06,0],[1.33,1.49],[1.33,-1.49]]){
    g.tube(p(d-.58,.035,w),p(d+.61,.035,w),.073*k,steel,METAL,5)
    g.tube(p(d-.73,.19,w),p(d-.58,.035,w),.078*k,steel,METAL,5)
    g.tube(p(d,.067,w),p(d,.44,w),.115*k,iron)
  }
  g.tube(p(1.33,.45,1.53),p(1.33,.45,-1.53),.129*k,oak)
  g.tube(p(-2.25,.46),p(2.04,.46),.172*k,color,PAINT,8,.22*k,true)
  for(const side of [-1,1]){
    g.face(p(-.82,.27),p(1.82,.32),p(2.24,.97,side*.53),p(-.91,.71,side*.39),color,PAINT)
    g.tube(p(-.91,.71,side*.39),p(2.24,.97,side*.53),.082*k,oak)
    g.tube(p(.17,.91,side*.46),p(1.56,.89,side*.5),.062*k,white)
    g.tube(p(1.33,.51,1.46*side),p(0,8),.015*k,steel)
  }
  g.face(p(-.91,.71,-.39),p(2.24,.97,-.53),p(2.24,.97,.53),p(-.91,.71,.39),iron)
  g.tube(p(0,.48),p(0,10.7),.089*k,iron,0,8,.052*k)
  g.tube(p(0,1.32),p(4.72,1.68),.06*k,steel,METAL,6)
  g.tube(p(-2.21,.4),p(0,10.48),.018*k,iron)
  g.face(p(0,10.7),p(1.61,10.46),p(0,10.21),null,color,PAINT)
  // Horizontal panels share edges and roll gently toward the leech.
  for(const main of [true,false]){
    function cloth(i,j){
      const u=i/6,v=j/13,span=1-v
      const chord=main?4.57*span**.75:1.93*span
      const h=main?1.43+8.79*v+.36*u*span:1.09+7.23*v+.33*span*(1-u)
      return p((main?1:-1)*(.085+u*chord),h,.39*span*sin(u*PI))
    }
    for(let j=0;j<13;j++){
      const dye=main?(j<2?blue:j===2||j===9?white:j===8?accent:color)
        :j===3?accent:j<3?color:white
      for(let i=0;i<6;i++){
        g.face(cloth(i,j),cloth(i+1,j),cloth(i+1,j+1),j===12?null:cloth(i,j+1),dye,
          dye===white?0:PAINT,.93+.065*sin(i*.79))
      }
      g.tube(cloth(6,j),cloth(6,j+1),.028*k,iron,0,5)
    }
  }
  post(x,z,1.95*k,10.65*k,'tower')
}

// The block joints on alternate rows are staggered. An angled tunnel
// extends beyond the dome, so there is a real shadow under its arch.
function snowhouse({g,ground,post},x,z,r){
  const y=ground(x,z)
  const shell=(a,h,b)=>{
    const radius=r*b*cos(h)
    return [x+radius*sin(a),y-.15+r*.82*sin(h),z+radius*cos(a)]
  }
  for(let j=0;j<7;j++){
    const a=PI*j/15,b=a+PI/15,n=22-2*j
    for(let i=0;i<n;i++){
      const left=2*PI*(i+.5*(j%2))/n,right=left+2*PI/n
      const tone=.88+.1*sin(41*i+7*j)
      const A=shell(left,a,.996),B=shell(right,a,.996)
      const C=shell(right,b,.972),D=shell(left,b,.972)
      g.face(A,B,C,D,white,SNOW,tone)
      g.face(D,C,shell(right,b,.996),shell(left,b,.996),0x9fb7cb)
      const offset=.008
      g.face(A,shell(left+offset,a,.998),shell(left+offset,b,.974),D,0xa3c3d6)
    }
  }
  g.drum(x,y+r*.79-.17,z,.17*r,.22,white,SNOW,14,.13*r)
  const arch=(a,radius,depth)=>[x+radius*cos(a),y-.12+radius*sin(a),z+r*depth]
  for(let i=0;i<12;i++){
    const a=PI*i/12,b=a+PI/12,R=r*.46,h=R*.74
    g.face(arch(a,R,.73),arch(b,R,.73),arch(b,R,1.28),arch(a,R,1.28),white,SNOW)
    g.face(arch(a,R,1.28),arch(b,R,1.28),arch(b,h,1.28),arch(a,h,1.28),white,SNOW,i%2?.92:1)
    g.face(arch(a,h,1.28),arch(b,h,1.28),arch(b,h,1.06),arch(a,h,1.06),0x688da2)
    g.face(arch(a,h,1.06),arch(b,h,1.06),[x,y-.12,z+r*1.06],null,0x152e42)
  }
  post(x,z,.987*r,.85*r,'ice')
  post(x,z+r*1.02,r*.42,r*.46,'ice')
}

// A wooden runner sled carrying a lantern and a ski pack.
function sled({g,ground,post},x,z){
  const y=ground(x,z)+.03
  for(const side of [-1,1]){
    const a=z+.46*side
    g.tube([x-1.68,y,a],[x+1.42,y,a],.066,steel,METAL)
    g.tube([x+1.42,y,a],[x+1.77,y+.36,a],.065,oak)
    g.tube([x+1.77,y+.36,a],[x+1.52,y+.51,a],.058,oak)
    for(const d of [-1,0,1])g.box(x+d,y+.22,a,.085,.45,.09,red)
  }
  for(let i=-2;i<3;i++)g.box(x,y+.45,z+i*.21,3.28,.095,.19,oak)
  g.box(x-.57,y+.86,z,1.11,.74,.83,red,PAINT)
  g.box(x-.57,y+1.22,z,1.03,.2,.77,amber)
  g.box(x-.57,y+.94,z,.14,.84,.86,iron)
  g.drum(x+.69,y+.52,z,.184,.39,0xffb942,LAMP,7)
  g.drum(x+.69,y+.89,z,.23,.14,iron,0,7,.13)
  post(x,z,1.2,1.27,'tower')
}

export function harbour(site){
  iceboat(site,-24,33,2.66,1.14,red,amber)
  iceboat(site,44,21,-.44,.86,teal,red)
  iceboat(site,34,-36,.51,1.15,amber,red)
  iceboat(site,-68,4,2.93,.85,teal,amber)
  snowhouse(site,-29,-16,4.55)
  snowhouse(site,-38,-25,3.61)
  sled(site,-23,-9)
  sled(site,37,17)
  // Broken ice ridges run along the far shore. Keep an open vista in
  // the middle and a wide route around the mooring to the east.
  for(const side of [-1,1]){
    for(let j=0;j<9;j++){
      const z=-59+j*3.11+(site.rand()-.5)*4
      const x=side*(53+j*6.36+site.rand()*4)
      const r=3.45+3.04*site.rand()
      const h=(side===-1?23:14)*(.53+.73*site.rand())*(1-.088*Math.abs(j-3))
      crag(site,x,z,r,h,side*(1.3+6*site.rand()),true,r*.97,.16+.31*site.rand())
      site.post(x,z,r*.94,h,'ice')
      const a=x-side*4.2,b=z+4.8
      crag(site,a,b,3.84,h*.31,side*4.6,true,3.7,.43)
      site.post(a,b,3.52,h*.31,'ice')
    }
  }
}
