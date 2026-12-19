// Run npm run build first. Use node tools/playtest.mjs [--quick] [--out .cache/playtest].
// --quick skips the full descent. --route 01 (default) or 02 chooses a descent.
// --weather 0 through 3 sets the initial sky on each page load. Restarts
// still draw a different sky in the game.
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
  quick:{type:'boolean'},route:{type:'string'},weather:{type:'string'},out:{type:'string'},file:{type:'string'}
}})
const courses=[
  {name:'云海之脊',level:'中级',length:2.16,gates:19,opponent:'王宇轩',skill:'进阶'},
  {name:'冰瀑之巅',level:'高级',length:2.88,gates:25,opponent:'高润丁',skill:'高手'}
]
const route=Number(args.route??1)
assert.ok(route===1||route===2,'Use --route 01 or 02')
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
  args:['--mute-audio',...(process.platform==='darwin'?['--enable-gpu','--use-angle=metal']:[])]
})
report.chromium=browser.version()

// Validate the WebGL buffer itself. CSS dimensions and screenshot sizes
// alone cannot distinguish a full-resolution scene from an upscaled one.
const frameSize=[3840,2160]
const displays={
  desktop:{viewport:{width:1920,height:1080},deviceScaleFactor:2},
  pad:{viewport:{width:1920,height:1080},deviceScaleFactor:1},
  touch:{viewport:{width:844,height:390},deviceScaleFactor:3},
  limited:{viewport:{width:1280,height:720},deviceScaleFactor:1}
}
async function session(label,exercise){
  const touch=label==='touch'
  const {viewport,deviceScaleFactor}=displays[label]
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
    if(['menu','settings','pause'].includes(name)){
      assert.equal(await item('quality').count(),0)
      assert.equal(await page.locator('button,label,select').filter({hasText:/画质|分辨率/}).count(),0)
    }
    const sky=await text('weather')
    if(change==='load'||change==='restart'){
      assert.ok(conditions.includes(sky))
      if(change==='restart')assert.notEqual(sky,skies.at(-1),'restart kept the previous weather')
      else if(fixedWeather!==null)assert.equal(sky,conditions[fixedWeather])
      skies.push(sky)
    }else assert.equal(sky,skies.at(-1),'unexpected weather change in '+name)
  }
  const checkBuffer=async name=>{
    const {size,canvas,error,width,height,preview}=await item('view').evaluate(c=>{
      const gl=c.getContext('webgl2')
      const {width,height}=c.getBoundingClientRect()
      const photo=document.getElementById('depthPreview')
      return {size:[gl.drawingBufferWidth,gl.drawingBufferHeight],canvas:[c.width,c.height],
        error:gl.getError(),width,height,preview:photo.hidden?null:[photo.width,photo.height]}
    })
    assert.equal(error,0,name+' WebGL error '+error)
    assert.deepEqual(size,frameSize,name+' drawing buffer')
    assert.deepEqual(canvas,frameSize,name+' canvas')
    assert.ok(height>0&&Math.abs(width-height*16/9)<1,name+' distorted scene')
    if(preview)assert.deepEqual(preview,frameSize,name+' photo preview')
  }
  const download=async(id,trigger=()=>activate(id))=>{
    const [file]=await Promise.all([page.waitForEvent('download'),trigger()])
    const finish=id==='saveFinish'
    assert.match(file.suggestedFilename(),finish?/^Alpenglow-.+-Finish-\d+\.png$/:/^Alpenglow-.+\.png$/)
    const png=await readFile(await file.path())
    assert.equal(png.toString('ascii',1,4),'PNG')
    assert.equal(png.toString('ascii',12,16),'IHDR')
    const size=[png.readUInt32BE(16),png.readUInt32BE(20)]
    assert.deepEqual(size,frameSize,id+' PNG')
    if(finish)await writeFile(resolve(out,'finish.png'),png)
    await checkBuffer(id+' restored')
    return size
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
    if(label==='limited'){
      await exercise({page,item})
      assert.deepEqual(report.errors,[])
      return
    }
    const start=performance.now()
    await page.goto(url)
    await ready()
    const loadMs=Math.round(performance.now()-start)
    const renderer=await item('view').evaluate(c=>{
      const gl=c.getContext('webgl2')
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL??gl.RENDERER)
    })
    report.metrics[label]={viewport,deviceScaleFactor,buffer:frameSize,loadMs,renderer,skies}
    await exercise({page,item,mode,text,waitText,shot,ready,activate,checkBuffer,download})
    assert.deepEqual(report.errors,[])
  }catch(error){
    await page.screenshot({path:resolve(out,label+'-failure.jpg'),quality:94,timeout:4000}).catch(()=>{})
    throw error
  }finally{
    await context.close()
  }
}

