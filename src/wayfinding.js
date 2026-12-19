import * as T from 'three'
import {craft,white,iron,oak} from './landmarkcraft.js'

const colors=[0x008b87,0x1865b0,0x7452a5]
const orange=0xfe5425
const labelWidth=512,labelHeight=128

// Give the two sides of each fork a different route colour. A sign
// belongs to the same sampled trail as the skier and the map.
export function signSites(world){
  const results=[]
  for(const [s,names] of [
    [24,['白昼天文台','风刻石门','蓝冰针林']],
    [1903,['松烟村','云桥列车','双峰垭口']],
    [3886,['回声冰墙','落霞亭','星轨台']]
  ]){
    const x=world.trails(s)[1]
    results.push({x:x+10,s,labels:names.map((name,i)=>[name,i-1,colors[i]])})
  }
  for(const stop of world.stops){
    if(!stop.s)continue
    const side=Math.sign(world.berth[stop.id])
    const s=stop.s-4
    for(let d=14;d<60;d+=2){
      const x=stop.x+side*d
      if(Math.abs(world.trail(x,s))<13)continue
      results.push({x,s,labels:[[stop.name,side,0x163959]]})
      break
    }
  }
  return results
}

// Use one shared atlas for all enamel panels. Keep the outside of the
// panel opaque so the back and the snow cap cast a clean shadow.
function placards(scene,world,frames){
  const sheet=document.createElement('canvas')
  sheet.width=labelWidth
  sheet.height=16*labelHeight
  const ctx=sheet.getContext('2d')
  const xyz=[],uv=[],indices=[]
  let index=0
  function panel(x,y,s,text,side,color){
    const z=-s
    const offset=index*labelHeight
    ctx.save()
    ctx.translate(0,offset)
    ctx.fillStyle='#'+color.toString(16).padStart(6,'0')
    ctx.fillRect(0,0,labelWidth,labelHeight)
    ctx.lineWidth=4;ctx.strokeStyle='#f7fbff';ctx.fillStyle='#f7fbff'
    ctx.beginPath();ctx.roundRect(8,8,496,112,15);ctx.stroke()
    ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.font='800 64px system-ui'
    ctx.fillText(text,305,66,352)
    ctx.translate(67,65)
    ctx.rotate(side*Math.PI/2)
    ctx.lineJoin=ctx.lineCap='round';ctx.lineWidth=12
    ctx.beginPath();ctx.moveTo(0,29);ctx.lineTo(0,-27);ctx.moveTo(-25,-3)
    ctx.lineTo(0,-28);ctx.lineTo(25,-3);ctx.stroke()
    ctx.restore()
    frames.box(x,y,z,3.86,1,.15,iron)
    frames.box(x,y+.524,z,3.94,.11,.24,white)
    const u=1/labelWidth,v=1/sheet.height
    const top=1-(offset+1)*v,base=1-(offset+labelHeight-1)*v
    xyz.push(x-1.9,y-.475,z+.08,x+1.9,y-.475,z+.08,x+1.9,y+.475,z+.08,x-1.9,y+.475,z+.08)
    uv.push(u,base,1-u,base,1-u,top,u,top)
    const n=index++*4
    indices.push(n,n+1,n+2,n,n+2,n+3)
  }
  const obstacles=[]
  for(const {x,s,labels} of signSites(world)){
    const y=world.height(x,s)
    frames.box(x,y+1.55,-s-.16,.29,5.1,.29,oak)
    frames.box(x,y+1,-s-.16,.34,.22,.34,white)
    frames.box(x,y+1.3,-s-.16,.34,.32,.34,orange)
    labels.forEach(([text,dir,color],i)=>panel(x,y+3.74-1.11*i,s,text,dir,color))
    obstacles.push({x,s,r:.22,kind:'sign'})
  }
  const map=new T.CanvasTexture(sheet)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.setIndex(indices);g.computeVertexNormals()
  const enamel=new T.MeshStandardMaterial({map,roughness:.55,emissiveMap:map,emissive:0x777777})
  const mesh=new T.Mesh(g,enamel)
  mesh.receiveShadow=true
  scene.add(mesh)
  return obstacles
}

export function wayfinding(scene,world){
  const frames=craft()
  const obstacles=placards(scene,world,frames)
  const material=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.74})
  function install(g){
    const mesh=new T.Mesh(g.geometry(),material)
    mesh.receiveShadow=mesh.castShadow=true
    scene.add(mesh)
    return mesh
  }
  install(frames)
  // The thin flexible edge wands bend out of the way. They are guides,
  // unlike the timber supports of the direction signs.
  const sections=[]
  for(let start=0;start<world.length;start+=600){
    const g=craft()
    for(let s=start+42;s<Math.min(start+600,world.length);s+=75){
      const lanes=world.trails(s)
      for(let i=0;i<lanes.length;i++){
        const x=lanes[i]
        if(world.lakeRadius(x,s)<1.8||world.jumps.some(j=>Math.abs(j.s-s)<18&&j.lane===i))continue
        for(const side of [-1,1]){
          const px=x+12*side
          if(lanes.some((other,k)=>k!==i&&Math.abs(px-other)<16))continue
          if(world.places.some(o=>Math.abs(o.x-px)<34&&Math.abs(s-o.s)<30))continue
          const y=world.height(px,s)
          g.box(px,y+.55,-s,.077,2.55,.077,colors[i])
          g.box(px,y+1.52,-s,.12,.27,.12,white)
          g.box(px,y+1.95,-s,.14,.56,.14,colors[i])
          g.box(px,y+2.25,-s,.145,.075,.145,white)
        }
      }
    }
    for(const lip of world.jumps){
      if(lip.s<start||lip.s>=start+600)continue
      for(const side of [-1,1]){
        const x=lip.x+side*6.7,s=lip.s-6,y=world.height(x,s),z=-s
        g.box(x,y+.85,z,.095,3.9,.095,iron)
        g.box(x,y+.45,z,.115,.62,.115,orange)
        g.box(x,y+2.1,z,.13,1.6,.13,orange)
        const q=x+.7*side
        g.box(q,y+2.1,z,1.48,1.28,.062,orange)
        for(const dx of [-1,1])g.box(q+dx*.21,y+2.13,z+.046,.67,.16,.03,white,0,-dx*.73)
      }
    }
    sections.push({start,mesh:install(g)})
  }
  function update(s){
    for(const item of sections)item.mesh.visible=item.start<s+550&&item.start+600>s-300
  }
  return {obstacles,update}
}
