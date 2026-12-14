import {random,smooth} from './world.js'

// Fictional settlements on the low terraces of the distant DEM. Metres
// along and across the valley, measured from (6000,3300) in the raster.
// River and road stations every 400 m. The road crosses on short bridges.
const river=[
  -990,-805,-710,-725,-485,-328,35,-25,81,-19,126,721,761,711,890,1280,
  1120,1060,845,677,812,891,789,861,826,817,664,288,118,62,177,190,75
]
const road=[
  -849,-759,-679,-609,-367,-194,-76,168,302,402,515,583,486,535,692,847,
  932,951,1044,1077,994,1032,1225,1182,1080,1030,941,711,447,278,311,259,193
]
// Centre, length on either side of it and reach on each bank of the road.
const villages=[
  [1750,231,83,77],[2690,290,91,192],[3650,445,203,231],
  [4680,428,291,193],[5620,510,157,399],[6180,290,93,356],
  [7000,362,229,304],[8330,263,97,113],[9300,500,216,250],
  [10130,281,108,142],[11550,298,127,132]
]
function sample(path,u){
  const i=Math.floor(u/400),f=u/400-i
  const a=path[i],b=path[i+1],m=(b-(path[i-1]??a))*.5,n=((path[i+2]??b)-a)*.5
  return a+f*(m+f*(3*(b-a)-2*m-n+f*(m+n+2*(a-b))))
}

const width=2048,height=512,pitch=6.25,offset=1200
export function hamlets(){
  // Road and roof shadows, clearings, open water and warm windows.
  // Generating only the occupied strips avoids a second terrain pass.
  const data=new Uint8Array(width*height*4),rnd=random(3457)
  const rows=new Float32Array(width)
  const {sin,cos,abs,min,max}=Math
  let next=0
  for(let i=0;i<width;i++){
    const u=(i+.5)*pitch
    const street=sample(road,u)+10*sin(u*.019)
    rows[i]=street
    const channel=sample(river,u)+24*cos(u*.021)+11*cos(u*.043)+4*sin(u*.104)
    const radius=14+3*cos(u*.0061)+5*sin(u*.025)+3*rnd()
    const lamp=u>=next
    if(lamp)next=u+32+29*rnd()
    const fade=smooth(min(u,width*pitch-u)/447)
    let low=0,high=0
    for(const [center,length,left,right] of villages){
      const r=Math.sqrt(max(0,1-((u-center)/length)**2))
      low=max(low,r*left)
      high=max(high,r*right)
    }
    const edge=.96+.21*sin(u*.024)+.11*cos(u*.038)+.035*rnd()
    const first=max(0,Math.floor((offset+min(channel-65,street-low*1.34-42))/pitch))
    const last=min(height,(offset+max(channel+65,street+high*1.34+42))/pitch)
    for(let j=first;j<last;j++){
      const k=(i+j*width)*4,v=(j+.5)*pitch-offset
      const bank=abs(v-channel)-radius
      const streetDist=abs(v-street)
      const clearing=1-smooth((streetDist-max(14,(v<street?low:high)*edge))/25)
      const verge=1-smooth((streetDist-6)*.16)
      const water=(1-smooth((bank+4)*.125))*(1-verge)
      data[k]=fade*max(189*verge,105*(1-smooth(bank/27)))
      data[k+1]=fade*255*clearing
      data[k+2]=fade*255*water
      if(!water)data[k+3]=fade*(lamp?83:4)*verge
    }
  }
  // Clusters of gables follow the bend in the road. One eave and a
  // shadow beside a snowy roof, with the light on its road-facing side.
  function windowLight(k,intensity){
    if(!data[k+2])data[k+3]=max(intensity,data[k+3])
  }
  for(const [center,length,left,right] of villages){
    for(let v=-left+19;v<right;v+=37+24*rnd()){
      if(abs(v)<22)continue
      for(let u=center-length;u<center+length;u+=33+23*rnd()){
        const i=Math.floor(u/pitch),side=Math.sign(v)
        const j=Math.floor((offset+rows[i]+v)/pitch+2*rnd()-1)
        const k=(i+j*width)*4
        if(data[k+1]<211||data[k]||rnd()<.23)continue
        const span=rnd()<.26?3:2
        for(let y=-1;y<=1;y++)for(let x=-span;x<=span;x++){
          const idx=k+4*(y*width+x)
          if(!data[idx+2])data[idx]=x===span||y===side?209:47
        }
        if(rnd()>.13){
          const eave=k-4*width*side
          const light=60+195*rnd()
          windowLight(eave+4,light)
          windowLight(eave+8,light*rnd()*.73)
          windowLight(eave,light*rnd()*.53)
        }
      }
    }
  }
  return {data,width,height}
}
