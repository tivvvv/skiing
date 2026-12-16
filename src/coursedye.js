import {turnLine} from './turnline.js'
import {gateWidth} from './piste.js'
import {smooth,takeoff,launchLead} from './world.js'

// A gate behind a convex roll or takeoff needs a longer approach. Probe
// the sightline to each inner sleeve from an ordinary chase camera.
function approach(world,{x,s,r}){
  const start=world.center(s-65),eye=world.height(start,s-65)+2
  let crest=-2
  for(const pole of [x-r,x+r]){
    const y=world.height(pole,s)+2
    for(let d=10;d<=55;d+=5){
      const terrain=world.height(pole+(start-pole)*d/65,s-d)
      crest=Math.max(crest,terrain-y-(eye-y)*d/65)
    }
  }
  return 30+4*Math.sin(s*.69)+34*smooth((crest+.87)/1.22)
}

// The near and far snow shaders share the same station tables. Mark the
// actual scoring interval rather than the outer sleeves of each flag.
export function courseDye(material,world){
  const {gates}=world
  if(!gates.length)return
  // Store the transverse position in piste coordinates. The paint then
  // follows the curved crest on the same mesh that supports the skis.
  const count=Math.max(0,Math.ceil((world.length-80-takeoff.first)/takeoff.spacing))
  const offsets=new Float32Array(count*2)
  for(let k=0;k<count;k++){
    const s=takeoff.first+k*takeoff.spacing
    offsets.set([takeoff.offset(k),launchLead(world,s)],2*k)
  }
  // All crests share post spacing and chevron angle. Each point has
  // its own lateral offset and uphill distance from the crest.
  const grid=new Float32Array([takeoff.first,takeoff.spacing,takeoff.post,1.97])
  material.defines={...material.defines,GATE_COUNT:gates.length,TAKEOFF_COUNT:count}
  const data=new Float32Array(gates.length*4),splits=[]
  let turns
  gates.forEach((gate,i)=>{
    const {x,s,r}=gate
    data.set([x,x-world.center(s),r,approach(world,gate)],4*i)
    if(world.splits?.includes(s))splits.push(i)
    const line=turnLine(world,gate)
    if(line){
      turns??=new Float32Array(gates.length*4)
      turns.set([line.x-x,line.slope,line.curve??0,line.lead?line.side*line.lead:0],4*i)
    }
  })
  if(turns)material.defines.TURN_MARKS=1
  // Only the timing stations need a stencil. Bake their gate indices
  // into the material instead of fetching another table on every slope.
  if(splits.length)material.defines.SPLIT_GATE='('+splits.map(i=>'gateIndex=='+i+'.').join('||')+')'
  const spacing=gates.length>1?gates[1].s-gates[0].s:world.length
  const layout=new Float32Array([gates[0].s,spacing,gateWidth/2])
  // Centre of the finish, post spacing from centre and uphill dye limit.
  const finish=new Float32Array([world.center(world.length),world.length,15,43])
  return shader=>{
    shader.uniforms.gateData={value:data}
    shader.uniforms.gateLayout={value:layout}
    if(turns)shader.uniforms.turnOffset={value:turns}
    shader.uniforms.finishLayout={value:finish}
    if(count){
      shader.uniforms.takeoffGrid={value:grid}
      shader.uniforms.takeoffOffset={value:offsets}
    }
    shader.fragmentShader=`
      uniform vec4 gateData[GATE_COUNT];
      uniform vec3 gateLayout;
      #ifdef TURN_MARKS
        uniform vec4 turnOffset[GATE_COUNT];
      #endif
      uniform vec4 finishLayout;
      #if TAKEOFF_COUNT > 0
        uniform vec4 takeoffGrid;
        uniform vec2 takeoffOffset[TAKEOFF_COUNT];
      #endif
    `+shader.fragmentShader.replace('// COURSE_DYE',spray)
  }
}

