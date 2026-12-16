const turn=2*Math.PI

// Favor an inverted or side-on silhouette with clear space under the
// skis. A small bonus for the second pass breaks ties between similar
// rotations while preserving an earlier fully extended grab.
function poseValue({flip=0,spin=0,grab=0,tweak=0,fold=0,air=0}){
  const inverted=(1-Math.cos(flip))*.5
  const profile=Math.sin(spin)**2
  const rotation=inverted*(Math.abs(flip)>turn?7.3:6.8)
    +profile*(flip?.54:2)*(Math.abs(spin)>turn?1.25:1)
  return rotation+1.8*grab+3.6*tweak+.23*fold+air/(1+air)
}

export function trickHighlights(replay){
  const {frames,start,end}=replay,shots=[]
  if(!frames.length)return shots
  const recovery=frames.at(frames.length-1).recoveries
  let shot,attempt,clipped,best
  for(let i=frames.find(start);i<frames.length;i++){
    const p=frames.at(i)
    if(p.recoveries!==recovery)continue
    // The left interpolation key can predate the visible window. It
    // identifies a clipped attempt but cannot supply a selectable frame.
    if(p.at<start){
      if(p.trickName)clipped=p.trickAt
      continue
    }
    // Physics times identify each takeoff and landing. Only recorded
    // display times belong on the scrubber.
    if(shot&&(!p.trickName||p.trickAt!==attempt)){
      if(p.trickLandedAt>=attempt){
        // If the landing fell between frames, reserve the first frame
        // of the next jump for its own label.
        shot.end=p.trickName?frames.time(i-1):p.at
        shot.score=p.lastTrick
        shot.failed=p.lastTrick===0
      }else shots.pop()
      shot=null
    }
    if(!p.trickName)continue
    if(!shot){
      attempt=p.trickAt
      shot={start:clipped===attempt?start:p.at,at:p.at,end,name:p.trickName,score:null,failed:false}
      shots.push(shot)
      best=-Infinity
    }else shot.name=p.trickName
    const value=poseValue(p)
    if(value>best){
      shot.at=p.at
      best=value
    }
  }
  return shots
}
