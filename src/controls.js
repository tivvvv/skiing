// Arrow centres correspond to full deflection. The centre of the rail
// leaves room for a resting thumb, even with a noisy stream of touch points.
export function steerAxis(x,centre,radius){
  const dx=(x-centre)/Math.max(1,radius)
  const strength=Math.min(1,Math.max(0,(Math.abs(dx)-.09)/.91))
  return Math.sign(dx)*strength*strength*(3-2*strength)||0
}

// Each contact owns one action for its lifetime. The most recent steering
// thumb controls the rail until lifted. Keyboard release cannot cancel it.
export function controls(){
  const keys=new Set(),touches=new Map()
  let jump=false,turn=null
  function held(code){
    for(const touch of touches.values())if(touch.code===code)return true
    return false
  }
  function updateTurn(){
    turn=null
    for(const finger of touches.values())if(finger.code==='steer')turn=finger.axis
  }
  function down(code){
    keys.add(code)
    if(code==='Space')jump=true
  }
  function press(id,code,axis=0){
    touches.set(id,{code,axis})
    if(code==='Space')jump=true
    updateTurn()
  }
  function move(id,axis){
    const finger=touches.get(id)
    if(finger?.code!=='steer')return
    finger.axis=axis
    updateTurn()
  }
  function lift(id){
    if(touches.delete(id))updateTurn()
  }
  function clear(keepHeld=false){
    // Pausing and framing a photo hide the touch controls. Only keys
    // already held can survive, and Space also operates the shutter.
    if(keepHeld)keys.delete('Space')
    else keys.clear()
    touches.clear()
    turn=null;jump=false
  }
  function has(a,b){return keys.has(a)||keys.has(b)||held(a)}
  function sample(assist,pad,freeride=false){
    const left=keys.has('KeyA')||keys.has('ArrowLeft')
    const right=keys.has('KeyD')||keys.has('ArrowRight')
    const input={
      turn:left||right?+right-left:turn??pad.turn,
      tuck:has('KeyW','ArrowUp')||pad.tuck,
      brake:has('KeyS','ArrowDown')||pad.brake,
      back:has('ShiftLeft','ShiftRight')||pad.back,
      jump:jump||keys.has('Space')||held('Space')||pad.jump,
      assist
    }
    // Full deflection on a rail or stick is deliberate. Only keys need
    // a progressive edge, and braking always takes the full steering input.
    if(freeride&&assist&&!input.brake&&left!==right)input.progressiveTurn=true
    jump=false
    return input
  }
  return {down,up:code=>keys.delete(code),press,move,lift,held,clear,sample,get turn(){return turn}}
}

export function bindTouch(container,controls){
  const rail=container.querySelector('.steer')
  const left=rail.querySelector('[data-key="KeyA"]')
  const right=rail.querySelector('[data-key="KeyD"]')
  const buttons=container.querySelectorAll('.actions-touch button')
  let centre,radius
  function render(){
    const x=controls.turn
    rail.classList.toggle('held',x!==null)
    rail.style.setProperty('--steer',x||0)
    left.classList.toggle('down',x<0)
    right.classList.toggle('down',x>0)
    for(const btn of buttons)btn.classList.toggle('down',controls.held(btn.dataset.key))
  }
  function release(e){
    controls.lift(e.pointerId)
    render()
  }
  for(const el of [rail,...buttons]){
    el.onpointerdown=e=>{
      if(e.button!==0)return
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      if(el===rail){
        const rect=rail.getBoundingClientRect()
        centre=rect.left+rect.width*.5
        radius=(rect.width-left.offsetWidth)*.5
        controls.press(e.pointerId,'steer',steerAxis(e.clientX,centre,radius))
      }else controls.press(e.pointerId,el.dataset.key)
      render()
    }
    el.onpointercancel=el.onpointerup=el.onlostpointercapture=release
  }
  rail.onpointermove=e=>{
    if(controls.turn===null)return
    controls.move(e.pointerId,steerAxis(e.clientX,centre,radius))
    render()
  }
  return render
}
