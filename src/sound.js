const {sin,cos,abs,random}=Math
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

// Separate, short rasps as the branches slip past one another. The
// heavier pockets of powder follow them down a few tenths later.
function needles(ctx,noise,grains){
  const length=Math.floor(sampleRate*.56)
  const buffer=ctx.createBuffer(1,length,sampleRate),out=buffer.getChannelData(0)
  const white=noise.getChannelData(0),bits=grains.getChannelData(1)
  let fast=0,body=0,dust=0
  for(let i=0;i<length;i++){
    const t=i/sampleRate
    fast+=.48*(white[i]-fast)
    body+=.079*(fast-body)
    dust+=.113*(body-dust)
    const brush=(1-Math.exp(-t*290))*Math.exp(-t*11)
    const clumps=Math.max(0,t-.09)*Math.exp(-Math.abs(t-.21)*12)
    const flutter=.67+.23*sin(t*123)+.19*sin(t*207)
    const scrape=(fast-body+bits[i]*.53)*brush*flutter
    out[i]=(.83*scrape+clumps*(4.2*body+1.9*dust))*clamp((length-i-1)/420)
  }
  return buffer
}

// Excite a few damped modes with a short, rough contact patch. Bark
// breaks off quickly, planks flex together and a hollow post rings longer.
// Each row gives a frequency in Hz, decay in seconds and relative weight.
const modes={
  tree:[[119,.038,.85],[288,.023,.5],[707,.011,.35],[1523,.006,.22]],
  lift:[[167,.045,.72],[368,.058,.32],[524,.088,.31],[937,.068,.22],[1538,.049,.23],[2741,.029,.12]],
  lodge:[[86,.067,.78],[151,.044,.65],[238,.048,.36],[417,.022,.29],[796,.016,.24]]
}
function knock(ctx,noise,kind){
  const post=kind==='lift',wall=kind==='lodge'
  const n=Math.round(sampleRate*(post?.48:wall?.37:.24))
  const buf=ctx.createBuffer(1,n,sampleRate),out=buf.getChannelData(0)
  const white=noise.getChannelData(1)
  const decay=seconds=>Math.exp(-1/(sampleRate*seconds))
  const core=decay(wall?.062:.039),scuff=decay(post?.032:wall?.018:.026)
  let low=0,mid=0,high=0,body=1,scrape=1
  for(let i=0;i<n;i++){
    high+=(post?.42:wall?.22:.35)*(white[i]-high)
    mid+=.072*(high-mid)
    low+=.019*(mid-low)
    out[i]=body*(5.6*low+2.1*(mid-low))+scrape*(high-mid)*1.65
    body*=core
    scrape*=scuff
  }
  // The brief noise burst gives a struck surface an irregular attack.
  // At the end of the burst the resonances decay freely.
  const decayForce=decay(.004)
  for(const [hz,seconds,amp] of modes[kind]){
    const w=2*Math.PI*hz/sampleRate,r=decay(seconds)
    const a=2*r*cos(w),b=r*r,k=amp*sin(w)
    let prev=0,v=k,force=.11
    for(let i=1;i<n;i++){
      out[i]+=v
      const next=a*v-b*prev+k*force*white[i]
      force*=decayForce
      prev=v
      v=next
    }
  }
  // A timber facade returns a little of the sound under the eaves.
  if(wall){
    const delay=Math.round(sampleRate*.011)
    for(let i=n-1;i>=delay;i--)out[i]+=.29*out[i-delay]
  }
  return finishStrike(buf,.64,.0022)
}

