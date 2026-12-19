// Keep a bounded gallery outside the frequently updated progress record.
// An entry that overflows browser storage remains visible for this visit.
const prefix='alpenglow-photo-v1-'
const limit=96000
function valid(photo){
  return photo&&Number.isInteger(photo.score)&&photo.score>=1&&photo.score<=3&&
    Number.isInteger(photo.weather)&&photo.weather>=0&&photo.weather<=3&&
    Number.isInteger(photo.altitude)&&Math.abs(photo.altitude)<9999&&
    typeof photo.image==='string'&&photo.image.length<=limit&&
    /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(photo.image)
}

export function photobook(world,storage){
  const sites=new Set([...world.places,...world.habitats].map(site=>site.id))
  const album={}
  for(const id of sites){
    try{
      const raw=(storage??localStorage).getItem(prefix+id)
      if(!raw||raw.length>limit+128)continue
      const item=JSON.parse(raw)
      if(valid(item))album[id]=item
    }catch{}
  }
  function keep(id,photo){
    if(!sites.has(id)||!valid(photo))return 'invalid'
    if(album[id]?.score>photo.score)return 'kept'
    const result=album[id]?'replaced':'added'
    album[id]=photo
    try{
      const store=storage??localStorage
      store.setItem(prefix+id,JSON.stringify(photo))
    }catch{return 'session'}
    return result
  }
  const complete=()=>Object.keys(album).length===sites.size
  return {album,complete,keep}
}

// The shutter exports the original 4K frame. Only small gallery previews
// are compressed, one per location, even when photographing a burst.
export function thumbnail(source){
  const canvas=document.createElement('canvas')
  canvas.width=640;canvas.height=360
  const ctx=canvas.getContext('2d',{alpha:false})
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(source,0,0,canvas.width,canvas.height)
  for(const quality of [.86,.73,.56,.39]){
    const data=canvas.toDataURL('image/jpeg',quality)
    if(data.length<=limit)return data
  }
  return null
}