// Some implementations allocate less than the requested canvas size.
// Exercise that failure in a fresh context, before any game code runs.
async function limited({page,item}){
  await page.addInitScript(()=>{
    const gl=WebGL2RenderingContext.prototype
    const width=Object.getOwnPropertyDescriptor(gl,'drawingBufferWidth').get
    Object.defineProperty(gl,'drawingBufferWidth',{get(){return Math.min(2560,width.call(this))}})
  })
  await page.goto(url)
  await item('status').filter({hasText:'4K'}).waitFor()
  const width=await item('view').evaluate(c=>c.getContext('webgl2').drawingBufferWidth)
  assert.equal(width,2560)
  assert.ok(await item('loading').isVisible())
  assert.equal(await item('start').count(),1)
  await assert.rejects(item('start').click({trial:true,timeout:500}),{name:'TimeoutError'})
  const mode=()=>page.getAttribute('body','data-mode')
  const initial=await mode()
  assert.notEqual(initial,'run')
  for(const key of ['w','ArrowUp','Space','Enter']){
    await page.keyboard.press(key)
    assert.equal(await mode(),initial,key+' bypassed the 4K requirement')
  }
  assert.ok(await item('loading').isVisible()&&await item('status').isVisible())
  const status=await item('status').innerText()
  assert.match(status,/4K/)
  report.metrics.limited={width,status}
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

// Observe the live HUD. A trick must appear during flight and score only
// after landing. A registered button press alone does not count.
async function trick(page,action,name,shot,brace=false){
  await page.locator('#style').waitFor()
  await action()
  await page.waitForFunction(name=>document.getElementById('snow').textContent==='腾空'&&
    document.getElementById('notice').textContent.includes(name)&&
    document.getElementById('style').textContent==='特技 0',name)
  await shot('jump')
  if(brace){
    await page.locator('#notice[data-absorb="press"]').waitFor()
    await page.keyboard.press('w')
    await page.locator('#notice[data-absorb="set"]').waitFor()
  }
  const award=await page.waitForFunction(name=>{
    const notice=document.getElementById('notice')
    const points=Number(document.getElementById('style').textContent.replace('特技 ',''))
    return points>0&&notice.classList.contains('award')&&notice.textContent.includes(name)&&
      notice.textContent.includes('+'+points)&&points
  },name)
  return {name,points:await award.jsonValue()}
}

// Check the selected frame against the visible diamond in slider space.
// Freezing a move must leave the live time and chosen lens alone.
async function highlight(item,shot,action,trick){
  const cursor=()=>item('scrub').inputValue().then(Number)
  const frozen=await item('time').textContent(),zoom=await item('zoom').inputValue()
  assert.equal(await cursor(),10000)
  const mark=item('trickMarks').locator('span')
  assert.equal(await mark.count(),1)
  const expected=await mark.evaluate(el=>{
    const value=key=>parseFloat(el.style.getPropertyValue(key))
    return Math.round(100*value('left')+value('width')*value('--pose'))
  })
  await action()
  assert.ok(expected>0&&expected<10000&&Math.abs(await cursor()-expected)<=1)
  assert.equal(await item('playback').getAttribute('aria-pressed'),'false')
  assert.equal(await item('trickLabel').textContent(),trick.name)
  assert.equal(await item('trickPoints').textContent(),'+'+trick.points)
  await shot('highlight')
  assert.equal(await item('time').textContent(),frozen)
  assert.equal(await item('zoom').inputValue(),zoom)
}

async function desktop({page,item,mode,text,waitText,shot,ready,activate,download}){
  const keyboard=page.keyboard
  const press=key=>keyboard.press(key)
  const selected=id=>item(id).evaluate(s=>s.selectedIndex)
  const select=(id,index)=>item(id).selectOption({index})
  const pressed=id=>item(id).getAttribute('aria-pressed')
  const progress=()=>item('bar').evaluate(el=>parseFloat(el.style.width))
  const waitProgress=(percent,timeout=15000)=>page.waitForFunction(p=>
    parseFloat(document.getElementById('bar').style.width)>=p,percent,{timeout})
  assert.equal(await pressed('skis'),'true')
  for(const label of ['Z切换视角','X后空翻','Shift冲刺']){
    await page.locator('.keys.keyboard-tips span').filter({hasText:label}).waitFor()
  }
  await shot('menu')
  // Visit both courses, then verify wrapping in both directions.
  for(const [i,course] of courses.entries()){
    assert.equal(Number(await text('index')),i+1)
    assert.equal(Number(await text('total')),courses.length)
    assert.equal(await text('name'),course.name)
    assert.ok((await text('level')).includes(course.level))
    assert.equal(parseFloat(await text('length')),course.length)
    await item('opponent').waitFor()
    assert.ok((await text('opponent')).includes(course.opponent))
    assert.ok((await text('opponent')).includes(course.skill))
    assert.equal(await text('rivalName'),course.opponent)
    report.courses.push(course.name)
    await shot('route-'+await text('index'))
    if(i===0)await press('ArrowRight')
    else await activate('next')
  }
  assert.equal(await text('name'),courses[0].name)
  await activate('prev')
  assert.equal(await text('name'),courses[1].name)
  await activate('start')
  await mode('run')
  await keyboard.down('Shift')
  await waitText('snow','冲刺')
  await waitProgress(.2)
  assert.equal(await text('gate'),'0 / '+courses[1].gates)
  await keyboard.up('Shift')
  await keyboard.down('s')
  await waitText('snow','制动')
  await item('race').waitFor()
  await page.waitForFunction(()=>{
    const rival=parseFloat(document.getElementById('rivalMark').style.left)
    const player=parseFloat(document.getElementById('bar').style.width)
    return rival>player&&/^落后 \d+(?:\.\d+)? m$/.test(document.getElementById('race').textContent)
  })
  report.metrics.desktop.race=await text('race')
  await shot('race')
  await keyboard.up('s')
  await press('Escape')
  await activate('home')
  await mode('menu')
  await press('d')
  assert.equal(await text('name'),courses[0].name)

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
  report.metrics.desktop.trick=await trick(page,()=>press('x'),'后空翻',shot,true)
  assert.equal(report.metrics.desktop.trick.points,700)
  assert.equal(await selected('camSelect'),0)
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
  await shot('photo')
  await item('film').waitFor()
  await highlight(item,shot,()=>press('k'),report.metrics.desktop.trick)
  await press('End')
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
  const moment=await frame()
  await press('b')
  await item('depthPreview').waitFor({state:'hidden'})
  await press('m')
  assert.equal(await item('tracking').getAttribute('aria-pressed'),'true')
  await item('depthPreview').waitFor()
  await shot('tracking')
  assert.equal(await frame(),moment)
  await press('b')
  assert.equal(await item('aperture').getAttribute('aria-pressed'),'true')
  await activate('gridSwitch')
  report.metrics.desktop.photo=await download('capture')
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
  assert.equal(await text('style'),'特技 0')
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
  const {name:target,gates}=courses[route-1]
  if(route===2)await activate('next')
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
  await keyboard.down('w')
  await waitProgress(1,60000)
  await press('z')
  await press('z')
  assert.equal(await selected('camSelect'),2)
  await shot('helmet-skis')
  await press('z')
  assert.equal(await selected('camSelect'),0)
  if(route===2){
    await waitProgress(5,60000)
    await shot('ice')
    await waitProgress(9,60000)
    await shot('shade')
  }
  await waitProgress(30,180000)
  await shot('midway')
  const splits=[]
  async function checkSplit(n){
    await page.waitForFunction(number=>{
      const race=document.getElementById('race')
      return race.dataset.split===number&&/^(并列|(领先|落后) \d+\.\d\d s)$/.test(race.textContent)
    },String(n),{timeout:180000})
    splits.push(await text('race'))
    await shot('split-'+n)
  }
  assert.equal(await item('splitMarks').locator('i').count(),2)
  await checkSplit(1)
  if(route===2){
    await waitProgress(37.6,60000)
    await shot('blind-entry')
  }
  // Time the fully populated terrain away from screenshot readback
  // and menu interactions.
  await waitProgress(40,180000)
  report.metrics.desktop.piste=await measureFrames(page)
  await checkSplit(2)
  await waitProgress(70,180000)
  await shot('valley')
  if(route===1){
    await waitProgress(95,180000)
    await shot('clouds')
  }
  await page.locator('body[data-mode="finish"]').waitFor({state:'attached',timeout:180000})
  await keyboard.up('w')
  const result=await item('result').innerText()
  report.finish={course:target,weather,wallMs:Math.round(performance.now()-start),splits,result}
  const rows=await item('splits').locator('tr').evaluateAll(rows=>rows.map(r=>[...r.cells].map(c=>c.textContent)))
  assert.deepEqual(rows.map(r=>r[0]),route===1?['740 m','1400 m','终点']:['960 m','1950 m','终点'])
  assert.deepEqual(rows.slice(0,2).map(r=>r[3]),splits)
  assert.equal(await progress(),100)
  const finalTime=await text('time')
  assert.equal(rows[2][1],finalTime)
  assert.match(finalTime,/^\d+:\d\d\.\d\d$/)
  assert.ok(result.includes(finalTime)&&finalTime!=='00:00.00')
  const gate=await text('gate')
  assert.match(gate,new RegExp('^[1-9]\\d* / '+gates+'$'))
  assert.ok(result.includes(courses[route-1].opponent)&&result.includes('特技总分')&&result.includes('最高单次特技'))
  assert.ok(result.includes('穿过旗门')&&result.includes(gate))
  assert.ok(result.includes('最多连续穿旗')&&result.includes(' 道'))
  await item('finishStamp').waitFor()
  assert.equal(await text('finishTime'),finalTime)
  assert.ok((await text('finishCourse')).includes(target))
  const card=await item('panel').boundingBox(),stamp=await item('finishStamp').boundingBox()
  assert.ok(card.x>page.viewportSize().width*.5&&stamp.x+stamp.width<card.x)
  assert.ok(card.y+card.height<=page.viewportSize().height)
  await shot('finish')
  report.finish.photo=await download('saveFinish')
  assert.equal(await item('result').innerText(),result)
  await activate('pausePhoto')
  await mode('photo')
  await press('Digit5')
  await press('Home')
  assert.equal(await frame(),0)
  await shot('finish-replay')
  await activate('leavePhoto')
  await mode('finish')
  assert.equal(await item('result').innerText(),result)
  assert.equal(await text('finishTime'),finalTime)
  assert.deepEqual(await item('finishStamp').boundingBox(),stamp)
  assert.equal(await text('time'),finalTime)
  await activate('continue')
  await mode('run','restart')
  assert.equal(await item('race').getAttribute('data-split'),null)
  await shot('finish-again')
  await activate('pause')
  await mode('pause')
  await activate('home')
  await mode('menu')
  assert.ok((await text('best')).includes(finalTime))
  await activate('board')
  assert.ok(!(await text('best')).includes(finalTime))
}

async function touch({page,item,mode,waitText,activate,shot,download}){
  const key=code=>page.locator('[data-key="'+code+'"]')
  await shot('menu')
  await activate('next')
  await activate('start')
  await mode('run')
  assert.equal(await page.locator('.actions-touch .rear').count(),0)
  for(const key of ['KeyX','KeyC','KeyQ','KeyE','KeyG']){
    await page.locator('.actions-touch [data-key="'+key+'"]').waitFor()
  }
  report.metrics.touch.trick=await trick(page,async()=>{
    await key('Space').tap()
    await key('KeyG').tap()
  },'抓板',shot)
  await activate('photo')
  await mode('photo')
  await highlight(item,shot,()=>activate('trickFrame'),report.metrics.touch.trick)
  report.metrics.touch.photo=await download('capture')
  await activate('leavePhoto')
  await mode('run')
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
  // As at the finish, a modal can cover a button while it is held.
  // Lifting that same finger must not activate anything beneath it.
  const accel=await key('KeyW').boundingBox()
  await input.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[
    {id:0,x:accel.x+accel.width/2,y:accel.y+accel.height/2}
  ]})
  await waitText('snow','收身')
  await page.keyboard.press('p')
  await mode('pause')
  const clicks=await page.evaluateHandle(()=>{
    const targets=[],controller=new AbortController()
    window.addEventListener('click',e=>targets.push(e.target.id||e.target.tagName),{capture:true,signal:controller.signal})
    return {targets,controller}
  })
  await input.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  assert.deepEqual(await clicks.evaluate(async({targets,controller})=>{
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    controller.abort()
    return targets
  }),[])
  await clicks.dispose()
  await activate('continue')
  await mode('run')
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
  await item('angles').locator('button').last().tap()
  assert.equal(await item('angles').locator('[aria-pressed=true]').textContent(),'航拍')
  await activate('tracking')
  assert.equal(await item('tracking').getAttribute('aria-pressed'),'true')
  await item('depthPreview').waitFor()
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

  // Keep both thumbs on the screen through takeoff and the landing.
  // Sliding between the controls must not require a second tap.
  await activate('prev')
  await activate('start')
  await mode('run')
  const centre=async locator=>{
    const box=await locator.boundingBox()
    return {x:box.x+box.width/2,y:box.y+box.height/2}
  }
  const steer=await centre(page.locator('.steer'))
  const tuck=await centre(key('KeyW')),flip=await centre(key('KeyX'))
  const swipe=(type,point)=>input.send('Input.dispatchTouchEvent',{
    type,touchPoints:point?[{id:0,...steer},{id:1,...point}]:[]
  })
  // A locator can back off longer than the whole 350 ms landing window.
  // Poll the visible HUD at display rate for short timing cues.
  const cue=selector=>page.waitForFunction(s=>!!document.querySelector('#notice'+s),selector,{polling:'raf'})
  await swipe('touchStart',tuck)
  await page.locator('#notice.approach:not(.launch)').waitFor({timeout:30000})
  assert.match(await item('notice').textContent(),/上滑/)
  await shot('approach')
  await cue('.launch')
  await swipe('touchMove',flip)
  await page.locator('[data-key=KeyX].down').waitFor()
  await cue('.airborne')
  assert.match(await item('notice').textContent(),/后空翻/)
  await cue('[data-absorb=press]')
  assert.match(await item('notice').getAttribute('data-again'),/下滑/)
  await swipe('touchMove',tuck)
  await cue('[data-absorb=set]')
  await cue('.award')
  assert.equal(await item('style').textContent(),'特技 700')
  assert.equal(await page.locator('.steer.held').count(),1)
  await shot('thumb-landing')
  report.metrics.touch.swipe={name:'后空翻',points:700}
  await swipe('touchEnd')
  await input.detach()
  await activate('pause')
  await activate('home')
  await mode('menu')
}

