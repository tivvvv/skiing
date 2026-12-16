import {BufferAttribute,BufferGeometry,Sphere,Vector3} from 'three'
import {slopeGeometry} from './slopegeometry.js'

// Keep the opening window identical to the terrain stream. Each dense
// strip is built against its actual distant neighbour in the same job.
export const ahead=15,behind=7

export function openingStrips(world,indices){
  const generate=slopeGeometry(world)
  const strips=[]
  function make(index,dense,coarse){
    const rows=generate(index,dense,coarse)
    let result
    do{result=rows.next()}while(!result.done)
    const geometry=result.value,attributes={}
    for(const [name,a] of Object.entries(geometry.attributes)){
      attributes[name]={array:a.array,itemSize:a.itemSize,normalized:a.normalized}
    }
    geometry.computeBoundingSphere()
    const {center,radius}=geometry.boundingSphere
    strips.push({index,dense,attributes,indices:geometry.index.array,center:center.toArray(),radius})
    return geometry
  }
  for(const i of indices){
    const coarse=make(i,false)
    if(Math.abs(i)<=1)make(i,true,coarse)
  }
  return strips
}

export function restoreStrip(strip){
  const geometry=new BufferGeometry()
  geometry.setIndex(new BufferAttribute(strip.indices,1))
  for(const [name,a] of Object.entries(strip.attributes)){
    geometry.setAttribute(name,new BufferAttribute(a.array,a.itemSize,a.normalized))
  }
  geometry.boundingSphere=new Sphere(new Vector3().fromArray(strip.center),strip.radius)
  return geometry
}
