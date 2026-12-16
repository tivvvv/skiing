import {BACKFLIP,FRONTFLIP,LEFT_SPIN,RIGHT_SPIN,GRAB} from './stunts.js'

const tricks={KeyX:BACKFLIP,KeyC:FRONTFLIP,KeyQ:LEFT_SPIN,KeyE:RIGHT_SPIN,KeyG:GRAB}

// Arrow centres correspond to full deflection. The centre of the rail
// leaves room for a resting thumb, even with a noisy stream of touch points.
export function steerAxis(x,centre,radius){
  const dx=(x-centre)/Math.max(1,radius)
  const strength=Math.min(1,Math.max(0,(Math.abs(dx)-.09)/.91))
  return Math.sign(dx)*strength*strength*(3-2*strength)||0
}

// Each contact owns one action at a time. The most recent steering
// thumb controls the rail until lifted. Keyboard release cannot cancel it.
export function controls(){
  const keys=new Set(),touches=new Map()
  let jump=false,tuckTap=false,turn=null,pending=0
  let pressTurn=null,cancelTurn=false
  function held(code){
    for(const touch of touches.values())if(touch.code===code)return true
    return false
  }
  function updateTurn(){
    turn=null
    for(const finger of touches.values())if(finger.code==='steer')turn=finger.axis
  }
  // Only an unsampled press can become a tap. A captured pointer that
  // gets cancelled or a pair of opposing keys must leave no steering.
  function releaseTurn(id,time){
    if(pressTurn?.id===id)pressTurn.duration=Math.max(0,(time-pressTurn.at)*.001)
  }
  function up(code,time=0){
    releaseTurn(code,time)
    keys.delete(code)
  }
  function down(code,time=0){
    const axis=code==='KeyA'||code==='ArrowLeft'?-1:code==='KeyD'||code==='ArrowRight'?1:0
    if(axis&&!keys.has(code)){
      const turning=has('KeyA','ArrowLeft')||has('KeyD','ArrowRight')
      pressTurn=turning?null:{id:code,axis,at:time}
    }
    if(!keys.has(code))pending|=tricks[code]
    if(code==='KeyW'||code==='ArrowUp')tuckTap=true
    keys.add(code)
    if(code==='Space')jump=true
  }
  function press(id,code,axis=0,time=0){
    if(code==='steer')pressTurn=axis&&turn===null?{id,axis,at:time}:null
    pending|=tricks[code]
    if(code==='KeyW')tuckTap=true
    touches.set(id,{code,axis})
    if(code==='Space')jump=true
    updateTurn()
  }
  // Accelerate and backflip form a vertical pair under the right thumb.
  // Swapping them releases the tuck for the airborne part of the move.
  // Do not revive a captured finger after pausing or steal a second tap.
  function slide(id,code){
    const from=touches.get(id)?.code
    if(from!=='KeyW'&&from!=='KeyX')return false
    if(code!=='KeyW'&&code!=='KeyX'||held(code))return false
    press(id,code)
    return true
  }
  function move(id,axis){
    const finger=touches.get(id)
    if(finger?.code!=='steer')return
    if(pressTurn?.id===id)pressTurn.axis=axis
    finger.axis=axis
    updateTurn()
  }
  function lift(id,time=0,cancel=false){
    if(!touches.has(id))return
    if(cancel&&touches.get(id).code==='steer'){
      pressTurn=null
      cancelTurn=true
    }else releaseTurn(id,time)
    if(touches.delete(id))updateTurn()
  }
  function clear(keepHeld=false){
    // Pausing and framing a photo hide the touch controls. Only keys
    // already held can survive, and Space also operates the shutter.
    if(keepHeld)keys.delete('Space')
    else keys.clear()
    touches.clear()
    turn=pressTurn=null;jump=tuckTap=cancelTurn=false;pending=0
  }
  function has(a,b){return keys.has(a)||keys.has(b)||held(a)}
  function sample(assist,pad){
    const left=keys.has('KeyA')||keys.has('ArrowLeft')
    const right=keys.has('KeyD')||keys.has('ArrowRight')
    const input={
      turn:left||right?+right-left:turn??pad.turn,
      tuck:has('KeyW','ArrowUp')||pad.tuck,
      brake:has('KeyS','ArrowDown')||pad.brake,
      back:keys.has('KeyB')||pad.back,
      sprint:keys.has('ShiftLeft')||keys.has('ShiftRight'),
      jump:jump||keys.has('Space')||held('Space')||pad.jump,
      assist
    }
    // Full deflection on a rail or stick is deliberate. Only keys need
    // a progressive edge, and braking always takes the full steering input.
    if(assist&&!input.brake&&left!==right)input.progressiveTurn=true
    if(pressTurn?.duration!==undefined&&pressTurn.axis&&!left&&!right&&turn===null&&!pad.turn){
      input.turnTap={axis:pressTurn.axis,duration:pressTurn.duration,
        progressive:typeof pressTurn.id==='string'&&assist&&!input.brake}
    }
    if((left&&right||cancelTurn)&&!input.turn)input.cancelTurn=true
    pressTurn=null;cancelTurn=false
    const mask=pending|pad.tricks
    if(mask)input.tricks=mask
    // A very short release and tap can fall between two displayed
    // frames. Preserve the press without forcing a full frame of tuck.
    if(tuckTap&&!input.tuck)input.pressTuck=true
    pending=0
    jump=tuckTap=false
    return input
  }
  return {down,up,press,move,slide,lift,held,clear,sample,get turn(){return turn}}
}

export function bindTouch(container,controls){
  // A held button can disappear under the finish panel before lift-off.
  // Suppress the compatibility click at that point, only for contacts
  // that started on the riding controls.
  container.addEventListener('touchend',e=>{
    if(e.cancelable)e.preventDefault()
  },{passive:false})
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
  const pair=[...buttons].filter(b=>b.dataset.key==='KeyX'||b.dataset.key==='KeyW')
  function followThumb(e){
    if(e.pointerType!=='touch')return
    for(const b of pair){
      const r=b.getBoundingClientRect()
      // Cross the gap and enter the next button. Merely grazing a
      // border or moving across the adjacent brake must do nothing.
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top+5||e.clientY>r.bottom-5)continue
      if(controls.slide(e.pointerId,b.dataset.key))render()
      break
    }
  }
  for(const b of pair)b.onpointermove=followThumb
  function release(e){
    if(e.type==='pointerup'&&pair.includes(e.currentTarget))followThumb(e)
    controls.lift(e.pointerId,e.timeStamp,e.type!=='pointerup')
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
        controls.press(e.pointerId,'steer',steerAxis(e.clientX,centre,radius),e.timeStamp)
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
