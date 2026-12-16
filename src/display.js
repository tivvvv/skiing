// The CSS box can change size. The scene, photo preview and both PNG
// exports share a single 16:9 pixel grid, independent of device density.
export const frameWidth=3840,frameHeight=2160
const unsupported='无法以 4K (3840 x 2160) 渲染. 请使用支持 4K 的设备并开启浏览器硬件加速.'

export function checkFrame(gl){
  // A browser may silently allocate less than the requested canvas size.
  if(gl.drawingBufferWidth!==frameWidth||gl.drawingBufferHeight!==frameHeight){
    throw new Error(unsupported)
  }
}

export function configureDisplay(renderer){
  const gl=renderer.getContext()
  const [width,height]=gl.getParameter(gl.MAX_VIEWPORT_DIMS)
  if(width<frameWidth||height<frameHeight||gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)<frameWidth){
    throw new Error(unsupported)
  }
  renderer.setDrawingBufferSize(frameWidth,frameHeight,1)
  checkFrame(gl)
}

// The score panel is positioned in CSS pixels. Project its visible edge
// into the frame, excluding any margins around the picture.
export function panelEdge(view,panel){
  const x=(panel.left-view.left)/view.width
  const y=(panel.top-view.top)/view.height
  return {
    left:Math.max(0,Math.min(1,x))*frameWidth,
    top:Math.max(0,Math.min(1,y))*frameHeight
  }
}
