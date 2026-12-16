import assert from 'node:assert/strict'
import test from 'node:test'
import {configureDisplay,panelEdge} from '../src/display.js'
import {savePng} from '../src/capture.js'

function device({viewport=[8192,8192],limit=8192,actual}={}){
  const sizes=[]
  const gl={
    MAX_VIEWPORT_DIMS:1,MAX_RENDERBUFFER_SIZE:2,
    getParameter(key){return key===this.MAX_VIEWPORT_DIMS?viewport:limit},
    isContextLost(){return false}
  }
  return {
    sizes,getContext:()=>gl,
    setDrawingBufferSize(width,height,ratio){
      sizes.push([width,height,ratio])
      const [w,h]=actual??[width*ratio,height*ratio]
      gl.drawingBufferWidth=w
      gl.drawingBufferHeight=h
    }
  }
}

test('a capable device allocates one 4K frame even with larger hardware limits',()=>{
  for(const limit of [3840,4096,16384]){
    const renderer=device({limit})
    configureDisplay(renderer)
    assert.deepEqual(renderer.sizes,[[3840,2160,1]])
  }
})

test('insufficient viewport or renderbuffer limits stop setup without a smaller allocation',()=>{
  for(const caps of [{limit:3839},{viewport:[3839,4096]},{viewport:[4096,2159]}]){
    const renderer=device(caps)
    assert.throws(()=>configureDisplay(renderer),/4K/)
    assert.deepEqual(renderer.sizes,[])
  }
})

test('silent driver downscaling prevents launch and capture',async()=>{
  for(const actual of [[1920,1080],[3839,2160],[3840,2159],[0,0]]){
    const renderer=device({actual})
    assert.throws(()=>configureDisplay(renderer),/4K/)
    await assert.rejects(savePng(renderer,'test',()=>assert.fail('unexpected draw')),/4K/)
    assert.deepEqual(renderer.sizes,[[3840,2160,1]])
  }
  const renderer=device()
  configureDisplay(renderer)
  await assert.rejects(savePng(renderer,'test',()=>({width:1920,height:1080})),/4K/)
  assert.deepEqual(renderer.sizes,[[3840,2160,1]])
})

test('score panels use the actual picture bounds excluding horizontal or vertical margins',()=>{
  const wide={left:160,top:0,width:1280,height:720}
  const tall={left:0,top:120,width:384,height:216}
  assert.deepEqual(panelEdge(wide,{left:1120,top:0}),{left:2880,top:0})
  assert.deepEqual(panelEdge(tall,{left:-10,top:282}),{left:0,top:1620})
  assert.deepEqual(panelEdge(tall,{left:0,top:420}),{left:0,top:2160})
})
