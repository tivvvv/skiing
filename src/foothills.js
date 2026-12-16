// Stable noise in ground coordinates, independent of mesh resolution.
const lattice=new Float32Array(4096)
for(let i=0,seed=2670;i<lattice.length;i++){
  seed=(1664525*seed+1013904223)>>>0
  lattice[i]=seed/2147483648-1
}
function strata(x,y){
  const i=Math.floor(x),j=Math.floor(y)
  const a=(j&63)*64,b=((j+1)&63)*64,l=i&63,r=(i+1)&63
  x-=i;y-=j;x*=x*(3-2*x);y*=y*(3-2*y)
  const lo=lattice[a+l]*(1-x)+lattice[a+r]*x
  const hi=lattice[b+l]*(1-x)+lattice[b+r]*x
  return lo+(hi-lo)*y
}

const {abs,max,min}=Math
function fade(x){
  x=min(1,max(x,0))
  return x*x*(3-2*x)
}

// Cross the exposed crest between two bowls. The treeline and ski run
// remain on the original bed. Only the slopes beyond the reset line fall
// away, alternating long views on the left and right of the ridge.
function saddle(x,s,side,margin){
  // Leave the original ledge under the lift and its lower station.
  const shelf=side<0?fade((s-254)/104):1
  if(!shelf)return 0
  const open=side<0
    ? 1-fade((s-560)/135)+fade((s-910)/130)*(1-fade((s-1630)/150))
    : 1-fade((s-245)/135)+fade((s-485)/135)*(1-fade((s-1220)/150))+fade((s-1500)/175)
  const bank=fade((margin-28)/127)
  const cut=fade((margin-28)/63)
  const fold=strata(x*.011,s*.012)+.5*strata(x*.036,s*.023)
  const rib=4.6*strata(x*.057,s*.071)+2.1*strata(x*.12,s*.14)
  return shelf*((cut*.27+bank*.73)*(-155+fold*31)*open
    +bank*(1-open)*(-36+fold*11+rib))
}

// Toe x, position along the run, bearing, half length, height, ice.
// Swept ridges in world metres stay independent of the slalom turns.
// The hanging glaciers descend from the upper cirques in separate tongues.
const ledges=[
  [-71,  297,-.38,143, 97,0],
  [ 66,  350, .62,174, 73,1],
  [-95,  592,-.25,148, 46,1],
  [ 66,  746, .52,120,115,0],
  [-37,  931, .28, 79, 79,0],
  [112, 1105,-.27,186, 74,0],
  [-89, 1362,-.47,163, 79,1],
  [ 52, 1460, .42,102, 88,0],
  [-46, 1774, .51,152,124,0],
  [118, 1912,-.62,155, 64,1],
  [ 44, 2120, .56, 88, 66,0],
  [-51, 2315,-.36,162,113,0],
  [ 92, 2492, .49,198, 94,1],
  [-55, 2630,-.17,115, 61,0]
]

function wall(x,s,side,margin,sample){
  let crest=0,ice=0
  for(let i=0;i<ledges.length;i++){
    const ledge=ledges[i]
    if(ledge[0]*side<=0)continue
    const d=side*(x-ledge[0])
    if(d< -56||d>354)continue
    const v=s-ledge[1]-ledge[2]*d
    if(abs(v)>ledge[3]*1.3+30)continue
    const warp=18*strata(x*.012,s*.017)+7*strata(x*.034,s*.038)
    const r=(v+warp)/ledge[3]
    const step=d+warp*.75
    const taper=fade((1.16-abs(r))*(r<0?1.32:1.74))*(1-fade((d-157)/197))
    if(taper===0)continue
    // The lips of the ice terraces break up in the flow direction.
    // Long joints, cross cracks and a back wall share one height field.
    const bands=strata(x*.047+v*.011,v*.025)+.48*strata(x*.123,v*.059)
    const split=abs(strata(v*.051,d*.027)+.23*strata(v*.133,d*.041))
    const vein=strata(d*.019,v*.034)
    const h=ledge[4]*taper
    const grooves=strata(d*.145+v*.045,v*.163)+.46*strata(x*.284,v*.263)
    const stone=strata(x*.026,v*.077)+.44*strata(x*.12,v*.097)
    if(ledge[5]){
      const flow=step-24*r*r+6*bands+5*stone+2*grooves
      const front=fade((flow+12)/16)
      const second=fade((flow-20-9*vein)/12)
      const back=fade((flow-44)/78)
      const breakage=.13*bands+.11*vein-.19*(1-fade(split*5))+.067*grooves
      const rise=h*(front*(.49+breakage)+.22*second+.32*back)
      if(rise>crest)ice=fade(rise/12)*(1-fade((flow-59)/48))
      crest=max(crest,rise)
    }else{
      const cap=fade((step+16+8*stone+4*grooves)/(77+26*r*r))
      const rise=h*cap*(.93+.20*vein+.16*bands-.19*split+.065*grooves+.106*stone)
      if(rise>crest)ice=0
      crest=max(crest,rise)
    }
  }
  const joint=strata(x*.052,s*.047)+.56*strata(x*.135,s*.155)
  const shoulder=fade((margin-28)/(52+14*joint))
  if(sample)sample.ice=ice*shoulder
  return shoulder*crest
}

export function flanks(index,x,s,u,margin,sample){
  if(sample)sample.ice=0
  if(margin<=28)return 0
  const side=u<0?-1:1
  if(index===0)return saddle(x,s,side,margin)
  return wall(x,s,side,margin,sample)
}
