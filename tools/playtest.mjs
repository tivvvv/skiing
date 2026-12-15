// Run npm run build first. Use node tools/playtest.mjs [--quick] [--out .cache/playtest].
// --quick skips the full descent. --route 01 through 04 chooses a descent.
// --weather 0 through 3 sets the initial sky on each page load. Restarts
// still draw a different sky in the game.
// --powder is a shortcut for --route 04.
// --file selects another offline build.
// Playwright is optional. Set PLAYWRIGHT_MODULE to a local Playwright package
// directory or its entry file to use a copy installed outside the project.
import assert from 'node:assert/strict'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'

const {values:args}=parseArgs({options:{
  quick:{type:'boolean'},powder:{type:'boolean'},route:{type:'string'},weather:{type:'string'},out:{type:'string'},file:{type:'string'}
}})
const route=Number(args.route??(args.powder?4:2))
assert.ok([1,2,3,4].includes(route)&&(!args.powder||route===4),'Use --route 01 to 04 or --powder')
const powder=route===4
const conditions=['晴空','晚霞','飘雪','极光']
const fixedWeather=args.weather===undefined?null:Number(args.weather)
assert.ok(fixedWeather===null||Number.isInteger(fixedWeather)&&conditions[fixedWeather],'Use --weather 0 to 3')
const root=fileURLToPath(new URL('../',import.meta.url))
const url=pathToFileURL(resolve(root,args.file||'index.html')).href
const out=resolve(root,args.out||'.cache/playtest/'+Date.now())
const modulePath=process.env.PLAYWRIGHT_MODULE
const pw=modulePath
  ? await import(pathToFileURL(createRequire(import.meta.url).resolve(resolve(modulePath))))
  : await import('playwright')
const {chromium}=pw.default??pw
const report={url,quick:!!args.quick,fixedWeather,metrics:{},courses:[],screenshots:[],warnings:[],errors:[]}
await mkdir(out,{recursive:true})
console.log('Writing screenshots and report to',out)

// Only launch Playwright's own temporary browser and disposable contexts.
// No user profile, browser channel, login or game-specific debug API is used.
const browser=await chromium.launch({
  headless:true,
  args:process.platform==='darwin'?['--enable-gpu','--use-angle=metal']:[]
})
report.chromium=browser.version()

