// Aim the directional lights and their shadows at the visible solar and lunar discs.
// The length keeps the origin inside the directional shadow frustum.
export const evening=[-35.5,16.5,-92],moon=[36,18,-97]
export const solarRadius=.0117
const direction=key=>'normalize(vec3('+key.map(x=>x.toFixed(1)).join(',')+'))'
export const celestial=`
  const vec3 amberKey=${direction(evening)};
  const vec3 polarKey=${direction(moon)};
`

// Carry the highest intervening peak along each light ray. A column holds
// the altitude at which direct light first reaches the air above that site.
// Store two altitudes in quarter metres, as in the source elevation model.
export function lightCeiling(terrain,width,height,spacing){
  const data=new Uint8Array(width*height*4)
  // Both lights shine from downhill, within 45 degrees of the -Z axis.
  // Visit the nearer row in the order that preserves both upstream taps.
  function cast([x,y,z],channel){
    const step=x/-z,side=Math.sign(step),s=Math.abs(step),drop=spacing*y/-z
    const strip=new Float32Array(width)
    for(let j=height-1;j>=0;j--){
      for(let col=0;col<width;col++){
        const i=side>0?col:width-1-col
        const k=(j*width+i)*4
        const elevation=.25*(terrain[k]+256*terrain[k+1])
        const rise=(strip[i+side]??strip[i])-strip[i]
        const ceiling=Math.max(elevation,strip[i]+rise*s-drop)
        strip[i]=ceiling
        const encoded=Math.round(ceiling*4)
        data[k+channel]=encoded&255
        data[k+channel+1]=encoded>>8
      }
    }
  }
  cast(evening,0)
  cast(moon,2)
  return data
}
