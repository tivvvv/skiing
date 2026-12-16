import {lightCeiling} from './sunpath.js'
import {hamlets} from './hamlets.js'

export const width=1025,height=897
export function altitude(dem,i){return (dem[i*4]+256*dem[i*4+1])*.25}

// Only derived pixels cross back from the worker. The renderer keeps its
// own elevation raster for mesh construction and the horizon sampler.
export function horizonMaps(dem){
  // Precompute relief normals including sub-grid ambient shade. Keep the
  // original sample density in the material even if the mesh is coarser.
  const rgba=new Uint8Array(width*height*4)
  for(let j=0;j<height;j++){
    for(let i=0;i<width;i++){
      const c=j*width+i, z=altitude(dem,c)
      const x=altitude(dem,c+(i>0?-1:0))-altitude(dem,c+(i<width-1?1:0))
      const y=altitude(dem,c+(j<height-1?width:0))-altitude(dem,c-(j>0?width:0))
      const length=Math.hypot(x,50,y)
      let valley=0
      if(i>12&&i<width-12&&j>12&&j<height-12){
        for(const d of [3,12]){
          const sum=altitude(dem,c-d)+altitude(dem,c+d)+altitude(dem,c-d*width)+altitude(dem,c+d*width)
          valley+=(sum*.25-z)/d
        }
      }
      rgba.set([128+127*x/length,127.5+6375/length,128+127*y/length,
        Math.max(15,Math.min(255,185-valley*7))],4*c)
    }
  }
  return {relief:rgba,ceiling:lightCeiling(dem,width,height,25),hamlets:hamlets().data}
}
