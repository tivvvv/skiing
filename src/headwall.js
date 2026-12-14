import {strata} from './basin.js'
import {smooth} from './world.js'

// The original valley ends just behind the start. Reframe a high section
// of the same elevation data on the uphill side of the open bowl. Fold
// its foot below the run, with fluted spurs instead of a vertical skirt.
// Both the surface normals and the light maps use the reshaped samples.
export function headwall(source,stride){
  const width=513,height=385,datum=2450,scale=.9
  const data=new Uint8Array(width*height*4)
  for(let j=0;j<height;j++){
    const y=j+512
    for(let i=0;i<width;i++){
      const x=i+192,k=4*(i+j*width),at=4*(x+y*stride)
      const z=(source[at]+256*source[at+1])*.25
      const rim=smooth(Math.min(i,width-1-i,j)/52)
      const near=smooth((y-722)/174)
      const seam=x+.32*y+4.3*strata(x*.031,y*.037)
      const rib=strata(seam*.064,y*.031)+.5*strata(seam*.147,y*.091)
      const notch=.41-Math.abs(strata(seam*.11,y*.047)+.31*strata(seam*.31,y*.1))
      const spine=.75*rib+.67*notch+.18*strata(x*.235,y*.245)
      const foot=smooth((y-753+near*(9*spine+6*strata(x*.024,y*.017)))/118)
      const shoulder=smooth((Math.abs(x-420)-24)/86)
      const summit=z+1530+480*shoulder+211*spine
      const h=Math.round(4*summit*rim*(1-foot))
      data[k]=h&255
      data[k+1]=h>>8
    }
  }
  // Cast morning light from the left. Interpolate between adjacent
  // rays in the preceding column and store the depth in quarter metres.
  const strip=new Float32Array(height)
  for(let i=0;i<width;i++)for(let j=0;j<height;j++){
    const k=4*(i+j*width),z=(data[k]+256*data[k+1])*.25
    const rise=(strip[j+1]??strip[j])-strip[j]
    const ceiling=Math.max(z,strip[j]+rise*.24/.95-25*.71/.95)
    strip[j]=ceiling
    data[k+2]=Math.min(255,Math.round((ceiling-z)*4))
  }
  return {width,height,data,view:[(453-192)*25,(925-512)*25,datum,scale]}
}
