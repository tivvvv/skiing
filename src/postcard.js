import {clock} from './timing.js'

// The artwork is laid out in a 16:9 frame independent of the viewport.
// Leave the two skiers and the line between their boards unobstructed.
export function finishCard(scene,world,p,gap,weather){
  const print=document.createElement('canvas')
  print.width=scene.width
  print.height=scene.height
  const c=print.getContext('2d',{alpha:false})
  c.drawImage(scene,0,0)
  c.scale(print.width/1920,print.height/1080)
  const shade=c.createLinearGradient(0,0,0,1080)
  shade.addColorStop(0,'#06172ed0')
  shade.addColorStop(.13,'#06172e90')
  shade.addColorStop(.28,'#06172e00')
  shade.addColorStop(.6,'#06172e00')
  shade.addColorStop(.84,'#06172ea8')
  shade.addColorStop(1,'#06172ef0')
  c.fillStyle=shade
  c.fillRect(0,0,1920,1080)

  const white='#fff',ice='#d6e9ff',orange='#ff622e'
  function text(label,x,y,size,color=white,italic=false,width=1800){
    c.fillStyle=color
    c.font=(italic?'italic 900 ':'700 ')+size+'px Arial, "PingFang SC", "Microsoft YaHei", sans-serif'
    c.fillText(label,x,y,width)
  }
  c.fillStyle=white
  c.shadowColor='#06172e80'
  c.shadowBlur=8*print.width/1920
  c.save()
  c.translate(86,66)
  c.scale(1.65,1.65)
  c.fill(new Path2D(document.querySelector('.brand path').getAttribute('d')))
  c.restore()
  text('ALPENGLOW',210,114,46,white,true)
  c.textAlign='right'
  text(world.name,1834,105,44)
  text(world.slug+'   /   '+(world.length/1000).toFixed(2)+' km   /   '+(p.board?'单板':'双板')+'   /   '+weather,1834,152,26,ice)
  c.shadowBlur=0
  c.textAlign='left'
  c.fillStyle=orange
  c.fillRect(89,861,61,7)
  text('对阵 '+world.opponent+'  /  '+gap,170,877,36)
  text(clock(p.time),80,1010,141,white,true,750)
  const stats=[
    ['穿过旗门',p.hits+' / '+world.gates.length],
    ['特技总分',String(p.trickScore)],
    ['最高速度',Math.round(p.bestSpeed*3.6)+' km/h']
  ]
  for(let i=0;i<stats.length;i++){
    const x=910+322*i
    c.fillStyle='#d6e9ff66'
    c.fillRect(x-48,899,2,109)
    text(stats[i][0],x,922,29,ice)
    text(stats[i][1],x-3,1005,64,white,true,252)
  }
  return print
}
