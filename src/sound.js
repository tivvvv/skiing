const {sin,abs,random}=Math
const clamp=x=>Math.min(1,Math.max(0,x))
// Give the source noise a fixed spectrum and density. Web Audio resamples
// to the device rate, including 44.1 kHz phones and 96 kHz interfaces.
const sampleRate=48000

// Make the grains once. Independent clusters of little fractures on each
// side of the edge survive the filter even when the surface is very soft.
function texture(ctx,seconds,grains=false){
  const buf=ctx.createBuffer(2,Math.round(sampleRate*seconds),sampleRate)
  const decay=Math.exp(-1/(.005*sampleRate))
  for(let ch=0;ch<2;ch++){
    const a=buf.getChannelData(ch)
    let group=0
    for(let i=0;i<a.length;i++){
      const n=random()*2-1
      if(grains){
        group*=decay
        if(random()<120/sampleRate)group+=random()**2
        a[i]=n*Math.min(1,.24+group*1.2)
      }else a[i]=n
    }
  }
  return buf
}

// A soft low thud as the snow gives way, with a shorter, more local
// crackle on top. Both tails finish at zero. Separate the two pole tips
// by a few milliseconds but keep the weight of a landing in the centre.
function impulse(ctx,poles){
  const length=Math.round(sampleRate*(poles ? .15 : .48))
  const buf=ctx.createBuffer(2,length,sampleRate)
  const left=buf.getChannelData(0),right=buf.getChannelData(1)
  const delay=poles ? Math.round(sampleRate*.013) : 0
  const smooth=hz=>1-Math.exp(-2*Math.PI*hz/sampleRate)
  const bass=smooth(poles?540:230),high=smooth(poles?3100:1550)
  const fall=Math.exp(-1/(sampleRate*(poles ? .021 : .077)))
  const rise=Math.exp(-1/(sampleRate*(poles ? .0015 : .009)))
  let core=0,body=0,base=0,l=0,r=0,fl=0,fr=0,attack=1,tail=1
  for(let i=0;i<length-delay;i++){
    core+=bass*(random()*2-1-core)
    body+=bass*(core-body)
    base+=bass*.33*(body-base)
    l+=high*(random()*2-1-l)
    r+=high*(random()*2-1-r)
    fl+=high*(l-fl)
    fr+=high*(r-fr)
    const env=(1-attack)*tail*Math.min(1,(length-delay-1-i)/128)
    const low=(body-base)*(poles?1.16:6.3)
    left[i]=env*(low+fl*tail*.52)
    right[i+delay]=env*(low+fr*tail*.52)
    attack*=rise
    tail*=fall
  }
  return buf
}

// Sample pressure fluctuations by distance, so a slower pass through
// the same patch stretches the sound. Smooth between neighbouring cells.
function pressureAt(x){
  const i=Math.floor(x),t=x-i
  const a=Math.imul(i,0x9e3779b9),b=Math.imul(i+1,0x9e3779b9)
  const lo=Math.imul(a^(a>>>16),0x45d9f3b)
  const hi=Math.imul(b^(b>>>16),0x45d9f3b)
  return (lo+(hi-lo)*t*t*(3-2*t))/2147483648
}

