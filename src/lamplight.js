import * as T from 'three'

// One intensity map for the entire piste. The snow shader samples it in
// world space, so the light follows terrain LOD, ski tracks and fresh snow.
// Its rows align with the canopy map. Half-metre columns resolve the windows.
export function lamplight(scene,world,owner){
  const width=384,height=world.length+384
  if(!scene.userData.lamplight){
    const map=new T.DataTexture(new Uint8Array(width*height),width,height,T.RedFormat)
    map.magFilter=T.LinearFilter
    map.minFilter=T.LinearMipmapLinearFilter
    map.generateMipmaps=true
    scene.userData.lamplight=map
    owner.addEventListener('dispose',function release(){
      owner.removeEventListener('dispose',release)
      map.dispose()
      delete scene.userData.lamplight
    })
  }
  const map=scene.userData.lamplight,{data}=map.image
  map.needsUpdate=true
  return function pool(x,s,rx,rs,power,mask){
    const u=width*.5+2*x-.5,v=s+96-.5
    const right=Math.min(width-1,u+2*rx),end=Math.min(height-1,v+rs)
    for(let j=Math.max(0,Math.ceil(v-rs));j<=end;j++){
      const y2=((j-v)/rs)**2
      for(let i=Math.max(0,Math.ceil(u-2*rx));i<=right;i++){
        const d=y2+((i-u)/(2*rx))**2
        if(d>=1)continue
        const k=j*width+i,light=mask?power*mask((i-u)*.5,j-v):power
        data[k]=Math.min(255,data[k]+Math.round(255*light*(1-d)**2/(1+2*d)))
      }
    }
  }
}

// Match the ground texture's bilinear filtering on the snow banks that
// skirt each house. These samples become part of the static mesh.
export function lampAt(map,x,s){
  if(!map)return 0
  const {width,height,data}=map.image
  const u=width*.5+2*x-.5,v=s+96-.5
  const i=Math.floor(u),j=Math.floor(v),k=i+j*width
  if(!(i>=0&&j>=0&&i+1<width&&j+1<height))return 0
  const a=u-i,b=v-j
  const near=data[k]*(1-a)+data[k+1]*a
  const far=data[k+width]*(1-a)+data[k+width+1]*a
  return (near*(1-b)+far*b)/255
}

// Read the current weather at uniform upload, after the sky has updated.
export function nightLight(scene){
  return {get value(){return scene.userData.weather===3?1:0}}
}
