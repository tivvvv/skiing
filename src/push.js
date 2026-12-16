// One compression and extension. Both the pose and snow contact use
// simulation time, so pausing and seeking cannot change the cadence.
export function boardPhase(time){
  return 2*Math.PI*time/1.08
}

export function boardPress(speed){
  const k=Math.min(1,Math.max(0,(2.8-speed)/2.4))
  return k*k*(3-2*k)
}