async function session(label,exercise){
  const touch=label==='touch'
  const viewport=touch?{width:844,height:390}:{width:1440,height:860}
  const deviceScaleFactor=touch?3:1
  const context=await browser.newContext({
    offline:true,serviceWorkers:'block',viewport,hasTouch:touch,isMobile:touch,deviceScaleFactor
  })
  const page=await context.newPage()
  if(fixedWeather!==null)await page.addInitScript(index=>{
    const random=crypto.getRandomValues.bind(crypto)
    let initial=true
    crypto.getRandomValues=bytes=>{
      if(initial&&bytes instanceof Uint8Array&&bytes.length===1){
        initial=false
        return bytes.fill(index*64)
      }
      return random(bytes)
    }
  },fixedWeather)
  page.setDefaultTimeout(15000)
  const fail=msg=>report.errors.push(label+' '+msg)
  page.on('pageerror',e=>fail(e.stack||e.message))
  page.on('crash',()=>fail('renderer crashed'))
  page.on('request',r=>{if(/^https?:/.test(r.url()))fail('unexpected network request '+r.url())})
  page.on('console',m=>{
    const line=m.text().slice(0,2000)
    if(m.type()==='error'||/GL_(INVALID|OUT_OF_MEMORY)|WebGL.*(error|context lost)|shader.*failed/i.test(line))fail(line)
    else if(m.type()==='warning'&&report.warnings.length<20)report.warnings.push(line)
  })
  await page.addInitScript(()=>{
    document.addEventListener('webglcontextlost',()=>console.error('WebGL context lost'),true)
  })
  const item=id=>page.locator('#'+id)
  const text=id=>item(id).textContent()
  const activate=id=>touch?item(id).tap():item(id).click()
  const skies=[]
  const mode=async(name,change)=>{
    await page.locator('body[data-mode="'+name+'"]').waitFor({state:'attached'})
    if(['menu','settings','pause'].includes(name))assert.equal(await item('quality').count(),0)
    const sky=await text('weather')
    if(change==='load'||change==='restart'){
      assert.ok(conditions.includes(sky))
      if(change==='restart')assert.notEqual(sky,skies.at(-1),'restart kept the previous weather')
      else if(fixedWeather!==null)assert.equal(sky,conditions[fixedWeather])
      skies.push(sky)
    }else assert.equal(sky,skies.at(-1),'unexpected weather change in '+name)
  }
  const checkBuffer=async name=>{
    const {size,expected,error}=await item('view').evaluate(c=>{
      const gl=c.getContext('webgl2'),ratio=Math.min(devicePixelRatio,2.25)
      return {size:[gl.drawingBufferWidth,gl.drawingBufferHeight],
        expected:[Math.floor(innerWidth*ratio),Math.floor(innerHeight*ratio)],error:gl.getError()}
    })
    assert.equal(error,0,name+' WebGL error '+error)
    assert.deepEqual(size,expected,name+' drawing buffer')
  }
  const ready=async()=>{
    await item('loading').waitFor({state:'hidden',timeout:45000})
    await mode('menu','load')
    await item('start').waitFor()
    await checkBuffer('menu')
    assert.equal(await item('weather').evaluate(el=>el.tabIndex),-1)
    assert.equal(await item('skySelect').count(),0)
  }
  const shot=async name=>{
    // Menu updates change the DOM immediately, while the canvas and CSS
    // transitions finish on later frames. Capture the same state in both.
    await page.evaluate(async()=>{
      const next=()=>new Promise(resolve=>requestAnimationFrame(resolve))
      await next()
      if(document.body.dataset.mode==='menu'){
        const motions=document.querySelector('.toolbar').getAnimations({subtree:true})
        await Promise.allSettled(motions.filter(a=>a instanceof CSSTransition).map(a=>a.finished))
      }
      await next()
    })
    const path=label+'-'+name+'.jpg'
    await page.screenshot({path:resolve(out,path),quality:94})
    report.screenshots.push(path)
    assert.equal(await text('weather'),skies.at(-1))
    await checkBuffer(path)
    assert.deepEqual(report.errors,[])
  }
  const waitText=(id,value)=>page.waitForFunction(([id,value])=>
    document.getElementById(id).textContent===value,[id,value])
  try {
    const start=performance.now()
    await page.goto(url)
    await ready()
    const loadMs=Math.round(performance.now()-start)
    const renderer=await item('view').evaluate(c=>{
      const gl=c.getContext('webgl2')
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)
    })
    report.metrics[label]={viewport,deviceScaleFactor,loadMs,renderer,skies}
    await exercise({page,item,mode,text,waitText,shot,ready,activate})
    assert.deepEqual(report.errors,[])
  }catch(error){
    await page.screenshot({path:resolve(out,label+'-failure.jpg'),quality:94,timeout:4000}).catch(()=>{})
    throw error
  }finally{
    await context.close()
  }
}

// Actual callback intervals, measured separately from screenshot capture.
// These describe the browser on this machine, not a device performance target.
async function measureFrames(page){
  return page.evaluate(async()=>{
    const gaps=[]
    const next=()=>new Promise(resolve=>requestAnimationFrame(resolve))
    let last=await next()
    for(let i=0;i<90;i++){
      const now=await next()
      gaps.push(now-last)
      last=now
    }
    const avg=gaps.reduce((a,b)=>a+b,0)/gaps.length
    gaps.sort((a,b)=>a-b)
    const canvas=document.getElementById('view')
    return {frames:gaps.length,buffer:[canvas.width,canvas.height],rafHz:Math.round(1000/avg),
      medianMs:+gaps[45].toFixed(2),p95Ms:+gaps[85].toFixed(2),maxMs:+gaps.at(-1).toFixed(2)}
  })
}

