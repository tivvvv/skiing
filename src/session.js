// A page load draws one of four equally sized ranges. Route changes,
// restarts and replays all share this value, outside the saved options.
export function sessionSettings(saved){
  const weather=crypto.getRandomValues(new Uint8Array(1))[0]>>>6
  const {board=false,on=true,assist=true,cam=0,q=0}=saved??{}
  return {weather,cfg:{board,on,assist,cam,q}}
}
