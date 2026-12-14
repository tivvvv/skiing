// A fictional bowl with a hand-shaped profile informed by the elevation
// raster. Short uphill steps have been graded out,
// with lateral wind lips and snow drifts overlaid for the playable descent.
const profile = [
  2670,2603,2546,2501,2464,2424,2361,2290,2228,2160,
  2109,2070,2035,1993,1939,1873,1814,1744,1681
]
const {sin,cos,abs,max,min}=Math
function base(s){
  const k=max(0,min(profile.length-2,Math.floor(s/150)))
  const a=profile[k],b=profile[k+1],t=s/150-k
  const m=k===0?b-a:(b-profile[k-1])*.5
  const n=k===profile.length-2?b-a:(profile[k+2]-a)*.5
  if(t<0)return a-profile[0]+t*m
  if(t>1)return b-profile[0]+(t-1)*n
  return a-profile[0]+t*(m+t*(3*(b-a)-2*m-n+t*(m+n-2*(b-a))))
}
function width(s){
  return 99+19*sin(s*.009)+15*cos(.014*s)
}
function center(s){
  return 32*sin(s*.0057)+10*sin(s*.013)-23*sin(s*.003)
}
// Stable noise in ground coordinates, independent of mesh resolution.
const lattice=new Float32Array(4096)
for(let i=0,seed=2670;i<lattice.length;i++){
  seed=(1664525*seed+1013904223)>>>0
  lattice[i]=seed/2147483648-1
}
export function strata(x,y){
  const i=Math.floor(x),j=Math.floor(y)
  const a=(j&63)*64,b=((j+1)&63)*64,l=i&63,r=(i+1)&63
  x-=i;y-=j;x*=x*(3-2*x);y*=y*(3-2*y)
  const lo=lattice[a+l]*(1-x)+lattice[a+r]*x
  const hi=lattice[b+l]*(1-x)+lattice[b+r]*x
  return lo+(hi-lo)*y
}
// Flutes along the valley walls break up the silhouette without a row of
// repeating summits. Terrain falls away on the far side of each crest.
function ridge(u,s,bank){
  if(bank<=0)return 0
  const d=bank/(138+bank)
  const seam=s+u*.32+33*strata(s*.008,u*.011)
  const spine=.17*strata(seam*.004,u*.005)+.13*strata(seam*.011,u*.008)
  const fault=strata(seam*.018,u*.007)
  const flutes=.5-abs(fault+.21*strata(u*.021,seam*.044))
  const crag=strata(u*.036,seam*.049)+.38*strata(u*.075,seam*.087)
  const wall=.425+spine+.13*flutes+.055*sin(seam*.014)
  const fall=max(0,(bank-238)/352)
  return bank*d*(wall-.94*fall*fall)+d*d*(13*crag+5*strata(.025*s,.083*u))
}

