// The first run uses the menu preview. Weather never enters saved options.
export function sessionSettings(saved){
  const weather=crypto.getRandomValues(new Uint8Array(1))[0]>>>6
  const {board=false,on=true,assist=true,cam=0}=saved??{}
  return {weather,cfg:{board,on,assist,cam}}
}

export function nextWeather(current){
  // Reject the extra byte so each of the three other skies has 85 outcomes.
  const byte=new Uint8Array(1)
  do{crypto.getRandomValues(byte)}while(byte[0]===255)
  return (current+1+byte[0]%3)%4
}