// Six continuous voices, with surface pressure shared with the spray.
// Only allocate the context and its buffers after sound is enabled.
export function createSkiSound(contact){
  let ctx,master,pan,wind,air,edge,swish,crunch,flex,landing,plant,on=false
  let hits,gate=-Infinity,lastContact=-Infinity,grip=0
  function init(){
    const Audio=window.AudioContext||window.webkitAudioContext
    if(!Audio)return
    ctx=new Audio()
    master=ctx.createGain()
    master.gain.value=0
    master.connect(ctx.destination)
    pan=ctx.createStereoPanner?.()
    pan?.connect(master)
    const noise=texture(ctx,2.4),grains=texture(ctx,1.93,true)
    landing=impulse(ctx,false)
    plant=impulse(ctx,true)
    function layer(buffer,type,hz,q,rate,directional=false){
      const src=ctx.createBufferSource(),eq=ctx.createBiquadFilter(),gain=ctx.createGain()
      src.buffer=buffer
      src.loop=true
      src.playbackRate.value=rate
      // The lowest pressure is shared by both ears. The brighter air
      // above it remains wide and uncorrelated.
      if(type==='lowpass'){
        eq.channelCountMode='explicit'
        eq.channelCount=1
      }
      eq.type=type
      eq.frequency.value=hz
      eq.Q.value=q
      gain.gain.value=0
      src.connect(eq).connect(gain).connect(directional&&pan ? pan : master)
      src.start(0,random()*buffer.duration)
      return (amp,freq,delay=.055,pitch)=>{
        const now=ctx.currentTime
        gain.gain.setTargetAtTime(amp,now,delay)
        eq.frequency.setTargetAtTime(freq,now,.055)
        if(pitch)src.playbackRate.setTargetAtTime(pitch,now,.08)
      }
    }
    wind=layer(noise,'lowpass',310,-2,.61)
    air=layer(noise,'bandpass',850,.63,.93)
    edge=layer(noise,'bandpass',2700,1.04,1,true)
    swish=layer(noise,'bandpass',550,.85,.84,true)
    crunch=layer(grains,'bandpass',1420,1.39,.71,true)
    flex=layer(grains,'bandpass',260,1.04,.43)
  }
  // Play each impact on the audio clock so a slow render cannot cut it short.
  function strike(buffer,amp,pitch){
    const src=ctx.createBufferSource(),gain=ctx.createGain()
    src.buffer=buffer
    src.playbackRate.value=pitch
    // Keep the first crack intact, then lower and stretch the thud
    // as the snow compresses. Pole taps stay short and dry.
    if(buffer===landing)src.playbackRate.setTargetAtTime(pitch*.73,ctx.currentTime+.018,.083)
    gain.gain.value=amp
    src.connect(gain).connect(master)
    src.start(ctx.currentTime)
  }
  function sound(enabled){
    if(enabled&&!ctx)init()
    if(!ctx)return
    if(enabled&&ctx.state!=='running')ctx.resume().catch(()=>{})
    if(!enabled){hits=undefined;gate=lastContact=-Infinity}
    on=enabled
    master.gain.setTargetAtTime(on ? .62 : 0,ctx.currentTime,.038)
  }
  function update(p,hit,gust=1){
    if(!on)return
    const {shear,side,depth,load}=contact(p)
    const speed=p.idle?0:p.speed
    const v=clamp(speed/33)
    const weight=p.air>.01 ? 0 : Math.sqrt(load*v)
    const skid=clamp(1.7*abs(sin(p.slip))+.85*p.brake)
    const bite=abs(p.carve)*(1-skid)
    const sink=clamp((p.sink||0)*4)
    const hard=(1-.81*depth)*(1-.26*sink)
    const pressure=weight*(1+.15*clamp(p.load-1))
    const board=p.board
    const now=ctx.currentTime
    // A gate briefly buffets the wind on a successful crossing.
    if(p.hits>hits)gate=now
    hits=p.hits
    const wake=clamp(1-(now-gate)*4)**2*v
    // Keep the airflow rising after the edge load levels off. A tuck
    // shelters the ears until the rider opens out into the next turn.
    const fast=clamp((speed-26)/17)
    const flow=v*(.96+.081*fast)
    const tuck=clamp(p.tuck||0)*(1-.65*shear)
    const rolling=pressureAt(.087*p.s+.062*p.x)
    const ripple=pressureAt(.216*p.s-.141*p.x+47)
    const crust=pressureAt(.49*p.s+.27*p.x+113)
    const buffet=flow*(.137*rolling+.104*ripple)
    // Retain the energy of the two independent noise channels after
    // downmixing the rumble. Vary the read speeds to break up the loops.
    wind(Math.SQRT2*(.09+.43*flow)*(.38+.48*gust)*(1+buffet-.073*tuck),
      215+275*flow*(1+.91*buffet),.065,.596+.046*fast-.145*buffet)
    air(.007+flow*flow*.17*(.84+.16*gust-.19*tuck+1.35*buffet)+.31*wake,
      625+flow*(470+115*fast-158*tuck)+840*wake,wake ? .024 : .055,
      .895+.066*flow+.18*buffet+.063*wake)

    // Compare the instantaneous edge load with its short moving average.
    // Catch the bite on the way in and let loose snow wash off on release.
    const drive=weight*(.68*shear+.32*bite)
    const dt=now-lastContact
    if(!weight||dt>.32)grip=drive
    else grip+=(drive-grip)*(1-Math.exp(-dt/.135))
    lastContact=now
    const settle=clamp(p.impact||hit||0)
    const attack=clamp((drive-grip)*1.9)*(1-.66*settle)
    const release=clamp(grip-drive)
    const loose=depth*(.155*crust+.133*ripple)
    const chatter=.909+.128*crust+.079*ripple

    // A clean cut whistles higher. Sideways travel replaces that edge
    // with a coarse scrape. A single wide board has a lower body resonance.
    const cut=pressure*(.24+.62*shear+.16*bite-.21*skid+.23*attack)*hard
    const scrape=(.10+.22*shear+.78*skid+.23*attack)*hard
    const drag=pressure*(scrape+depth*(.33+.26*shear+.17*sink))
    const rush=weight*(.16+.66*shear+.68*depth+.14*skid*hard+.34*release+
      settle*(.13+.29*depth))
    pan?.pan.setTargetAtTime(-side*.43,now,.07)
    edge(cut*(board ? .26 : .33)*chatter,(board?1270:1680)+1860*v+490*bite-760*depth+340*attack,
      .023,.91+.105*v+.056*bite+.032*ripple)
    crunch(drag*(board ? .37 : .40)*chatter,(board?820:1190)+745*v-619*depth,.017,
      .42+.43*v+.21*skid-.13*depth+.04*ripple)
    swish(rush*(.43+.195*depth)*(1+loose),(board?540:610)+260*v-240*depth-52*sink,
      weight ? .042 : .066,.77+.105*v-.045*depth+.03*rolling)
    flex(pressure*(board ? .43 : .30)*(.33+.52*shear+.64*depth+.13*sink+.19*attack),
      (board?138:238)+105*v-57*depth,.033)

    if(hit>0)strike(landing,clamp(hit)*(1-.23*depth),(board ? .87 : 1)-.21*depth+.035*sin(p.s))
    // The same impact that cuts the snow starts the sound. A paired
    // plant already has both tips in its stereo transient.
    if(!board&&!p.idle&&p.load>0&&p.air<=.015&&p.poleContacts){
      let force=0
      for(const tip of p.poleContacts)if(tip.hit)force=Math.max(force,tip.strength)
      if(force>0)strike(plant,force*(.92-.35*depth),1.02-.29*depth+.04*sin(p.s*2.3))
    }
  }
  return {sound,update,dispose(){
    on=false
    if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{})
  }}
}
