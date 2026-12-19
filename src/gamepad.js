import {BACKFLIP,FRONTFLIP,LEFT_SPIN,RIGHT_SPIN,GRAB} from './stunts.js'

// Bits follow the standard Gamepad button indices.
const A=1<<0,B=1<<1,X=1<<2,Y=1<<3,LB=1<<4,RB=1<<5,LT=1<<6,RT=1<<7
const VIEW=1<<8,MENU=1<<9,L3=1<<10,R3=1<<11,UP=1<<12,DOWN=1<<13,LEFT=1<<14,RIGHT=1<<15
const actions={
  menu:[[A,'start'],[X,'equipment'],[Y,'explore']],
  atlas:[[B|MENU|VIEW,'cancel'],[A,'confirm'],[UP,'prev'],[DOWN,'next'],[LEFT,'left'],[RIGHT,'right']],
  loading:[],
  gondola:[[A|B|VIEW|MENU,'arrive']],
  valley:[[A,'summit'],[B,'home'],[VIEW|MENU,'atlas'],[RB,'photo']],
  run:[[MENU,'pause'],[X,'recover'],[Y,'camera'],[B,'clean'],[RB,'photo'],[VIEW,'atlas']],
  pause:[[A|MENU,'resume'],[B,'home'],[X,'again'],[RB,'photo']],
  photo:[[B|MENU|RB,'exitPhoto'],[Y,'angle'],[X,'clean'],[A,'capture'],[LB,'play'],[R3,'rate'],[L3,'highlight'],[VIEW,'wildlife']],
  settings:[[A|B|MENU,'home']],
  finish:[[A,'again'],[B,'home'],[RB,'photo'],[Y,'saveFinish']]
}
function buttons(pad){
  let bits=0
  for(let i=0;i<17;i++){
    const b=pad.buttons?.[i]
    const threshold=(i===6||i===7) ? .18 : .5
    if(b?.pressed||b?.value>=threshold)bits|=1<<i
  }
  return bits
}
function steer(x){
  const t=(Math.min(1,Math.abs(x))-.16)/.84
  return t>0?Math.sign(x)*t*(.45+.55*t):0
}

export function createGamepad(){
  const slots=[]
  let driver=null
  function reset(){
    slots.length=0
    driver=null
  }
  function poll(pads,mode){
    // active reports availability, including the wait for a neutral sample.
    const input={active:false,turn:0,tuck:false,brake:false,back:false,jump:false,action:''}
    if(mode!=='run')driver=null
    let lost=!!driver
    const count=Math.max(slots.length,pads?.length||0)
    for(let i=0;i<count;i++){
      const pad=pads?.[i]
      if(pad?.mapping!=='standard'||pad.connected===false){
        slots[i]=null
        continue
      }
      input.active=true
      let state=slots[i]
      if(!state||state.id!==pad.id||state.index!==pad.index){
        state=slots[i]={id:pad.id,index:pad.index,ready:false,held:0,dir:0}
      }
      if(driver===state)lost=false
      const held=buttons(pad)
      const digital=(held&RIGHT?1:0)-(held&LEFT?1:0)
      const x=(held&(LEFT|RIGHT))?digital:pad.axes?.[0]||0
      const turn=steer(x)
      // A deliberate flick fires once, even if a photo scrub or a menu
      // transition keeps the stick away from its centre.
      const rx=pad.axes?.[2]||0,ry=pad.axes?.[3]||0
      const strength=Math.hypot(rx,ry)
      let trick=0
      if(strength<.32)state.flick=false
      else if(strength>.72&&!state.flick){
        state.flick=true
        trick=Math.abs(rx)>Math.abs(ry)?(rx>0?RIGHT_SPIN:LEFT_SPIN):(ry>0?BACKFLIP:FRONTFLIP)
      }
      if(!state.ready){
        state.ready=!held&&!turn
        continue
      }
      // Holding A across a mode change must never start a second action.
      const down=held&~state.held
      const dir=Math.abs(x)>=.55||state.dir*x>.30?Math.sign(x):0
      const step=dir===state.dir?0:dir
      state.held=held
      state.dir=dir
      if(input.action||driver&&driver!==state)continue
      for(const [mask,action] of actions[mode]){
        if(down&mask){input.action=action;break}
      }
      if(mode==='menu'&&step&&!input.action)input.action=step>0?'next':'prev'
      if(mode==='photo'){
        input.turn=turn
        const vertical=held&(UP|DOWN)?(held&UP?1:0)-(held&DOWN?1:0):-(pad.axes?.[1]||0)
        input.tilt=steer(vertical)
        const scrub=steer(pad.axes?.[2]||0)
        if(scrub)input.scrub=scrub
        input.tuck=!!(held&RT)
        input.brake=!!(held&LT)
      }else if(mode==='run'){
        input.turn=turn
        input.tuck=!!(held&RT)
        input.brake=!!(held&LT)
        input.back=!!(held&LB)
        input.jump=!!(down&A)
        if(down&R3)trick|=GRAB
        if(trick)input.tricks=trick
        if(trick||turn||input.tuck||input.brake||input.back||input.jump||input.action)driver=state
      }else if(['start','resume','again'].includes(input.action))driver=state
    }
    // Losing a spare controller must not interrupt a keyboard run.
    if(lost){driver=null;input.action='disconnected'}
    return input
  }
  return {poll,reset}
}