// Apply the dye to the snow itself so it follows slope tessellation,
// lighting, fog and carved tracks. Use the same grain as the snow crust.
const spray=`
  // Gates are evenly spaced. Switch to the next gate eight metres past
  // this one, after the short runout of overspray has faded.
  float gateIndex=clamp(ceil((-q.y-gateLayout.x-8.)/gateLayout.y),0.,float(GATE_COUNT-1));
  vec4 gate=gateData[int(gateIndex)];
  float ahead=gateLayout.x+gateLayout.y*gateIndex+q.y;
  vec2 footprint=fwidth(vec2(trail.x,q.y));
  float extent=gate.w;
  float blueInk=0.;
  if(ahead>-7.&&ahead<extent&&dist<125.){
    // Approach along the curve of the piste, converging on the inner pins.
    float laneX=trail.x-gate.y*(1.-smoothstep(0.,max(46.,extent),ahead));
    float opening=gate.z+smoothstep(.4,34.,ahead)*2.;
    float fade=smoothstep(-6.,.2,ahead)*(1.-smoothstep(extent*.55,extent,ahead));
    float jitter=dune.r*.21+flake.w*.084+rind.b*.05;
    float grain=.6*dune.b+.76*flake.r+.55*rind.b+.46*tiny.b;
    float width=.157+dune.a*.084+flake.r*.042;
    float aa=min(.5,.5*length(vec2(footprint.x,.2*footprint.y)));
    float stroke=abs(abs(laneX)+jitter-opening);
    float wash=(1.-smoothstep(.018,.49+aa,stroke))*.31;
    float dye=(1.-smoothstep(.02,width*1.54+aa,stroke))*.69;
    dye=fade*(wash+dye)*width/(width+.52*aa);
    // The transverse stroke is broken up by the passing edges. Let it
    // settle more densely into the scuffed snow around the hinges.
    float pinX=abs(q.x-gate.x)-gate.z;
    float base=length(vec2(pinX,ahead));
    float stripe=abs(ahead+.31*jitter+.17*dune.g+.13*flake.g);
    float crossAA=min(1.,footprint.y*.5);
    float across=(1.-smoothstep(.0,.44+crossAA,stripe))*(1.-smoothstep(.27,1.6,pinX));
    dye=max(dye,.84*across*.36/(.36+crossAA));
    #ifdef SPLIT_GATE
      // Stagger the two stencil passes either side of the timing line.
      // Keep its wavering path and leave the hinges clear at both ends.
      if(SPLIT_GATE&&abs(ahead)<2.7&&pinX<0.){
        float tile=abs(mod(q.x-gate.x+.5+step(0.,ahead)+.41*jitter,2.)-1.);
        float bar=1.-smoothstep(.29-.6*aa,.51+aa,tile);
        float row=1.-smoothstep(.23-.24*crossAA,.45+crossAA,abs(stripe-.99));
        float worn=smoothstep(.22,.47,rind.g+.17*hatch+.09*flake.r);
        float ink=(1.33-.29*worn)*bar*row*.44/(.44+.55*crossAA);
        dye=max(dye,ink*(1.-smoothstep(-.46,-.13,pinX)));
      }
    #endif
    dye=max(dye,.97*(1.-smoothstep(.12,.79,base+jitter)));
    blueInk=dye;
    float reach=1.-smoothstep(76.,125.,dist);
    float hinge=length(vec2(abs(pinX-gateLayout.z)-gateLayout.z,ahead));
    result*=1.-.32*reach*(1.-smoothstep(.05,.39,hinge));
    float amount=reach*clamp(dye*(.65+grain),0.,.86);
    result*=1.-vec3(.99,.77,.074)*amount;
    if(weather==3.){
      vec3 pool=mod(gateIndex,2.)<1.?vec3(.174,.041,.012):vec3(.016,.084,.275);
      result+=pool*reach*exp(-.46*base*base)*(.93+.38*grain);
    }
  }
  #ifdef TURN_MARKS
    // A short trail of fluorescent dye on a blind exit. Use the same
    // surveyed traverse as the gate target, even on a banked approach.
    vec4 bend=turnOffset[int(gateIndex)];
    float lead=abs(bend.w);
    // A short approach needs just the bend symbol before the gate.
    bool entryOnly=lead>0.&&lead<20.;
    float limit=entryOnly?lead+6.:max(44.,lead+6.);
    if((bend.x!=0.||lead>0.)&&ahead> -6.&&ahead<limit&&dist<100.){
      float grain=.31*dune.r+.52*flake.a+.34*rind.b+.19*tiny.r;
      float jitter=.136*dune.a+.09*flake.g+.056*rind.b;
      float delta=q.x-gate.x-bend.x+(bend.y-bend.z*ahead)*ahead+jitter;
      float span=abs(mod(ahead+4.,8.)-4.+jitter);
      float aa=min(.42,.5*footprint.x+.085*footprint.y);
      float over=max(0.,span-1.29-.1*min(footprint.y,1.));
      float edge=length(vec2(delta,over*.32));
      // At a hidden entry, repeat the verge sign in the snow where
      // the skier can still set an edge. Follow the angle of approach.
      if(lead>0.&&ahead>lead-6.){
        float along=ahead-lead+delta*(2.*bend.z*lead-bend.y);
        float lateral=sign(bend.w)*delta+.52*abs(along);
        float tip=abs(abs(lateral-1.)-1.07);
        edge=max(.52*tip,.38*(abs(along)-3.15));
      }
      float ink=1.-smoothstep(.17-aa,.37+aa,edge);
      float wash=1.-smoothstep(.28-aa,.57+aa,edge);
      float wear=smoothstep(.2,.54,rind.g+.14*hatch+.16*flake.r);
      float k=(1.-smoothstep(64.,100.,dist))*clamp(.97+grain-.32*wear,.16,1.);
      k*=smoothstep(-4.,-1.5,ahead)*(1.-smoothstep(limit-4.,limit,ahead));
      if(entryOnly)k*=smoothstep(lead-6.,lead-4.,ahead);
      // Reveal snow grains through the broad stencil under the boots.
      if(lead>0.&&ahead>lead-6.)k*=mix(.67+.1*flake.r,1.,smoothstep(2.,9.,dist));
      float light=dot(result,vec3(.45,.36,.19));
      vec3 dye=mix(vec3(.055,.32,.28),vec3(.615,1.05,.029),ink);
      if(weather==3.)light+=.11*ink;
      result=mix(result,light*dye,wash*k);
      blueInk=max(blueInk,wash*k);
    }
  #endif
  #if TAKEOFF_COUNT > 0
  if(dist<115.&&abs(trail.x)<13.){
    float k=clamp(floor((.5*takeoffGrid.y-takeoffGrid.x-q.y)/takeoffGrid.y),0.,float(TAKEOFF_COUNT-1));
    float uphill=takeoffGrid.x+k*takeoffGrid.y+q.y;
    if(uphill> -1.&&uphill<55.&&blueInk<.04){
      vec2 lip=takeoffOffset[int(k)];
      float across=abs(trail.x-lip.x);
      // Leave the gate strokes and both hinge pools clear, even where
      // a flag sits on the approach. Only thin overspray can overlap.
      float clear=(1.-smoothstep(0.,.04,blueInk))*smoothstep(1.66,2.38,abs(ahead));
      float flecks=.37*dune.a+.42*flake.r+.31*rind.b+.24*tiny.r;
      float wobble=.19*dune.g+.069*flake.g+.039*rind.a;
      float pigment=clear*(1.-smoothstep(75.,115.,dist))*clamp(.89+flecks,.24,1.);
      float aa=min(1.1,.5*footprint.y);
      float blur=min(.6,.5*footprint.x+.035*footprint.y);
      float light=dot(result,vec3(.45,.36,.19));
      if(weather==3.)light+=.175*(1.-smoothstep(.04,.52,light));
      vec3 amber=vec3(1.34,.255,.023)*light;
      if(uphill>10.){
        // Broken approach rails narrow towards the takeoff. Stop at
        // existing gate and turn ink, including the two split stencils.
        float offset=across-takeoffGrid.z+.67-.038*(uphill-12.)+wobble;
        float dash=abs(mod(uphill-12.,8.)-4.+wobble);
        float stripe=length(vec2(offset,.34*max(0.,dash-1.48)));
        float width=blur+.12*aa;
        float coverage=1.-smoothstep(.09-width*.26,.32+width,stripe);
        float reach=1.-smoothstep(37.,55.,uphill);
        result=mix(result,amber,pigment*coverage*reach*.22/(.24+width));
      }
      if(uphill<lip.y+8.){
        // The crest has a blue edge above the broad amber takeoff mark.
        float edge=abs(across-3.11-.056*uphill+wobble);
        float sides=(1.-smoothstep(.026,.354+blur,edge))*.21/(.21+blur);
        sides*=smoothstep(.4,1.56,uphill)*(1.-smoothstep(7.,14.,uphill));
        float crest=abs(uphill-.51-.078*across*across+wobble);
        float rim=(1.-smoothstep(.076,.61+aa,crest))*.47/(.47+aa);
        rim*=1.-smoothstep(2.97,3.65,across);
        result*=1.-vec3(.72,.41,.082)*pigment*max(.76*sides,rim);
        float stroke=abs(uphill-lip.y-takeoffGrid.w*across+1.32*wobble);
        float spread=aa+blur*1.85;
        float mark=(1.-smoothstep(.31,1.09+spread,stroke))*1.05/(1.05+spread);
        mark*=1.-smoothstep(1.94,2.47,across);
        result=mix(result,amber,mark*pigment);
      }
    }
  }
  #endif
  // Keep the finish pass out of the rest of the descent. Use world Z
  // for the timing line, even where the piste curves under the arch.
  if(cameraPosition.z+finishLayout.y<finishLayout.w+110.){
    float remaining=finishLayout.y+q.y;
    float u=abs(q.x-finishLayout.x);
    bool band=abs(remaining)<2.&&u<finishLayout.z+.5;
    bool flank=remaining>2.5&&remaining<finishLayout.w&&abs(trail.x)>10.&&abs(trail.x)<20.;
    if((band||flank)&&dist<110.){
      float jitter=.19*dune.a+.082*flake.g+.044*rind.b;
      float grain=.27*dune.r+.42*flake.a+.23*rind.b+.19*tiny.r;
      float worn=smoothstep(.18,.43,rind.g+.13*hatch+.09*flake.r);
      float ink=clamp(.93+grain-.38*worn,.24,1.)*(1.-smoothstep(68.,110.,dist));
      float aa=min(.94,.5*footprint.y);
      if(band){
        float span=1.-smoothstep(finishLayout.z-.12,finishLayout.z+.14,u+jitter);
        float edge=abs(remaining+jitter+.047*flake.a);
        // Keep a narrow core of pigment at grazing viewing angles.
        float coat=1.-smoothstep(.22+.32*aa,.51+1.24*aa,edge);
        float mist=1.-smoothstep(.26,.85+aa,edge);
        float line=span*(.78*coat+.22*mist)*(1.-.23*aa);
        float light=dot(result,vec3(.45,.36,.19));
        if(weather==3.)light*=1.+.83*(1.-smoothstep(.11,.61,light));
        result=mix(result,vec3(.97,.036,.032)*light,ink*line);
      }else{
        // Space the dashes five metres apart. A short transverse
        // stroke points inwards at each full ten metres.
        float side=abs(trail.x)-(finishLayout.z-.35+.075*remaining)+jitter;
        float station=abs(mod(remaining+5.,10.)-5.);
        float blur=min(.6,.5*footprint.x+.043*footprint.y);
        float dash=1.-smoothstep(.05,.38+blur,abs(side));
        dash*=1.-smoothstep(.93,1.79+.52*aa,min(station,5.-station)+jitter);
        dash*=.24/(.24+blur);
        float tick=1.-smoothstep(.08,.48+aa,station+.61*jitter);
        tick*=1.-smoothstep(1.25,1.66+blur,abs(side+1.24));
        tick*=.66/(.66+aa);
        result*=1.-vec3(.86,.56,.057)*ink*max(tick,dash);
      }
    }
  }
`
