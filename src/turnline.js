import {clamp,gateHeight} from './world.js'

// On a blind entry, waiting until the gate is visible can leave the skis
// in the air before a new edge has time to bite. Project the tangent of
// the first roll through the gate and 25 metres down its runout.
function blindEntry(world,{s,x,r}){
  const lead=84,roll=50
  if(s<=lead)return null
  const {center,width,height}=world
  const slope=(center(s-roll+5)-center(s-roll-5))*.1
  const projected=center(s-roll)+roll*slope
  const drift=projected+25*slope-center(s+25)
  const side=-Math.sign(drift)
  if(Math.abs(drift)<=width(s+25)||side*(x-projected)<=r)return null

  // Require a crest high enough to hide the top of the flags.
  const start=center(s-lead),eye=height(start,s-lead)+2.4,top=height(x,s)+gateHeight
  for(let d=5;d<lead;d+=5){
    const u=d/lead
    if(height(x+(start-x)*u,s-d)<top+(eye-top)*u)continue
    // Round the inside of the bend before takeoff. Interpolate a
    // quadratic through the turn-in, the roll and the gate opening.
    const target=clamp(center(s),x-.54*r,x+.54*r)
    const entry=start+side*.24*width(s-lead)
    const peak=center(s-roll)+side*.46*width(s-roll)
    const chord=(peak-target)/roll
    const curve=((entry-target)/lead-chord)/(lead-roll)
    return {x:target,side,slope:curve*roll-chord,curve,lead,crest:s-roll}
  }
  return null
}

// Warn at the preceding gate when the approach and the runout are
// opposite traverses. A rider holding that entry heading for another
// 45 m beyond the lip would miss the bend by an entire piste width.
function jumpEntry(world,{x,s}){
  const {takeoff,center,width,length}=world
  if(!takeoff)return null
  const {first,spacing}=takeoff
  const lip=first+spacing*Math.ceil((s-first)/spacing)
  if(lip-s<45||lip-s>90||lip>=length-80)return null
  const incoming=(center(s)-center(s-35))/35
  const outgoing=(center(lip+45)-center(lip))/45
  const miss=(incoming-outgoing)*45
  if(incoming*outgoing>=0||Math.abs(miss)<2*width(lip+45))return null
  // A compact arrow gives the upcoming bend, not a compulsory line
  // through the jump. Players can still take a wider racing line.
  return {x,side:-Math.sign(miss),slope:(x-center(s-40))/40,lead:14,entryOnly:true}
}

// Project the line from the middle of the approach through the gate.
// A bend only needs an advance marker if a crest takes away the edges
// and this line would run out of snow before the skier could turn.
const speed=36,approach=45
function survey(world,gate){
  const {x,s,r}=gate
  if(s<approach||s+12+50+15>world.length)return null
  const early=blindEntry(world,gate)||jumpEntry(world,gate)
  if(early)return early
  const slope=(x-world.center(s-approach))/approach
  const height=d=>world.height(x+slope*d,s+d)
  const crossing=d=>x+slope*d-world.center(s+d)
  const stride=1.1/Math.hypot(1,slope)
  let longest=0,landing=0
  // Sample a ski-length tangent at each possible crest. The vertical
  // drop per squared metre includes both the pitch and the traverse.
  for(let lip=-22;lip<=12;lip++){
    const y=height(lip)
    const pitch=(height(lip+stride)-height(lip-stride))/(2*stride)
    const drop=4.905*(1+slope*slope+pitch*pitch)/(speed*speed)
    for(let d=1;d<=50;d++){
      if(y+pitch*d-drop*d*d<=height(lip+d))break
      if(d>longest&&lip+d>=0){
        longest=d
        landing=lip+d
      }
    }
  }
  // Allow about half a second of flight and 15 m to re-engage an edge.
  if(longest<18)return null
  const exit=landing+15,offset=crossing(exit)
  if(Math.abs(offset)<=world.width(s+exit))return null
  const side=-Math.sign(offset)
  // A landing further down the slope asks for an earlier turn. Keep a
  // margin on both sides of the recommended crossing for small errors.
  const inset=r*(.25+.4*clamp(landing/approach))
  return {x:x+side*inset,side,slope:slope+side*inset/approach,landing:s+landing}
}

// Course geometry is immutable. The signs, snow paint and map all use
// the same survey, even when switching to another course and back.
const plans=new WeakMap()
export function turnLine(world,gate){
  if(!plans.has(world))plans.set(world,new WeakMap())
  const gates=plans.get(world)
  if(!gates.has(gate))gates.set(gate,survey(world,gate))
  return gates.get(gate)
}
