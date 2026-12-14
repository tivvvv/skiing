// A time window, not a frame count. Keep one sample at or before the
// start so even the first slow-motion frame has two interpolation keys.
export function createHistory(seconds=8){
  const spare=[]
  let frames=new Array(256),head=0,length=0
  const slot=i=>(head+i)%frames.length
  const time=i=>frames[slot(i)].t
  const at=i=>frames[slot(i)].value
  function release(){
    spare.push(frames[head])
    frames[head]=null
    head=slot(1)
    length--
  }
  function clear(){
    while(length)release()
    head=0
  }
  function add(t,allocate){
    if(length&&t<time(length-1))clear()
    if(length&&t===time(length-1))return at(length-1)
    while(length>1&&time(1)<=t-seconds)release()
    if(length===frames.length){
      const grown=new Array(2*length)
      for(let i=0;i<length;i++)grown[i]=frames[slot(i)]
      frames=grown
      head=0
    }
    const index=slot(length++)
    const frame=spare.pop()??{value:allocate()}
    frames[index]=frame
    frame.t=t
    return frame.value
  }
  function find(t){
    if(!length)return -1
    let lo=0,hi=length
    while(hi-lo>1){
      const mid=(hi+lo)>>1
      if(time(mid)>t)hi=mid
      else lo=mid
    }
    return lo
  }
  return {add,find,time,at,clear,get length(){return length}}
}
