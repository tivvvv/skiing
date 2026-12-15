import {MathUtils,Quaternion,Vector3} from 'three'

export const poleLength=1.149,basketOffset=1.082,gripPitch=.53
const down=new Vector3(0,-1,0)
const {clamp,smoothstep}=MathUtils

// The glove model is built around the pole's grip. Both the live pose
// and the helmet view must rotate them about the same point.
export function holdPole({pole,hand},wrist,direction){
  pole.position.copy(wrist)
  pole.quaternion.setFromUnitVectors(down,direction)
  hand.quaternion.copy(pole.quaternion)
  hand.rotateX(gripPitch)
}

export function poleRig(root,snowAt){
  const direction=new Vector3(),tip=new Vector3(),target=new Vector3(),grip=new Vector3()
  const inverse=new Quaternion()
  const left={},right={}
  let pose,grounded,active,contacts,normalY
  function begin(p,snap,dt){
    pose=p
    contacts=null
    grounded=!p.board&&!p.flight&&!p.air&&p.load!==0
    active=grounded&&!p.idle&&!p.done&&!snap&&dt>0
    if(snap||!grounded){
      left.anchor=right.anchor=null
      left.pressed=right.pressed=false
    }
    inverse.copy(root.quaternion).invert()
    normalY=target.copy(root.up).applyQuaternion(root.quaternion).y
  }

  // Solve the shaft angle against the actual patch of snow under each
  // tip, keeping the pole rigid and leaving room for the ski in a wedge.
  function aim(limb,shoulder,wrist,{clearance,spread,width,pressure,push}){
    const {s}=limb,state=s<0?left:right,p=pose
    const depth=p.sink||0,air=p.air||0
    const near=1-smoothstep(air,0,.32)
    const penetration=.027+.02*pressure+.014*(p.powder||0)
    const gap=clearance-penetration
    const guard=Math.max(0,(width-s*wrist.x)/Math.max(.32,wrist.y-.237))
    const splay=Math.sin(spread),limit=1/Math.sqrt(1.067+1.51*guard*guard)
    let drop=clamp((wrist.y-depth-gap)/poleLength,.086,limit)
    let distance
    for(let i=0;i<5;i++){
      const out=Math.max(splay*Math.sqrt(1-drop*drop),guard*drop)
      direction.set(s*out,-drop,Math.sqrt(1-drop*drop-out*out))
      tip.copy(wrist).addScaledVector(direction,poleLength)
      distance=tip.y-depth
      tip.applyQuaternion(root.quaternion).add(root.position)
      if(!near||!snowAt)break
      // The flight flag can switch one tick before the displayed skis
      // leave the snow. Lift both tips with the skis while fading out
      // the correction for the slope immediately under the baskets.
      const measured=tip.y-snowAt(tip.x,-tip.z,p)
      distance=grounded?measured:distance*(1-near)+(measured-air)*near
      if(Math.abs(distance-gap)<.0008)break
      // A change in drop moves the tip approximately along the snow
      // normal. Sample again because the tip also moves up the slope.
      const next=clamp(drop+(distance-gap)*normalY/poleLength,.086,limit)
      if(next===drop)break
      drop=next
    }

    // During the power stroke the planted point stays in world space.
    // Move the wrist first, then let the two-bone arm solver bend the
    // elbow. Ease out before the arm straightens or the tip falls behind.
    if(state.anchor&&push>.08&&snowAt){
      target.copy(state.anchor)
      target.y=snowAt(target.x,-target.z,p)+gap
      const slip=tip.distanceTo(target)
      const stick=(1-smoothstep(slip,.085,.3))*smoothstep(push,.08,.58)
      if(stick>0){
        target.lerpVectors(tip,target,stick)
        target.y=snowAt(target.x,-target.z,p)+gap
        target.sub(root.position).applyQuaternion(inverse)
        grip.subVectors(wrist,target).setLength(poleLength).add(target)
        if(grip.distanceTo(shoulder)<.591&&s*(target.x-grip.x)>0&&target.z>grip.z){
          wrist.copy(grip)
          direction.subVectors(target,wrist).normalize()
          tip.copy(target).applyQuaternion(root.quaternion).add(root.position)
          distance=gap
        }
      }else state.anchor=null
    }else state.anchor=null

    holdPole(limb,wrist,direction)
    if(pressure<.18)state.pressed=false
    if(!active||distance>0)return
    const hit=pressure>=.45&&!state.pressed
    if(hit){
      state.pressed=true
      if(push>=.45)state.anchor=tip.clone()
    }
    // Place the imprint on the snow where the shaft enters it. The
    // buried end can be several centimetres behind this point in powder.
    const strength=(.16-.08*(p.tuck||0)+.84*pressure)*clamp(-distance/.015,0,1)
    let slope=Math.max(.32,-direction.y)/normalY
    direction.applyQuaternion(root.quaternion)
    let y=depth
    // In a deep trough the surface can climb almost as quickly as the
    // shaft. Refine the intersection using the slope of the last segment.
    for(let i=0;i<4;i++){
      const step=clamp(-distance/slope,-.12,.18)
      tip.addScaledVector(direction,-step)
      if(!snowAt)break
      y=snowAt(tip.x,-tip.z,p)
      const error=tip.y-y
      if(Math.abs(error)<.001||!step)break
      slope=Math.max(.12,(error-distance)/step)
      distance=error
    }
    contacts??=[]
    contacts.push({side:s,x:tip.x,s:-tip.z,y,strength,hit})
  }
  return {begin,aim,get contacts(){return contacts}}
}
