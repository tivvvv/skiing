import {course} from './world.js'
import {openingStrips} from './opening.js'
import {forestLayout} from './forest.js'
import {canopyCover} from './canopy.js'
import {valleyCover} from './valleyshade.js'
import {snowRelief} from './snowrelief.js'
import {glacierRelief} from './glacier.js'
import {horizonMaps} from './horizon.js'
import {riderFabric} from './rider.js'

function prepare({job,index,indices,dem}){
  if(job==='horizon')return horizonMaps(dem)
  if(job==='fabric')return riderFabric(!!index)
  if(job==='snow')return snowRelief()
  if(job==='ice')return glacierRelief()
  const world=course(index)
  if(job==='canopy')return canopyCover(world,forestLayout(world).obstacles)
  if(job==='valley')return valleyCover(world).data
  return openingStrips(world,indices)
}

// Several strips in a batch can share a topology. Transfer each backing
// buffer exactly once and leave the main thread with no copies to make.
function collect(value,buffers){
  if(ArrayBuffer.isView(value))buffers.add(value.buffer)
  else if(value&&typeof value==='object')for(const child of Object.values(value))collect(child,buffers)
}
self.onmessage=({data})=>{
  const result=prepare(data),buffers=new Set()
  collect(result,buffers)
  self.postMessage(result,[...buffers])
}
