import dem from '../assets/massif.bin'
import {ahead,behind} from './opening.js'
import {installFabric} from './rider.js'
import {installHorizon} from './massif.js'
import {installRelief} from './alpine.js'
import {installValley} from './valleyshade.js'

// Inline the worker in the standalone game. Browsers that disallow blob
// workers can still generate all the same assets on the main thread.
export function prepareCourses(courses){
  const workers=[],queue=[]
  const assets=courses.map(()=>({strips:[]}))
  const jobs=courses.map(()=>[])
  const add=(job,index,accept,params)=>{
    const route=job==='fabric'?0:index
    jobs[route].push(new Promise(resolve=>{
      queue.push({data:{job,index,...params},accept,resolve})
    }))
  }
  add('horizon',0,installHorizon,{dem})
  add('fabric',0,pixels=>installFabric(false,pixels))
  add('fabric',1,pixels=>installFabric(true,pixels))
  add('snow',0,map=>installRelief(map,false))
  for(const world of courses){
    const i=world.index,asset=assets[i]
    if(i===1){
      add('valley',i,data=>installValley(world,data))
      add('ice',i,map=>installRelief(map,true))
    }
    add('canopy',i,map=>{asset.cover=map})
    const batches=[[-1],[0],[1]]
    for(let j=-behind;j<=ahead;j++)if(Math.abs(j)>1)batches[Math.abs(j)%3].push(j)
    for(const indices of batches)add('strips',i,rows=>asset.strips.push(...rows),{indices})
  }
  let url
  function run(){
    return new Promise((resolve,reject)=>{
      const worker=new Worker(url)
      workers.push(worker)
      worker.onerror=e=>{e.preventDefault();reject(e)}
      worker.onmessageerror=reject
      function next(){
        const item=queue.shift()
        if(!item){resolve();return}
        worker.onmessage=({data})=>{
          try{item.accept(data);item.resolve();next()}catch(error){reject(error)}
        }
        worker.postMessage(item.data)
      }
      next()
    })
  }
  async function start(){
    try{
      url=URL.createObjectURL(new Blob([PREPARE_WORKER],{type:'text/javascript'}))
      const count=Math.min(6,Math.max(1,(navigator.hardwareConcurrency||4)-1))
      await Promise.all(Array.from({length:count},run))
    }catch{
      // Unfinished strips and textures are computed on demand.
    }finally{
      for(const worker of workers)worker.terminate()
      if(url)URL.revokeObjectURL(url)
    }
  }
  const complete=start()
  return jobs.map((work,i)=>Promise.race([complete,Promise.all(work)]).then(()=>assets[i]))
}
