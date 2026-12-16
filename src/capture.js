import {frameWidth,frameHeight,checkFrame} from './display.js'

// Resolved colour includes the background. Keep even MSAA silhouettes
// opaque before compositing or downloading.
export function opaque(renderer){
  const gl=renderer.getContext()
  const mask=gl.getParameter(gl.COLOR_WRITEMASK)
  try{
    gl.colorMask(false,false,false,true)
    gl.clearBufferfv(gl.COLOR,0,[0,0,0,1])
  }finally{
    gl.colorMask(...mask)
  }
}

// Take the snapshot in the existing 4K buffer. The shutter does not
// resize the canvas or change the render target for the following frame.
export async function savePng(renderer,slug,draw){
  const gl=renderer.getContext()
  checkFrame(gl)
  const image=draw()
  if(gl.isContextLost()||image.width!==frameWidth||image.height!==frameHeight)throw new Error('No 4K frame')
  const file='Alpenglow-'+slug.replaceAll(' ','-')+'-'+Date.now()+'.png'
  const blob=await new Promise(resolve=>image.toBlob(resolve,'image/png'))
  if(!blob)throw new Error('No PNG')
  const link=document.createElement('a')
  link.href=URL.createObjectURL(blob)
  link.download=file
  document.body.append(link)
  try{
    link.click()
  }finally{
    link.remove()
    setTimeout(()=>URL.revokeObjectURL(link.href),60000)
  }
  return frameWidth+' x '+frameHeight
}