// The net takes the rider's weight, then the top binding snaps taut.
// A falling pitch follows the loss of tension. Shorter rustles return
// from the adjacent spans as the line rocks back into place.
function netStrike(ctx,noise,grains){
  const clip=ctx.createBuffer(1,Math.round(.46*sampleRate),sampleRate)
  const out=clip.getChannelData(0),white=noise.getChannelData(1),bits=grains.getChannelData(0)
  let high=0,mid=0,bass=0,phase=0
  for(let i=0;i<out.length;i++){
    const t=i/sampleRate
    high+=.45*(white[28000+i]+bits[i]*.75-high)
    mid+=.11*(high-mid)
    bass+=.021*(mid-bass)
    const pull=Math.exp(-t*17),attack=1-Math.exp(-t*210)
    const snap=1/(1+((t-.043)*85)**2)
    const wave=.56/(1+((t-.112)*48)**2)+.24/(1+((t-.215)*30)**2)
    phase+=2*Math.PI*(61+83*pull)/sampleRate
    const rope=sin(phase)+.31*sin(phase*2.13)
    out[i]=attack*(pull*(.5*rope+4.5*bass)+(snap+wave)*(.9*high+1.8*mid))
  }
  return finishStrike(clip,.6,.0022)
}

// Limit both the peak and the energy of each noise realisation. Leave
// headroom for other contacts and edge noise arriving on the same side.
function finishStrike(buf,limit,energy){
  const out=buf.getChannelData(0),n=out.length
  let power=0,peak=0
  for(let i=0;i<n;i++){
    out[i]*=clamp(i/64)*clamp((n-1-i)/480)
    const y=out[i]
    power+=y*y
    peak=Math.max(peak,abs(y))
  }
  const gain=peak?Math.min(limit/peak,Math.sqrt(sampleRate*energy/power)):0
  for(let i=0;i<n;i++)out[i]*=gain
  return buf
}

// A short trail marker flexes faster than a tall banner or a heavy sign.
const flagPitch={gate:1,marker:1.29,sign:.72,flag:.87}