async function desktop({page,item,mode,text,waitText,shot,ready,activate}){
  const keyboard=page.keyboard
  const press=key=>keyboard.press(key)
  const selected=id=>item(id).evaluate(s=>s.selectedIndex)
  const select=(id,index)=>item(id).selectOption({index})
  const pressed=id=>item(id).getAttribute('aria-pressed')
  const progress=()=>item('bar').evaluate(el=>parseFloat(el.style.width))
  const waitProgress=(percent,timeout=15000)=>page.waitForFunction(p=>
    parseFloat(document.getElementById('bar').style.width)>=p,percent,{timeout})
  assert.equal(await pressed('skis'),'true')
  await page.locator('.keys.keyboard-tips span').filter({hasText:/^Z切换视角$/}).waitFor()
  await shot('menu')
  // Discover routes by cycling the real menu until the initial route returns.
  const courses=report.courses
  const first=await text('name')
  do{
    const name=await text('name')
    assert.ok(name&&!courses.includes(name)&&courses.length<20,'invalid route cycle')
    courses.push(name)
    assert.equal(Number(await text('index')),courses.length)
    assert.ok(parseFloat(await text('length'))>0)
    if(courses.length===1)await press('ArrowRight')
    else await activate('next')
    await shot('route-'+await text('index'))
  }while(await text('name')!==first)
  assert.equal(Number(await text('total')),courses.length)
  assert.ok(courses.length>=4)
  await activate('prev')
  assert.equal(await text('name'),courses.at(-1))
  await activate('start')
  await mode('run')
  await keyboard.down('Shift')
  await waitProgress(.2)
  assert.match(await text('gate'),/刻滑/)
  await page.waitForFunction(()=>document.getElementById('snow').textContent.includes('后压'))
  await shot('freeride')
  await keyboard.up('Shift')
  await press('Escape')
  await activate('home')
  await mode('menu')
  await press('d')
  assert.equal(await text('name'),first)

  await activate('board')
  assert.equal(await pressed('board'),'true')
  await shot('sky-'+conditions.indexOf(await text('weather')))
  await activate('settings')
  await mode('settings')
  await select('camSelect',1)
  await item('assist').uncheck()
  await item('soundToggle').uncheck()
  await activate('continue')
  const savedOptions=async()=>{
    const cfg=await page.evaluate(()=>JSON.parse(localStorage.getItem('alpenglow-options-v1')))
    assert.ok(!('weather' in cfg)&&!('q' in cfg))
    return cfg
  }
  // A legacy save requested low resolution and stored the sky. With
  // --weather the old value deliberately conflicts with the next draw.
  const stored=await savedOptions()
  const oldSky=(conditions.indexOf(await text('weather'))+1)%conditions.length
  await page.evaluate(cfg=>{
    localStorage.setItem('alpenglow-options-v1',JSON.stringify(cfg))
  },{...stored,q:1,weather:oldSky})
  await page.reload()
  await ready()
  assert.equal(await pressed('board'),'true')
  assert.equal(await pressed('audio'),'false')
  await activate('settings')
  await mode('settings')
  assert.equal(await selected('camSelect'),1)
  assert.equal(await item('assist').isChecked(),false)
  await item('assist').check()
  await select('camSelect',0)
  await savedOptions()
  await shot('settings')
  await activate('continue')
  await press('m')
  assert.equal(await pressed('audio'),'true')

  await press('Space')
  await mode('run')
  await keyboard.down('w')
  await waitText('snow','收身')
  await waitProgress(.25)
  report.metrics.desktop.run=await measureFrames(page)
  await shot('follow')
  await keyboard.down('d')
  await page.waitForTimeout(320)
  await shot('carve')
  await keyboard.up('d')
  await keyboard.up('w')
  await press('r')
  await waitText('notice','已回到雪道')
  await mode('run')
  await press('Space')
  await waitText('snow','腾空')
  await shot('jump')
  await press('c')
  assert.equal(await selected('camSelect'),0,'C should leave the camera unchanged')
  for(const [index,name] of [[1,'wide'],[2,'first-person'],[0,'follow-again']]){
    if(index===2)await activate('camera')
    else await press('z')
    assert.equal(await selected('camSelect'),index)
    await shot(name)
  }
  await press('h')
  await item('hud').waitFor({state:'hidden'})
  await shot('clean')
  await press('h')
  await item('hud').waitFor()
  await keyboard.down('w')
  await press('v')
  await mode('photo')
  const frozen=await text('time')
  const buffer=()=>item('view').evaluate(c=>[c.width,c.height])
  const original=await buffer()
  await shot('photo')
  await item('film').waitFor()
  await press('Digit5')
  assert.equal(await item('angles').locator('[aria-pressed=true]').textContent(),'环拍')
  await press('p')
  await page.waitForFunction(()=>+document.getElementById('scrub').value>200)
  await press('p')
  const frame=()=>item('scrub').inputValue().then(Number)
  const cursor=await frame()
  assert.ok(cursor<10000)
  await shot('orbit')
  assert.equal(await frame(),cursor)
  await press('Digit6')
  assert.equal(await item('angles').locator('[aria-pressed=true]').textContent(),'航拍')
  const metres=()=>item('zoom').getAttribute('aria-valuetext').then(parseFloat)
  const altitude=await metres()
  assert.ok(altitude>23)
  await press('Minus')
  assert.ok(await metres()>altitude)
  await shot('aerial')
  assert.equal(await frame(),cursor)
  await press('Period')
  assert.ok(await frame()>cursor)
  await press('End')
  assert.equal(await frame(),10000)
  await press('j')
  assert.ok(await frame()<10000)
  await press('t')
  assert.equal(await text('playRate'),'1×')
  await press('Digit2')
  assert.equal(await item('angles').locator('[aria-pressed=true]').textContent(),'迎面')
  const radius=await item('zoom').inputValue()
  await press('Equal')
  assert.ok(+await item('zoom').inputValue()>+radius)
  await activate('aperture')
  await item('depthPreview').waitFor()
  await shot('portrait')
  await activate('gridSwitch')
  const saved=page.waitForEvent('download')
  await activate('capture')
  const file=await saved
  assert.match(file.suggestedFilename(),/^Alpenglow-.+\.png$/)
  const png=await readFile(await file.path())
  assert.equal(png.toString('ascii',1,4),'PNG')
  const size=[png.readUInt32BE(16),png.readUInt32BE(20)]
  assert.ok(size[0]>original[0]&&size[1]>original[1])
  assert.ok(size[0]<=3840&&size[0]*size[1]<=8294400)
  report.metrics.desktop.photo=size
  assert.deepEqual(await buffer(),original)
  assert.equal(await text('time'),frozen)
  await press('Escape')
  await mode('run')
  await waitText('snow','收身')
  await keyboard.up('w')
  await press('Escape')
  await mode('pause')
  const paused=await text('time')
  await shot('pause')
  await page.waitForTimeout(200)
  assert.equal(await text('time'),paused)
  await press('p')
  await mode('run')
  await page.waitForFunction(time=>document.getElementById('time').textContent!==time,paused)
  const distance=await progress()
  await activate('pause')
  await mode('pause')
  await activate('again')
  await mode('run','restart')
  await page.waitForFunction(before=>parseFloat(document.getElementById('bar').style.width)<before,distance)
  await shot('again')
  await press('Escape')
  await activate('home')
  await mode('menu')
  await savedOptions()

  if(args.quick)return
  // Restore the requested preview for the full descent after the restart.
  if(fixedWeather!==null){
    await page.reload()
    await ready()
  }
  const target=['云海之脊','松影谷','冰瀑之巅','霜河雪谷'][route-1]
  assert.ok(courses.includes(target))
  for(let i=0;i<courses.indexOf(target);i++)await activate('next')
  assert.equal(await text('name'),target)
  await activate('skis')
  assert.equal(await pressed('skis'),'true')
  await activate('settings')
  const weather=await text('weather')
  assert.ok(await item('assist').isChecked())
  await activate('continue')
  await activate('start')
  await mode('run')
  const start=performance.now()
  console.log('Running a full descent on',target,weather)
  if(powder){
    await keyboard.down('s')
    await waitText('snow','制动')
    await waitText('speed','0')
    await shot('deep-stop')
    await keyboard.up('s')
  }
  await keyboard.down('w')
  await waitProgress(1,60000)
  await press('z')
  await press('z')
  assert.equal(await selected('camSelect'),2)
  await shot('helmet-skis')
  await press('z')
  assert.equal(await selected('camSelect'),0)
  if(powder){
    await waitProgress(2,60000)
    for(const [k,name] of [['d','right'],['a','left']]){
      await keyboard.down(k)
      await page.waitForTimeout(650)
      await shot('powder-'+name)
      await keyboard.up(k)
      await page.waitForTimeout(550)
    }
    await page.waitForFunction(()=>/刻滑 [1-9]/.test(document.getElementById('gate').textContent))
    await press('Space')
    await waitText('snow','腾空')
    await shot('powder-air')
  }
  if(route===3){
    await waitProgress(5,60000)
    await shot('ice')
    await waitProgress(9,60000)
    await shot('shade')
  }
  await waitProgress(30,180000)
  await shot('midway')
  // Time the fully populated terrain away from screenshot readback
  // and menu interactions.
  await waitProgress(40,180000)
  report.metrics.desktop[powder?'basin':'piste']=await measureFrames(page)
  await waitProgress(70,180000)
  await shot('valley')
  if(powder||route===1){
    await waitProgress(95,180000)
    await shot(powder?'glacier':'clouds')
  }
  await page.locator('body[data-mode="finish"]').waitFor({state:'attached',timeout:180000})
  await keyboard.up('w')
  const result=await item('result').innerText()
  report.finish={course:target,weather,wallMs:Math.round(performance.now()-start),result}
  assert.equal(await progress(),100)
  const finalTime=await text('time')
  assert.match(finalTime,/^\d+:\d\d\.\d\d$/)
  assert.ok(result.includes(finalTime)&&finalTime!=='00:00.00')
  const best=powder?(await text('gate')).replace(/^刻滑 /,''):finalTime
  if(powder){
    assert.match(best,/^[1-9]\d* m$/)
    assert.ok(result.includes('刻滑距离')&&result.includes('最长单弯刻滑')&&result.includes(best))
  }else{
    assert.match(await text('gate'),/^[1-9]\d* \/ [1-9]\d*$/)
    assert.ok(result.includes('穿过旗门')&&result.includes(await text('gate')))
    assert.ok(result.includes('最多连续穿旗')&&result.includes(' 道'))
  }
  await shot('finish')
  await activate('pausePhoto')
  await mode('photo')
  await press('Digit5')
  await press('Home')
  assert.equal(await frame(),0)
  await shot('finish-replay')
  await activate('leavePhoto')
  await mode('finish')
  assert.equal(await item('result').innerText(),result)
  assert.equal(await text('time'),finalTime)
  await activate('continue')
  await mode('run','restart')
  await shot('finish-again')
  await activate('pause')
  await mode('pause')
  await activate('home')
  await mode('menu')
  assert.ok((await text('best')).includes(best))
  await activate('board')
  assert.ok(!(await text('best')).includes(best))
}