// Exercise the public Gamepad API via a simulated device in a separate
// context. No access to game variables or a real controller is required.
async function controller({page,item,mode,text,shot,waitText,checkBuffer,download}){
  // Change only DPR first, then change aspect ratio and return to the original display.
  const screen=await page.context().newCDPSession(page)
  for(const {deviceScaleFactor,viewport} of [
    displays.desktop,
    {viewport:{width:1440,height:900},deviceScaleFactor:1.5},
    {viewport:{width:720,height:1080},deviceScaleFactor:1.5},
    displays.pad
  ]){
    await screen.send('Emulation.setDeviceMetricsOverride',{...viewport,deviceScaleFactor,mobile:false})
    await page.waitForFunction(({width,height,dpr})=>innerWidth===width&&innerHeight===height&&
      devicePixelRatio===dpr,{...viewport,dpr:deviceScaleFactor})
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    await checkBuffer('display '+viewport.width+'x'+viewport.height+' @'+deviceScaleFactor)
  }
  await screen.detach()
  await page.evaluate(()=>{
    const device={mapping:'standard',id:'simulated',index:0,connected:true,axes:[0,0,0,0],
      buttons:Array.from({length:17},()=>({value:0,pressed:false}))}
    Object.defineProperty(navigator,'getGamepads',{value:()=>device.connected?[device]:[]})
  })
  const hold=(keys=[],x=0,rx=0,ry=0)=>page.evaluate(async([keys,x,rx,ry])=>{
    const device=navigator.getGamepads()[0]
    device.axes[0]=x
    device.axes[2]=rx
    device.axes[3]=ry
    device.buttons.forEach((b,i)=>{b.pressed=keys.includes(i);b.value=+b.pressed})
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  },[keys,x,rx,ry])
  const tap=async key=>{await hold([key]);await hold()}
  await page.locator('body.gamepad .keys.pad-tips span').filter({hasText:/^Y山域探索$/}).waitFor()
  await hold([],-.75)
  await waitText('name',courses[1].name)
  await hold()
  await tap(2)
  assert.equal(await item('board').getAttribute('aria-pressed'),'true')
  const weather=await text('weather')
  await shot('menu')
  await tap(3)
  await mode('run')
  assert.equal(await text('weather'),weather)
  await item('atlasButton').waitFor()
  await checkBuffer('exploration')
  await shot('explore')
  await tap(8)
  await mode('atlas')
  await shot('atlas')
  await tap(15)
  await tap(15)
  await shot('badges')
  await tap(15)
  await shot('activities')
  await tap(0)
  await mode('run')
  await page.locator('.clock.trial').waitFor()
  assert.match(await text('time'),/风刻回旋/)
  await checkBuffer('slalom')
  await shot('rings')
  await tap(2)
  assert.equal(await item('ringMarks').locator('i').count(),8)
  await tap(8)
  await mode('atlas')
  const tab=key=>page.locator('[data-op="'+key+'"][aria-pressed="true"]')
  for(let i=0;i<5&&!await tab('activities').count();i++)await tap(15)
  await tab('activities').waitFor()
  await tap(13)
  await page.locator('[data-op=end]:focus').waitFor()
  await tap(0)
  await mode('run')
  await page.locator('.clock.trial').waitFor({state:'detached'})
  await tap(8)
  await mode('atlas')
  await tab('places').waitFor()
  await tap(14)
  await tab('album').waitFor()
  await shot('album')
  await tap(14)
  await tab('habitats').waitFor()
  await shot('wildlife')
  await tap(0)
  await mode('run')
  await page.locator('.clock.spotting').waitFor()
  // The first ring starts inside the turn window for the western glade.
  // Send the actual thumbstick input and wait for the approach prompt.
  await hold([7],-.72)
  await page.locator('#toend').filter({hasText:'跟随足迹'}).waitFor()
  await hold([7])
  await page.locator('#toend').filter({hasText:'回看拍照'}).waitFor({timeout:30000})
  await tap(5)
  await mode('photo')
  await item('fieldShot').waitFor()
  await tap(8)
  await waitText('shotPlace','卷云岩羊')
  await item('shotRating').waitFor()
  await shot('ibex')
  report.metrics.pad.wildlife=await download('capture',()=>tap(0))
  await tap(1)
  await mode('run')
  await tap(8)
  await mode('atlas')
  for(let i=0;i<6&&!await tab('album').count();i++)await tap(14)
  await tab('album').waitFor()
  await page.locator('[data-op=album] b').filter({hasText:'1/22'}).waitFor()
  await page.waitForFunction(()=>document.querySelector('#albumPhoto').naturalWidth===640)
  await shot('print')
  await tap(1)
  await mode('run')
  await tap(9)
  await mode('pause')
  await tap(1)
  await mode('menu')
  await waitText('name',courses[1].name)
  await tap(0)
  await mode('run')
  assert.equal(await item('atlasButton').isVisible(),false)
  await hold([4])
  await item('race').waitFor()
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
  assert.equal(await item('trickFrame').isVisible(),false)
  await tap(10)
  assert.equal(await item('scrub').inputValue(),'10000')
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
  report.metrics.pad.photo=await download('capture',()=>tap(0))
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
  report.metrics.pad.trick=await trick(page,async()=>{
    await hold([7,11],0,0,1)
    await hold([7])
  },'后空翻 + 抓板',shot)
  await tap(5)
  await mode('photo')
  await highlight(item,shot,()=>tap(10),report.metrics.pad.trick)
  await tap(1)
  await mode('run')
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
  await session('limited',limited)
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