// The shaft's pitch falls as the first bend relaxes. The fabric follows
// with a series of irregular, progressively broader folds.
function flagClips(ctx,noise,grains){
  const clip=seconds=>ctx.createBuffer(1,Math.round(seconds*sampleRate),sampleRate)
  const shaft=clip(.18),cloth=clip(.32)
  const rod=shaft.getChannelData(0),sheet=cloth.getChannelData(0)
  // Use separate stretches of the existing textures without changing
  // the random sequence used by the continuous wind and edge layers.
  const white=noise.getChannelData(0),bits=grains.getChannelData(1)
  const shaftNoise=white.subarray(31000),clothNoise=white.subarray(52000),seams=bits.subarray(28000)
  const soften=x=>x/(1+abs(x))
  let high=0,mid=0,low=0,phase=0
  for(let i=0;i<rod.length;i++){
    const t=i/sampleRate,tension=Math.exp(-t*66)
    high+=.52*(shaftNoise[i]-high)
    mid+=.17*(high-mid)
    low+=.05*(mid-low)
    phase+=2*Math.PI*(162+204*tension)/sampleRate
    const tap=(high-mid+.23*sin(phase*3.72)*tension)*tension
    const bend=(.33*sin(phase)+.64*mid+low)*Math.exp(-t*39)
    rod[i]=soften(2.3*(tap+bend))
  }
  const fold=u=>1/(1+u*u)**2
  high=mid=low=0
  for(let i=0;i<sheet.length;i++){
    const t=i/sampleRate
    high+=.42*(clothNoise[i]+seams[i]-high)
    mid+=.103*(high-mid)
    low+=.034*(mid-low)
    const snap=fold((t-.027)*85)+.68*fold((t-.071)*64)
    const roll=fold((t-.126)*43)+.64*fold((t-.197)*39)+.27*fold((t-.247)*32)
    const flap=1.83*low+.4*mid
    sheet[i]=soften(2.5*(snap*(flap+.73*high)+roll*(.71*flap+.38*high)))
  }
  return {shaft:finishStrike(shaft,.48,.00132),cloth:finishStrike(cloth,.38,.00168)}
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

// Two narrow sources share one moving point. Only start them on the
// first close pass, using the same buffers as the listener's own skis.
function passingSkier(ctx,layer,noise,grains,panner){
  const rangeSquared=24**2
  let pan,rail,wake,audible=false
  return (p,q)=>{
    if(!q&&!audible)return
    const dx=q?q.x-p.x:0,ds=q?q.s-p.s:0,dy=q?(q.y||0)-(p.y||0):0
    const d2=dx*dx+ds*ds+dy*dy
    if(!q||q.idle||p.idle||d2>=rangeSquared){
      if(audible){
        rail(0,1400,.027)
        wake(0,610,.033)
        audible=false
      }
      return
    }
    if(!rail){
      pan=panner()
      rail=layer(grains,'bandpass',1650,1.14,.91,pan,true)
      wake=layer(noise,'bandpass',610,.74,.73,pan,true)
    }
    audible=true
    // Project onto the listener's right. Soften the centre within arm's
    // reach so crossing paths cannot flip the stereo image in one tick.
    const yaw=p.yaw||0,heading=q.yaw||0
    const right=dx*cos(yaw)-ds*sin(yaw),range=Math.sqrt(d2+1.44)
    pan?.pan.setTargetAtTime(.93*right/range,ctx.currentTime,.032)
    const proximity=(1-d2/rangeSquared)**2/Math.sqrt(1+.155*d2)
    // Resolve the approach speed analytically. A restart, seek or pause
    // cannot produce a false Doppler shift from a jump in position.
    const vx=q.speed*sin(heading)-p.speed*sin(yaw)
    const vs=q.speed*cos(heading)-p.speed*cos(yaw)
    const pitch=1-(vx*dx+vs*ds)/(340*range)
    const pass=clamp(Math.hypot(vx,vs)/18),speed=clamp(q.speed/30)
    const powder=clamp((q.snowDepth||0)/.64)
    const scrape=clamp(.81*abs(q.carve||0)+1.43*abs(sin(q.slip||0))+.7*(q.brake||0))
    const load=q.air>.01||q.flight ? 0 : Math.sqrt(speed*clamp((q.load??1)*.9))
    const pressure=load*proximity*(.94+.12*pressureAt(.53*q.s-.27*q.x))
    const bite=.34+.57*scrape+.24*clamp(q.impact||0)
    rail(.39*pressure*bite*(1-.64*powder),
      (1170+995*speed+560*scrape-655*powder)*pitch,.023,(.61+.36*speed+.12*scrape)*pitch)
    // Air still passes the listener after both edges have left the snow.
    const spray=pressure*(.063+.14*scrape+.21*powder)
    const slipstream=proximity*pass*(.075+.154*speed)
    wake(spray+slipstream,(460+218*speed+292*pass-126*powder)*pitch,.032,(.68+.2*pass)*pitch)
  }
}

// One loop, heard at different offsets and tunings on the two banks.
// Wrap each voice across the seam, including its rising and falling pitch.
function grandstand(ctx,noise){
  const rate=16000,n=Math.round(rate*3.4)
  const clip=ctx.createBuffer(1,n,rate),a=clip.getChannelData(0),hiss=noise.getChannelData(0)
  // Keep synthesis cheap on the first approach. This one short table
  // supplies both the vocal harmonics and the bell partials.
  const wave=new Float32Array(2048),step=wave.length/rate
  for(let i=0;i<wave.length;i++)wave[i]=sin(2*Math.PI*i/wave.length)
  let high=0,low=0
  for(let i=0;i<n;i++){
    high+=.56*(hiss[i]-high)
    low+=.13*(high-low)
    a[i]=.15*(high-low)*clamp(Math.min(i,n-1-i)/64)
  }
  for(let j=0;j<26;j++){
    const count=Math.round(rate*(.64+.32*hiss[j+26])),hz=385+152*hiss[j]
    const lift=.34+.17*hiss[j+78],drop=.11+.26*hiss[j+104]
    let index=Math.floor(n*(j+.45+.42*hiss[j+52])/26),phase=0
    for(let i=0;i<count;i++){
      const t=i/count,v=4*t*(1-t)
      phase+=step*hz*(.84+lift*v-drop*t+.059*hiss[i+j])
      const s=wave[phase&2047]
      a[index]+=.058*v*v*(s*(1.48-.64*s*s)+.48*wave[(phase*2)&2047]+.36*hiss[i+index])
      if(++index===n)index=0
    }
  }
  // Unequal clapper strokes. Each inharmonic mode of the shell has
  // its own decay, with the short bright partials dying out first.
  for(const [at,force] of [[1.58,1],[1.77,.68]]){
    const start=Math.round(at*rate)
    for(const [hz,level,seconds] of [[693,.21,.17],[1084,.27,.11],[1772,.19,.076],[3034,.14,.042]]){
      const fall=Math.exp(-1/(rate*seconds))
      let amp=level*force
      for(let i=0;i<rate*.9;i++){
        a[start+i]+=amp*clamp(i/28)*wave[(step*hz*i)&2047]
        amp*=fall
      }
    }
  }
  let peak=0
  for(let i=0;i<n;i++)peak=Math.max(peak,abs(a[i]))
  if(peak>.9)for(let i=0;i<n;i++)a[i]*=.9/peak
  return clip
}

// Crowd energy responds to both racers. Distance and bearing always use
// the listener, even if the other racer has reached the line first.
function spectators(ctx,layer,noise,panner){
  let banks,audible=false
  return (p,q,world)=>{
    const left=p&&!p.idle&&!p.done ? world.length-p.s : Infinity
    if(left>=100||left<=0){
      if(audible)for(const bank of banks)bank.play(0,1400,.014)
      audible=false
      return
    }
    if(!banks){
      const clip=grandstand(ctx,noise)
      banks=[-1,1].map(side=>{
        const pan=panner(),pitch=1+.054*side
        const play=layer(clip,'lowpass',1800,-3,pitch,pan,true,side<0?0:2.2)
        return {pan,play,side,pitch}
      })
    }
    audible=true
    // The rival can keep skiing well beyond the banner on the run-out.
    const gap=q&&!q.idle&&!q.done ? world.length-q.s : Infinity
    const rival=gap<80 ? clamp((80-gap)/60)*clamp((gap+30)/30)*clamp(q.speed/9) : 0
    const drive=clamp(p.speed/9)*clamp((100-left)/66)
    const level=clamp((100-left)/32)*(.72*drive+.28*rival)
    const ds=left+11,center=world.center(world.length)-p.x,yaw=p.yaw||0
    for(const bank of banks){
      const dx=center+17.5*bank.side,distance=Math.hypot(dx,ds,3)
      const near=21/Math.hypot(17,distance)
      const approach=p.speed*(dx*sin(yaw)+ds*cos(yaw))/distance
      bank.pan?.pan.setTargetAtTime(.91*(dx*cos(yaw)-ds*sin(yaw))/distance,ctx.currentTime,.05)
      bank.play(.52*level*near,1450+2500*near,.092,bank.pitch*(1+approach/340))
    }
  }
}

// Six continuous voices for the rider, with pressure shared with the spray.
export function createSkiSound(contact){
  let ctx,master,pan,wind,air,edge,swish,crunch,flex,landing,plant,passer,bough,on=false
  let noise,grains
  let knocks,flags,collisionAt,gallery,flying=false
  let hits,gate=-Infinity,lastContact=-Infinity,grip=0,dust=0
  // Opening the output device can block. When sound is enabled, do this
  // during loading, leaving the sources disconnected until a user gesture.
  function prepare(enabled){
    if(!enabled||ctx)return
    open(true)
  }
  function open(preparing){
    const Audio=window.AudioContext||window.webkitAudioContext
    if(!Audio)return
    // Some browsers only allow construction from the start button.
    try{ctx=new Audio()}catch{return}
    if(preparing&&ctx.state==='running')ctx.suspend?.().catch(()=>{})
    noise=texture(ctx,2.4)
    grains=texture(ctx,1.93,true)
    landing=impulse(ctx,false)
    plant=impulse(ctx,true)
    bough=needles(ctx,noise,grains)
    flags=flagClips(ctx,noise,grains)
    knocks={tree:knock(ctx,noise,'tree'),lift:knock(ctx,noise,'lift'),lodge:knock(ctx,noise,'lodge'),
      net:netStrike(ctx,noise,grains)}
  }
  function init(){
    master=ctx.createGain()
    master.gain.value=0
    master.connect(ctx.destination)
    function panner(){
      const node=ctx.createStereoPanner?.()
      node?.connect(master)
      return node
    }
    pan=panner()
    function layer(buffer,type,hz,q,rate,bus,mono=false,offset=random()*buffer.duration){
      const src=ctx.createBufferSource(),eq=ctx.createBiquadFilter(),gain=ctx.createGain()
      src.buffer=buffer
      src.loop=true
      src.playbackRate.value=rate
      // Shared low pressure and distant point sources are mono. The
      // brighter air around the listener stays wide and uncorrelated.
      if(mono||type==='lowpass'){
        eq.channelCountMode='explicit'
        eq.channelCount=1
      }
      eq.type=type
      eq.frequency.value=hz
      eq.Q.value=q
      gain.gain.value=0
      src.connect(eq).connect(gain).connect(bus??master)
      src.start(0,offset)
      return (amp,freq,delay=.055,pitch)=>{
        const now=ctx.currentTime
        gain.gain.setTargetAtTime(amp,now,delay)
        eq.frequency.setTargetAtTime(freq,now,.055)
        if(pitch)src.playbackRate.setTargetAtTime(pitch,now,.08)
      }
    }
    wind=layer(noise,'lowpass',310,-2,.61)
    air=layer(noise,'bandpass',850,.63,.93)
    edge=layer(noise,'bandpass',2700,1.04,1,pan)
    swish=layer(noise,'bandpass',550,.85,.84,pan)
    crunch=layer(grains,'bandpass',1420,1.39,.71,pan)
    flex=layer(grains,'bandpass',260,1.04,.43)
    passer=passingSkier(ctx,layer,noise,grains,panner)
    gallery=spectators(ctx,layer,noise,panner)
  }
  function crowd(p,opponent,world){
    if(on)gallery(p,opponent,world)
  }
  // Play each impact on the audio clock so a slow render cannot cut it short.
  function strike(buffer,amp,pitch,bearing){
    const src=ctx.createBufferSource(),gain=ctx.createGain()
    src.buffer=buffer
    src.playbackRate.value=pitch
    // Keep the first crack intact, then lower and stretch the thud
    // as the snow compresses. Pole taps stay short and dry.
    if(buffer===landing)src.playbackRate.setTargetAtTime(pitch*.73,ctx.currentTime+.018,.083)
    gain.gain.value=amp
    const position=bearing===undefined?null:ctx.createStereoPanner?.()
    if(position){
      position.pan.value=bearing
      position.connect(master)
    }
    src.connect(gain).connect(position||master)
    src.start(ctx.currentTime)
  }
  function rustle(event,p){
    if(!on)return
    const dx=event.x-p.x,dz=event.z+p.s
    const range=Math.hypot(dx,dz,event.y-p.y-1)
    if(range>=16)return
    const side=(dx*cos(p.yaw)+dz*sin(p.yaw))/Math.hypot(dx,dz,.55)
    const gain=(.32+.46*event.strength)*clamp((16-range)/14)**2
    // The rider may already be facing away from the trunk. Leave room
    // for its knock while keeping the needles on the approaching side.
    const c=p.collision
    const same=event.hit&&event.tree&&c?.kind==='tree'&&p.time-c.at<.12&&
      event.tree.x===c.x&&event.tree.s===c.s
    const level=same?gain*(1-.31*c.strength):gain
    strike(bough,level,(event.hit?.78:1.07)+.085*sin(event.seed),same?.46*c.side+.36*side:.86*side)
  }
  // This is an actual brush, independent of the wind on a clean pass.
  function flag(event,p){
    if(!on||p.idle||event.strength<=0)return
    const dx=event.x-p.x,ds=event.s-p.s,range=Math.hypot(dx,ds)
    if(range>=16)return
    const yaw=p.yaw||0,right=(dx*cos(yaw)-ds*sin(yaw))/Math.hypot(range,.42)
    // For our own contact the swept crossing gives a better direction
    // than the frame after it. The other racer can face either way.
    const pan=event.rival?.89*right:.51*event.side+.34*right
    const distance=Math.max(0,range-(event.rival?0:3))
    const near=clamp((16-range)/10)/(1+.066*distance*distance)
    const speed=clamp(event.speed/33),force=clamp(event.strength)
    // A hard landing or collision can share the same sample as the tap.
    const room=1-.73*clamp(p.impact||0)
    const level=near*Math.sqrt(force)*(.36+.48*speed)*(event.rival?.61:1)*room
    const pitch=flagPitch[event.kind]*(.96+.16*speed-.1*force+.047*sin(event.seed))
    const cloth=clamp(event.cloth)
    strike(flags.shaft,level*(1-.24*cloth),pitch,pan)
    if(cloth>0)strike(flags.cloth,level*cloth,.77+.36*speed+.097*cos(event.seed),pan*.73)
  }
  function sound(enabled){
    if(enabled){
      // Queue resume even if a pending suspend has not changed state yet.
      const prepared=ctx&&!master
      if(!ctx)open(false)
      if(!ctx||ctx.state==='closed')return
      if(prepared||ctx.state!=='running')ctx.resume().catch(()=>{})
      if(!master)init()
    }
    if(!master)return
    if(!enabled){
      hits=undefined;gate=lastContact=-Infinity
      passer()
      gallery()
      swish(0,610,.026)
      if(dust){
        edge(0,2700,.016)
        crunch(0,1420,.016)
        dust=0
      }
    }
    on=enabled
    master.gain.setTargetAtTime(on ? .62 : 0,ctx.currentTime,.038)
  }
  function update(p,hit,gust=1,opponent=null,wash=0){
    // The contact can persist for many frames. Consume its simulation
    // timestamp even while muted so resuming cannot replay the attack.
    const collision=p.collision
    const fresh=collision&&collision.at!==collisionAt
    const landed=flying&&p.flight===0
    collisionAt=collision?.at
    flying=p.flight>0
    if(!on)return
    passer(p,opponent)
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
    // Twice per turn the body presents its broad side to the air. The
    // folded stance shelters the ears between those short pressure peaks.
    const fold=p.air>.01&&!p.idle?p.fold||0:0
    const across=fold?sin(p.spin||0):0,over=fold?sin(p.flip||0):0
    // An extended ski or board cuts a wider arc on the outside of the
    // grab. Its wind moves across the listener as the rider turns.
    const extension=p.tweak||0
    const sweep=fold*clamp(.84*over*over+.74*across*across+.18*(p.grab||0)+.36*extension)
    const windward=sweep*(.42+.58*flow)*(.79+.21*gust)
    // Retain the energy of the two independent noise channels after
    // downmixing the rumble. Vary the read speeds to break up the loops.
    wind(Math.SQRT2*(.09+.43*flow)*(.38+.48*gust)*(1+buffet-.073*tuck-.09*fold+.21*sweep),
      215+275*flow*(1+.91*buffet),.065,.596+.046*fast-.145*buffet)
    air(.007+flow*flow*.17*(.84+.16*gust-.19*tuck+1.35*buffet)+.31*wake+.064*windward,
      625+flow*(470+115*fast-158*tuck)+840*wake+415*sweep,wake||fold ? .024 : .055,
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

    // The knees start folding in the air. Follow the physical landing,
    // even if the drawn boots still have a fraction of a step to travel.
    const grounded=!p.idle&&!p.hit&&(p.flight??p.air)===0
    const caught=grounded&&p.absorbed===true
    const press=caught?clamp(p.absorb||0):0
    const lift=caught?clamp(p.rebound||0)*(1-skid)*(1-.6*bite):0
    // A missed landing can leave the tails chattering after the skis
    // straighten. Leave space for the scrape already driven by side slip.
    const scuff=grounded&&!caught?clamp(p.stumble||0)*(1-.8*skid):0

    // A clean cut whistles higher. Sideways travel replaces that edge
    // with a coarse scrape. A single wide board has a lower body resonance.
    const cut=pressure*(.24+.62*shear+.16*bite-.21*skid+.23*attack+.45*lift)*hard*
      (1-.44*press-.6*scuff)
    const scrape=(.10+.22*shear+.78*skid+.23*attack+.66*scuff)*hard
    const drag=pressure*(scrape+depth*(.33+.26*shear+.17*sink+.18*scuff))
    const rush=weight*(.16+.66*shear+.68*depth+.14*skid*hard+.34*release+
      settle*(.13+.29*depth)+.27*scuff+.15*lift*depth)
    const spread=.084*(p.grab||0)+(board?.31:-.36)*extension
    const balance=fold ? .48*across+spread*cos(p.spin||0) : -side*.43
    pan?.pan.setTargetAtTime(balance,now,fold ? .036 : .07)
    // Crystals can brush the shins well after the other skier has gone.
    // Briefly brighten the edge hiss and its granular texture. Leave the
    // deeper pulse of air at the gates and the other skier's pan alone.
    dust=speed>0?clamp(wash)*(1-.65*settle)*(1-.43*shear):0
    const rise=clamp(3*dust)
    const sheet=p.ice||0
    const edgeHz=(board?1270:1680)+1860*v+490*bite-760*depth+340*attack+410*lift+sheet*(970+380*skid)
    const grainHz=((board?820:1190)+745*v-619*depth)*(1-.15*scuff)
    edge(cut*(board ? .26 : .33)*chatter+.119*dust,edgeHz+940*dust,
      .023-.011*rise,.91+.105*v+.056*bite+.032*ripple)
    crunch(drag*(board ? .37 : .40)*(1-.48*sheet)*chatter+.203*dust,grainHz+1450*dust,
      .017-.006*rise,.42+.43*v+.21*skid-.13*depth+.04*ripple)
    // In flight the unloaded edge's stereo voice can carry the wind cut.
    if(fold)swish(.172*windward,525+625*sweep+177*flow,.025,.71+.21*sweep+.053*over)
    else swish(rush*(.43+.195*depth)*(1+loose)*(1-.65*sheet),(board?540:610)+260*v-240*depth-52*sink,
      weight ? .042 : .066,.77+.105*v-.045*depth+.03*rolling)
    // The deck bends under the boots. Move the granular resonance lower
    // through compression, then hand the load back to the running edge.
    const bend=pressure*(board ? .43 : .30)*(.33+.52*shear+.64*depth+.13*sink+.19*attack)
    flex(bend+pressure*press*(1.24-.28*shear-.12*depth),
      ((board?138:238)+105*v-57*depth)*(1-.31*press),.033)

    if(collision&&(fresh||!landed)){
      // A glancing blow can arrive before the previous landing has faded,
      // with no positive change in impact. Follow the actual contact.
      const age=(p.time??collision.at)-collision.at
      if(fresh&&!p.idle&&age>=0&&age<.12&&collision.strength>0){
        const force=clamp(collision.strength),approach=clamp(collision.speed/30)
        const gain=Math.sqrt(force)*(.5+.46*approach)
        const pitch=1.08-.16*force+.048*approach+.038*sin(37*collision.at)
        strike(knocks[collision.kind]??knocks.lodge,gain,pitch,.59*collision.side)
      }
    }else if(hit>0){
      const pitch=(board ? .87 : 1)-.21*depth+.035*sin(p.s)
      strike(landing,clamp(hit)*(1-.23*depth)*(caught?.92:1),pitch*(caught?.86:1))
    }
    // The same impact that cuts the snow starts the sound. A paired
    // plant already has both tips in its stereo transient.
    if(!board&&!p.idle&&p.load>0&&p.air<=.015&&p.poleContacts){
      let force=0
      for(const tip of p.poleContacts)if(tip.hit)force=Math.max(force,tip.strength)
      if(force>0)strike(plant,force*(.92-.35*depth),1.02-.29*depth+.04*sin(p.s*2.3))
    }
  }
  return {prepare,sound,update,rustle,flag,crowd,dispose(){
    on=false
    if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{})
  }}
}