async function touch({page,item,mode,waitText,activate,shot}){
  const key=code=>page.locator('[data-key="'+code+'"]')
  await shot('menu')
  await activate('next')
  await activate('start')
  await mode('run')
  await key('Space').tap()
  await waitText('snow','腾空')
  await shot('jump')
  // Playwright's tap releases immediately. Dispatch sustained contact on
  // the same isolated page so steering and accelerating overlap.
  const input=await page.context().newCDPSession(page)
  async function hold(codes,expected){
    const touchPoints=await Promise.all(codes.map(async(code,id)=>{
      const rect=await key(code).boundingBox()
      assert.ok(rect,'touch control not visible '+code)
      return {id,x:rect.x+rect.width/2,y:rect.y+rect.height/2}
    }))
    await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints})
    await waitText('snow',expected)
    assert.equal(await page.locator('[data-key].down').count(),codes.length)
    await shot(codes.length===2?'steer':'brake')
    if(codes.includes('KeyA')){
      const steering=touchPoints[codes.indexOf('KeyA')]
      const right=await key('KeyD').boundingBox()
      const centre=(steering.x+right.x+right.width/2)/2
      const radius=centre-steering.x
      for(const t of [0,.5,1]){
        steering.x=centre+radius*t
        await input.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints})
        // The compositor can coalesce pointermove until the next frame.
        await page.waitForFunction(t=>{
          const axis=document.querySelector('.steer').style.getPropertyValue('--steer')
          return Math.abs(t-Number(axis))<.13
        },t,{timeout:3000})
        assert.equal(await page.locator('[data-key=KeyW].down').count(),1)
      }
      assert.equal(await page.locator('[data-key=KeyD].down').count(),1)
      assert.equal(await page.locator('[data-key=KeyA].down').count(),0)
      await shot('switch')
    }
    await input.send('Input.dispatchTouchEvent',{type:codes.length===2?'touchCancel':'touchEnd',touchPoints:[]})
    await page.locator('[data-key].down').first().waitFor({state:'detached'})
  }
  await hold(['KeyW','KeyA'],'收身')
  await hold(['KeyS'],'制动')
  await activate('camera')
  assert.equal(await item('camSelect').evaluate(s=>s.selectedIndex),1)
  await activate('camera')
  assert.equal(await item('camSelect').evaluate(s=>s.selectedIndex),2)
  await shot('helmet')
  await activate('pause')
  await mode('pause')
  await shot('pause')
  await activate('pausePhoto')
  await mode('photo')
  await activate('playback')
  await page.waitForFunction(()=>+document.getElementById('scrub').value>300)
  await activate('playback')
  await activate('playRate')
  await activate('scrub')
  assert.ok(Math.abs(+await item('scrub').inputValue()-5000)<450)
  await activate('farther')
  const before=await item('zoom').inputValue()
  for(const span of [52,95,130]){
    const touchPoints=[-1,1].map((side,id)=>({id,x:422+side*span,y:174}))
    await input.send('Input.dispatchTouchEvent',{type:span===52?'touchStart':'touchMove',touchPoints})
  }
  await page.waitForFunction(before=>+document.getElementById('zoom').value>+before+20,before)
  await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await input.detach()
  await item('angles').locator('button').last().tap()
  assert.equal(await item('angles').locator('[aria-pressed=true]').textContent(),'航拍')
  await shot('photo')
  await activate('leavePhoto')
  await mode('pause')
  await activate('recover')
  await mode('run')
  await waitText('notice','已回到雪道')
  report.metrics.touch.run=await measureFrames(page)
  await activate('pause')
  await activate('home')
  await mode('menu')
}