// Each spur rises out of the valley on a different bearing. The map is
// in world metres so the ribs stay straight where the ski line bends.
// Toe X, toe distance, longitudinal sweep, crest height and half width.
const spurs=[
  [-139, 428,-.27, 59, 99],
  [ 111, 659, .34,116,152],
  [ 146, 769, .55, 60, 85],
  [-101,1135,-.46,119,165],
  [ 147,1270, .58, 80,111],
  [ 164,1382,-.21, 41, 58],
  [-138,1644, .27, 64,114],
  [-103,1950,-.55,130,136],
  [  73,2030, .29, 49, 72],
  [ 137,2390, .55, 89,132],
  [-106,2570,-.36, 62, 78]
]
function rise(t){
  t=max(0,min(1,t))
  return t*t*(3-2*t)
}
function headwall(x,s,u,margin){
  if(margin<=23||s>=2700||abs(u)>593)return 0
  let z=0
  for(let i=0;i<spurs.length;i++){
    const p=spurs[i]
    const step=Math.sign(p[0])*(x-p[0])
    if(step<=0||step>=428)continue
    let v=s-p[1]-step*p[2]
    const across=p[4]
    if(abs(v)>across*1.52+35)continue
    const band=x+v*.32
    const warp=26*strata(band*.011,s*.012)+9*strata(x*.024,s*.036)
    v+=warp
    const front=rise((step+warp*.48*rise(step/34))/(p[3]*1.02+27))
    const fall=1-rise((step-208)/220)
    const taper=1-abs(v)/across*(v>0?.88:1.15)
    const ramp=rise(.23+taper*.85)
    if(!ramp)continue
    const sheets=strata(band*.044,v*.011)+.49*strata(band*.089,v*.019)
    const slots=abs(strata(v*.036,band*.014)+.33*strata(v*.089,x*.035))
    const faults=.55*strata(x*.011,s*.017)+.31*sheets-.39*slots+.12*strata(band*.09,v*.108)
    const summit=front*fall*(p[3]*ramp)*(1.03+.55*faults)
    z=max(z,summit)+.15*min(z,summit)
  }
  return z*rise((margin-23)/94)*(1-rise((abs(u)-445)/148))*(1-rise((s-2590)/110))
}

// Wind-loaded shoulders run out into the skiable snow. A long approach
// and steeper leeside let riders choose a roll, a lip or an open traverse.
function windSlab(u,s){
  let drifts=0
  for(let i=0;i<shoulders.length;i++){
    const p=shoulders[i]
    const d=u-p[0]
    if(abs(d)>=p[2])continue
    const k=s-p[1]-d*p[3]
    if(k<=-p[4]||k>=p[5])continue
    const width=1-(d/p[2])**2
    const crest=1-(k/(k<0?p[4]:p[5]))**2
    drifts+=p[6]*width*width*crest*crest
  }
  return drifts
}
// Offset, station, spread, bearing, upwind run, lee run and depth.
const shoulders=[
  [-69,  315, 81,-.8, 114,73, 6.5],
  [ 56,  493, 69, .6,  83,39, 4.4],
  [ 79,  642, 97,-.4, 141,69, 8.1],
  [-32,  824, 55,-.6,  64,17, 2.9],
  [-82, 1078,111, .1, 140,60, 9.2],
  [ 29, 1203, 42,-.3,  47,16, 2.7],
  [ 95, 1362,119, .7, 158,87,10.4],
  [-52, 1514, 68,-.6,  89,42, 5.1],
  [ 64, 1724, 87, .6, 109,64, 7.3],
  [-59, 1918, 76,-.5, 116,70, 7.6],
  [ 25, 2108, 52, .7,  67,20, 3.5],
  [-95, 2243,107,-.5, 144,78,10.3],
  [ 80, 2418, 93, .1, 151,66, 8.8],
  [-25, 2510, 53,-.4,  66,21, 3.7]
]
function height(x,s){
  const u=x-center(s),a=abs(u),side=Math.sign(u),v=s*.011
  const drift=.21*sin(s*.092+.078*x)+.165*sin(s*.185-.106*x)+.077*sin(x*.29+.17*s)
  const cross=sin(.006*s)*.135
  const nose=cos(x*.043+v*.32)*sin(.046*s+1.8)*1.63
  const w=width(s),bank=max(0,a-w*.67)
  const wing=ridge(u,s,bank)
  const rib=bank>0?min(bank*.028,5)*strata(x*.047,s*.021):0
  const turn=min(1,max(0,(s-66)/118))
  const lip=3.4*sin(v*1.7+.31)+1.07*cos(.062*s-.027*x)
  return base(s)+2.51*Math.tanh(s*.065)+drift
    +Math.min(a,168)*(side*cross+.039)*turn+wing+rib+turn*(lip+nose)
    +windSlab(u,s)+headwall(x,s,u,a-w)
}
export function bowl(route,index){
  return {...route,index,base,height,width,center,gates:[],
    drop:Math.round(height(0,0)-height(center(route.length),route.length))}
}
