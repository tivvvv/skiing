import {random} from './world.js'

// Generate the hairline cracks once, at about 5 cm per texel. The second
// channel holds clusters of trapped air at a different depth. Wrap each
// stamp, including the edge of each bubble, before mip filtering.
export function lakeFrost(){
  const size=1024,mask=size-1,data=new Uint8Array(size*size*2)
  const rnd=random(17573)
  function dot(x,y,width,amount,channel){
    const reach=width+.54
    for(let j=Math.ceil(y-reach);j<=y+reach;j++){
      const base=(j&mask)*size
      for(let i=Math.ceil(x-reach);i<=x+reach;i++){
        const offset=(base+(i&mask))*2+channel
        const a=1-((i-x)**2+(j-y)**2)/(reach*reach)
        if(a>0)data[offset]=Math.max(data[offset],amount*a)
      }
    }
  }
  function crack(x,y,heading,length,width,opacity,forks){
    let dir=heading,rate=0
    for(let i=0;i<length;i++){
      // Long, relatively straight runs are interspersed with small chips
      // and sharper changes in direction at a fork.
      if(i%7===0)rate=(rnd()-.5)*.024
      dir+=rate+(heading-dir)*.009+(rnd()-.5)*.088
      const gain=opacity*Math.min(1,(length-i)*.024)*(1-.24*rnd())
      if(forks&&rnd()<.012){
        const side=rnd()<.5?-1:1
        crack(x,y,dir+side*(.28+1.03*rnd()),length*(.08+.32*rnd()),width*.59,opacity*.76,forks-1)
        dir-=side*(.03+.23*rnd())
      }
      dot(x,y,width*(.75+.7*rnd()),gain,0)
      if(width>.72&&rnd()<.2)dot(x+2*rnd()-1,y+2*rnd()-1,width*1.77,gain*.38,0)
      x+=Math.sin(dir)*.79;y+=Math.cos(dir)*.79
    }
  }
  for(let i=0;i<22;i++){
    const x=rnd()*size,y=rnd()*size,heading=rnd()*Math.PI
    const width=.42+.67*rnd(),opacity=144+111*rnd()
    for(const a of [heading,heading+Math.PI])crack(x,y,a,114+326*rnd(),width,opacity,2)
  }
  for(let i=0;i<390;i++){
    const x=rnd()*size,y=rnd()*size
    for(let j=0;j<23;j++){
      const spread=5+27*rnd(),r=.42+2.31*rnd()**4
      dot(x+spread*(rnd()-.5),y+spread*(rnd()-.5),r,136+119*rnd(),1)
    }
  }
  return {size,data}
}
