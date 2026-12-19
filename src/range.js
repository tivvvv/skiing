import {clamp,smooth} from './world.js'
import {habitats} from './habitats.js'

const {abs,sin,cos}=Math

// Signed distances are in metres. The three pistes fan out from each
// saddle, leaving the snowfields and traverses between them fully skiable.
export function mountain(){
  const length=6300,grade=.235
  const base=s=>-grade*s-4.2*Math.tanh(s/24)+3.6*sin(.014*s)+6*sin(.0067*s)+.85*sin(.046*s)
  const lake={x:0,s:5940,rx:130,rs:68,y:base(5940)}
  const lakeRadius=(x,s)=>(x/lake.rx)**2+((s-lake.s)/lake.rs)**2
  function trails(s){
    const a=smooth((s-36)/270),f=smooth((5680-s)/460)
    const spine=(41*sin(s*.0062)+13*sin(s*.018)+6*sin(s*.031))*a*f
    const k=s<1910?0:s<3890?1:2
    const start=[36,1910,3890][k],end=[1910,3890,5680][k]
    const spread=sin(Math.PI*clamp((s-start)/(end-start)))
    const w=spread*(388+34*sin(s*.008))
    const slip=spread*(35*cos(.011*s)+12*sin(.017*s))
    const valley=smooth((s-5550)/280)
    return [spine-w+slip-207*valley,spine,spine+w+slip+207*valley]
  }
  function closest(lines,x){
    return x<(lines[0]+lines[1])*.5?0:x>(lines[1]+lines[2])*.5?2:1
  }
  function lane(x,s){return closest(trails(s),x)}
  // Terrain generation samples many vertices on each scanline.
  let row,lines
  function trail(x,s){
    if(s!==row){row=s;lines=trails(s)}
    return x-lines[closest(lines,x)]
  }
  const district=s=>s<1910?0:s<3890?1:2
  function route(s,pin){
    return pin&&pin.s>=s&&district(s)===district(pin.s)?pin.lane:1
  }
  // Blend route guidance out on open snow. A pin only affects the next
  // reachable fork, so a missed turn never drags the skier across a valley.
  function guide(x,s,look,pin){
    const here=trails(s),next=trails(s+look)
    const i=closest(here,x)
    let branch=i
    const ahead=s+look
    const lane=route(ahead,pin)
    if(abs(x-here[lane])<21){
      branch=lane
    }
    const fade=1-smooth((abs(x-here[branch])-14)/26)
    return Math.atan((next[branch]-x)/look)*fade
  }
  const bridgeX=trails(2030)[1]
  const jumps=[]
  for(const [s,i,h] of [[125,1,1.2],[430,0,2.2],[550,1,2.3],[688,2,2.5],[1080,0,2.8],[1250,1,2.2],[1470,2,3.1],
    [1760,1,1.7],[2120,0,2],[2320,1,2.7],[2560,2,2.3],[2880,0,2.1],[3090,1,3],[3390,2,2.5],[3610,1,2.2],
    [4120,2,2],[4340,0,2.7],[4560,1,1.8],[4850,2,2.6],[5070,0,2.4],[5380,1,2.3],[5680,1,2]]){
    jumps.push({s,x:trails(s)[i],lane:i,h})
  }
  const lips=new Map()
  for(const j of jumps)for(let k=Math.floor((j.s-20)/40);k<=Math.floor((j.s+16)/40);k++)lips.set(k,j)
  function bed(x,s,sample){
    const u=trail(x,s),d=abs(u),ax=abs(x)
    if(sample)sample.trail=u
    const plane=lake.y-.015*(s-lake.s)
    if(abs(s-lake.s)<=lake.rs&&ax<=lake.rx)return plane
    const verge=smooth((d-8)/22)
    const shoulder=smooth((d-14)/120)
    const ridge=sin(s*.0047+x*.013)+.6*cos(x*.021-s*.006)
    const corrugation=.09*cos(x*.21-s*.123)+.04*sin(s*.33+x*.242)
    // Small-scale relief mellows at the lake shore. The cirque rises
    // gradually outside the patrol boundary to frame the outer pistes.
    let y=base(s)+.13*sin(x*.115+s*.08)+corrugation+
      (1.6*sin(x*.019+s*.017)+1.1*cos(x*.034-s*.007))*smooth((s-15)/125)
    y+=verge*(.5+.32*cos(x*.22+s*.161)+.62*sin(x*.066+s*.058))
    y+=shoulder*(6.4+4.9*ridge+1.5*cos(x*.11+s*.028)+1.05*sin(x*.06-s*.052))
    if(abs(s-2030)<150){
      const flank=abs(x-bridgeX)
      y+=36*smooth((flank-90)/68)*smooth((262-flank)/80)*smooth((150-abs(s-2030))/136)*smooth((d-13)/26)
    }
    const lip=lips.get(Math.floor(s/40))
    if(lip&&abs(lip.s-s)<20){
      const z=s-lip.s
      y+=lip.h*smooth((z+20)/20)*smooth((16-z)/16)*smooth((12-abs(x-lip.x))/5)
    }
    const outside=Math.max(0,ax-530)
    if(outside>0){
      const r=smooth(outside/310)
      y+=r*(outside*(.42+.16*sin(.009*s+x*.003))+
        42*ridge+16*cos(x*.047+s*.024)+9*sin(.092*x-.044*s))
    }
    if(s<0)y+=smooth(-s/190)*(24+14*ridge+.3*-s)
    if(abs(s-lake.s)<310&&ax<375){
      // Recover the fall line gradually beyond the flat ice. An abrupt
      // blend at the lower shore would act as an unintentional ski jump.
      const edgeX=smooth((ax-lake.rx)/245)
      const edgeS=smooth((abs(s-lake.s)-lake.rs)/242)
      y=plane+(y-plane)*(edgeS+edgeX-edgeS*edgeX)
    }
    return y
  }
  // The base village sits on a broad glacial shelf. Round off the
  // downhill grade before the lift platforms, retaining the summit drop.
  const baseLevel=bed(0,length)
  function height(x,s,sample){
    const ground=bed(x,s,sample)
    if(s<length-135||s>length+480||abs(x)>950)return ground
    const z=s-length
    const ridge=z>165?smooth((z-165)/108)*(18+11*sin(.019*x+.01*z)+4*cos(x*.061-.023*z)):0
    const floor=baseLevel-.022*z+.28*sin(x*.053+z*.026)+.21*sin(x*.017-z*.059)+ridge
    const blend=smooth((z+135)/132)*smooth((480-z)/235)*smooth((950-abs(x))/240)
    return ground+(floor-ground)*blend
  }
  const places=[]
  function site(id,name,kind,s,i,description,radius=46){
    places.push({id,name,kind,s,x:trails(s)[i],lane:i,description,radius})
  }
  site('gate','风刻石门','arch',223,1,'沿着雪脊穿过天然石门, 远山会在拱下展开.')
  site('summit','白昼天文台','observatory',800,0,'西侧的裸岩托起白色穹顶, 晚霞时最适合拍摄.')
  site('needles','蓝冰针林','ice',875,2,'青蓝色冰峰夹住东坡, 顺着冰隙滑出山口.')
  site('belfry','岚顶钟亭','shrine',1160,1,'越过起伏的雪岭, 在铜钟旁俯望三条滑行线.')
  site('towers','逐风岭','wind',1470,0,'叶轮划过高山风口, 迎风面是宽阔的粉雪坡.')
  site('upperfalls','垂星冰瀑','falls',1540,2,'冰瀑沿断崖层层垂下, 夜间会映出极光的颜色.')
  site('rail','云桥列车','viaduct',2030,1,'从石拱间滑过, 抬头找一找跨谷的红色列车.')
  site('pine','松烟村','village',2600,0,'贴着林缘滑入山村, 看炊烟从积雪的屋顶升起.')
  site('saddle','双峰垭口','arch',2890,2,'东麓两峰之间的石窗, 适合从远景回望来路.')
  site('mill','浮云风场','wind',3260,1,'从旋转的风机旁掠过, 沿山腰横切到下一片林间空地.')
  site('blue','幽蓝冰谷','ice',3530,0,'走进背光的山谷, 看冰壁深处的蓝色纹理.')
  site('rest','听雪驿','village',3990,1,'山坳里最后一处补给站, 可以从这里再次上山.')
  site('echo','回声冰墙','falls',4640,0,'山风将雪雾吹上冻结的瀑布, 从西侧雪线接近.')
  site('east','星轨台','observatory',4760,2,'在谷底升起的雾气上方, 找到朝向群峰的望远镜.')
  site('bell','落霞亭','shrine',5000,1,'穿过林间空地, 能从山亭旁看到通向湖岸的最后一道坡.')
  site('water','镜湖','lake',5940,1,'收起雪杖, 借着最后一段坡度滑过冰封的湖面.',106)
  const stops=[]
  function stop(id,name,s,i){
    const point={id,name,s,lane:i,x:trails(s)[i]}
    stops.push(point)
    return point
  }
  const top=stop('north','千岚峰顶',0,1)
  const west=stop('west','西峰台地',605,0)
  const east=stop('ice','东峰冰川',605,2)
  const ridge=stop('middle','云桥山口',1880,1)
  const woods=stop('woods','松林山腰',3850,1)
  const shore=stop('harbor','镜湖码头',5670,1)
  const berth={north:-64,west:-33,ice:34,middle:49,woods:49,harbor:36}
  const lifts=[{lower:shore,upper:woods},{lower:woods,upper:ridge},
    {lower:ridge,upper:top},{lower:ridge,upper:west},{lower:ridge,upper:east}]
  return {index:2,explore:true,seed:93,name:'千岚山域',slug:'MIST RANGE',level:'探索',
    altitude:3820,sky:.615,length,grade,base,height,center:()=>0,width:()=>660,
    gates:[],splits:[],takeoff:null,drop:Math.round(height(0,0)-height(0,length)),
    trails,lane,trail,guide,route,district,jumps,lake,lakeRadius,places,stops,lifts,berth,...habitats(trails)}
}
