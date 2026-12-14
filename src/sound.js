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

// Six continuous voices, with surface pressure shared with the spray.
// Only allocate the context and its buffers after sound is enabled.
export function createSkiSound(contact){
  let ctx,master,pan,wind,air,edge,swish,crunch,flex,landing,plant,on=false
  let hits,gate=-Infinity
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
  // Let the audio clock release the transient even on a slow video frame.
  function strike(buffer,amp,pitch){
    const src=ctx.createBufferSource(),gain=ctx.createGain()
    src.buffer=buffer
    src.playbackRate.value=pitch
    gain.gain.value=amp
    src.connect(gain).connect(master)
    src.start(ctx.currentTime)
  }
  function sound(enabled){
    if(enabled&&!ctx)init()
    if(!ctx)return
    if(enabled&&ctx.state!=='running')ctx.resume().catch(()=>{})
    if(!enabled){hits=undefined;gate=-Infinity}
    on=enabled
    master.gain.setTargetAtTime(on ? .62 : 0,ctx.currentTime,.038)
  }
  function update(p,hit,gust=1){
    if(!on)return
    const {shear,side,depth,load}=contact(p)
    const v=p.idle?0:clamp(p.speed/33)
    const weight=p.air>.01 ? 0 : Math.sqrt(load*v)
    const skid=clamp(1.7*abs(sin(p.slip))+.85*p.brake)
    const bite=abs(p.carve)*(1-skid)
    const sink=clamp((p.sink||0)*4)
    const hard=(1-.81*depth)*(1-.26*sink)
    const pressure=weight*(1+.15*clamp(p.load-1))
    const chatter=.89+.07*sin(p.s*3.7+p.x*2.2)+.07*sin(p.s*1.17)
    const board=p.board
    const now=ctx.currentTime
    // A gate briefly buffets the wind on a successful crossing.
    if(p.hits>hits)gate=now
    hits=p.hits
    const wake=clamp(1-(now-gate)*4)**2*v
    wind((.09+.43*v)*(.38+.48*gust),215+275*v)
    air(.007+v*v*.17+.31*wake,625+490*v+840*wake,wake ? .024 : .055)

    // A clean cut whistles higher. Sideways travel replaces that edge
    // with a coarse scrape. A single wide board has a lower body resonance.
    const cut=pressure*(.24+.62*shear+.16*bite-.21*skid)*hard
    const drag=pressure*(.10+.22*shear+.78*skid)*hard
    const rush=weight*(.16+.66*shear+.71*depth+.14*skid*hard)
    pan?.pan.setTargetAtTime(-side*.43,now,.07)
    edge(cut*(board ? .26 : .33)*chatter,(board?1270:1680)+1860*v+490*bite-760*depth,.023)
    crunch(drag*(board ? .37 : .40)*chatter,(board?820:1190)+745*v-390*depth,.017,
      .42+.43*v+.21*skid)
    swish(rush*(.43+.205*depth),(board?540:610)+260*v-240*depth-52*sink,weight ? .042 : .066)
    flex(pressure*(board ? .43 : .30)*(.33+.52*shear+.64*depth+.13*sink),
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