// Exercise the public Gamepad API via a simulated device in a separate
// context. No access to game variables or a real controller is required.
async function controller({page,item,mode,text,shot,waitText}){
  await page.evaluate(()=>{
    const device={mapping:'standard',id:'simulated',index:0,connected:true,axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({value:0,pressed:false}))}
    Object.defineProperty(navigator,'getGamepads',{value:()=>device.connected?[device]:[]})
  })
  const hold=(keys=[],x=0)=>page.evaluate(async([keys,x])=>{
    const device=navigator.getGamepads()[0]
    device.axes[0]=x
    device.buttons.forEach((b,i)=>{b.pressed=keys.includes(i);b.value=+b.pressed})
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  },[keys,x])
  const tap=async key=>{await hold([key]);await hold()}
  await page.locator('body.gamepad .keys.pad-tips span').filter({hasText:/^Y切换视角$/}).waitFor()
  await hold([],-.75)
  await waitText('name','霜河雪谷')
  await hold()
  await tap(2)
  assert.equal(await item('board').getAttribute('aria-pressed'),'true')
  const weather=await text('weather')
  await tap(3)
  assert.equal(await text('weather'),weather)
  await shot('menu')
  await tap(0)
  await mode('run')
  await hold([4])
  await page.waitForFunction(()=>document.getElementById('snow').textContent.includes('后压'))
  await hold([7])
  await page.waitForTimeout(2400)
  await hold([7],.61)
  await page.waitForTimeout(590)
  await shot('turn')
  await hold([7],-.72)
  await page.waitForTimeout(760)
  await shot('switch')
  await tap(0)
  await waitText('snow','腾空')
  await tap(3)
  assert.equal(await item('camSelect').evaluate(s=>s.selectedIndex),1)
  await tap(1)
  await item('hud').waitFor({state:'hidden'})
  await tap(1)
  await item('hud').waitFor()
  await tap(5)
  await mode('photo')
  await tap(4)
  await page.waitForFunction(()=>+document.getElementById('scrub').value>200)
  await tap(4)
  await tap(11)
  assert.equal(await text('playRate'),'1×')
  for(let i=0;i<5;i++)await tap(3)
  assert.equal(await item('angles').locator('[aria-pressed=true]').textContent(),'航拍')
  const initialZoom=+await item('zoom').inputValue()
  await hold([7,12],.65)
  assert.ok(+await item('zoom').inputValue()>initialZoom)
  await shot('photo')
  await tap(3)
  assert.equal(await item('angles').locator('[aria-pressed=true]').textContent(),'侧拍')
  await tap(1)
  await mode('run')
  await tap(9)
  await mode('pause')
  await shot('pause')
  await tap(0)
  await mode('run')
  await tap(9)
  await mode('pause')
  await tap(2)
  await mode('run','restart')
  await shot('again')
  await hold([6])
  await waitText('snow','制动')
  await page.evaluate(()=>{navigator.getGamepads()[0].connected=false})
  await mode('pause')
  await waitText('modalTitle','手柄已断开')
  await page.keyboard.press('p')
  await mode('run')
  await page.keyboard.press('r')
  await waitText('notice','已回到雪道')
  await mode('run')
}

try{
  await session('desktop',desktop)
  await session('touch',touch)
  await session('pad',controller)
  report.ok=true
}catch(error){
  report.ok=false
  report.errors.push(error.stack||String(error))
  process.exitCode=1
}finally{
  await browser.close()
  const json=JSON.stringify(report,null,2)
  await writeFile(resolve(out,'report.json'),json+'\n')
  console.log(json)
}
