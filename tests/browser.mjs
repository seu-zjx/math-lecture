// Optional integration test: install Playwright and Chrome on the test machine.
// A fresh copy, disposable browser and intercepted API keep real keys, classroom
// data and paid services out of the test. The WAV fixture is NOT a voice test.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {cp,mkdir,mkdtemp,rm} from 'node:fs/promises'
import {createServer} from 'node:net'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {testTrialSheet} from './records.mjs'
import {testVariants} from './variants-browser.mjs'
const {chromium}=createRequire(import.meta.url)('playwright')
const root=fileURLToPath(new URL('../',import.meta.url))
const results=join(root,'test-results')
await mkdir(results,{recursive:true})
const temp=await mkdtemp(join(results,'browser-'))
let browser,server
try{
  for(const name of ['public','api.mjs','server.mjs','native-speech.mjs'])
    await cp(join(root,name),join(temp,name),{recursive:true})
  const portFinder=createServer()
  portFinder.listen(0,'127.0.0.1')
  await once(portFinder,'listening')
  const port=portFinder.address().port
  const site='http://127.0.0.1:'+port
  portFinder.close()
  await once(portFinder,'close')
  server=spawn(process.execPath,['server.mjs'],{cwd:temp,windowsHide:true,env:{...process.env,MATH_PORT:port,DEEPSEEK_API_KEY:''}})
  const [line]=await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('测试服务未启动')})])
  assert.ok(String(line).includes(site))
  assert.equal((await (await fetch(site+'/api/status')).json()).health,'empty')
  if(process.argv.includes('--native')){
    const {runNativeTrial}=await import('./native.mjs')
    await runNativeTrial({chromium,temp,results,site})
  }
  if(process.argv.includes('--variants-native')){
    const {runVariantTrial}=await import('./variants-native.mjs')
    await runVariantTrial({chromium,temp,results,site})
  }
  browser=await chromium.launch({channel:'chrome'})
  console.log('Chrome',browser.version())
  const context=await browser.newContext({locale:'zh-CN',viewport:{width:1366,height:768}})
  const page=await context.newPage()
  page.setDefaultTimeout(8000)
  const errors=[],sent=[]
  const wave=Buffer.alloc(44+16000)
  wave.write('RIFF');wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8)
  wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22)
  wave.writeUInt32LE(16000,24);wave.writeUInt32LE(32000,28);wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34)
  wave.write('data',36);wave.writeUInt32LE(wave.length-44,40)
  wave.writeInt16LE(100,44)
  let online=false,failAt=-1,pendingCheck
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/*',async route=>{
    const req=route.request()
    const url=new URL(req.url())
    if(url.origin!==site){errors.push('非本机请求');return route.abort()}
    if(!url.pathname.startsWith('/api/'))return route.continue()
    const key=url.pathname.slice(5)
    const ok=json=>route.fulfill({json})
    const problem=(code,error,status=422)=>route.fulfill({status,json:{error,code,health:online?'ready':'empty'}})
    if(key==='status')return ok({app:'math-lecture',health:pendingCheck?'unverified':online?'ready':'empty',nativeVoice:'test-zh'})
    const data=req.postDataJSON()
    sent.push({key,data})
    if(key==='native-speech'||key==='voice'){
      if(sent.length===failAt)return problem('format','语音接收不完整。')
      return route.fulfill({contentType:'audio/wav',body:wave})
    }
    if(key==='check'){
      if(pendingCheck)await pendingCheck.promise
      return ok({health:'ready',flash:true})
    }
    if(key==='read')return problem('balance','账户余额不足。',402)
    if(key==='solve')return ok({title:'模拟解题',steps:['f⁻¹(x)','先代入。','再检查。'].map((speech,i)=>({
      speech,body:'第 '+(i+1)+' 步',hint:'请估计结果。',formula:i===2?'x=8':'',title:'分析'
    })),visual:{type:'none'}})
    errors.push('未计划的接口：'+key)
    return route.abort()
  })
  const $=selector=>page.locator(selector)
  const click=selector=>$(selector).click()
  const close=()=>click('#dialog [data-do=close]')
  const state=name=>$('#voiceStatus[data-state='+name+']').waitFor()
  const open=async n=>{await click('#examples');await click('[data-demo="'+n+'"]')}
  const solve=async(stage,text)=>{
    await click('[data-level="'+stage+'"]')
    await click('#clear');await $('#question').fill(text);await click('#solve')
    await $('.step.active').waitFor()
  }
  const saveShot=name=>page.screenshot({path:join(results,name+'.png'),fullPage:true})
  await page.goto(site)
  await $('#voiceStatus').filter({hasText:'系统中文'}).waitFor()
  for(let i=0,total=0;i<7;i++){
    await open(i)
    const count=await $('.step').count()
    for(let j=0;j<count;j++){
      await click('[data-step="'+j+'"]')
      assert.equal(await $('#count b').innerText(),String(j+1))
      assert.equal(await $('.katex-error').count(),0)
      total++
    }
    if(i===6)assert.equal(total,31)
  }
  console.log('✓ 7 例 31 步')
  await solve('小学','计算 3/8 + 1/6')
  await click('[data-step="2"]')
  assert.equal(await $('.strip b').count(),48)
  assert.match(await $('.step.active .formula').innerText(),/13/)
  await solve('初中','已知二次函数 y=-x²+6x-5，求顶点坐标、对称轴和零点。')
  await click('[data-step="1"]')
  assert.doesNotMatch(await $('.mp-view').textContent(),/顶点/)
  await click('[data-step="2"]')
  await $('.mp-view').filter({hasText:'顶点 (3, 4)'}).waitFor()
  assert.doesNotMatch(await $('.mp-view').textContent(),/\([15], 0\)/)
  await click('[data-step="4"]')
  assert.match(await $('.mp-view').textContent(),/\(1, 0\).*\(5, 0\)/)
  await click('#clear');await $('#question').fill('二次函数 y=x2+1，求顶点。')
  await click('#solve')
  assert.match(await $('#message').innerText(),/核对 x2/)
  assert.ok(await $('#question').isVisible())
  await solve('高中','在棱长为 3 的正方体 ABCD-A₁B₁C₁D₁ 中，求直线 A₁B 与平面 ABCD 所成角的正弦值。')
  await click('[data-step="2"]');await $('.cube-scene[aria-label*="所求角 A1BA"]').waitFor()
  await click('[data-step="4"]');await click('#rehearse')
  assert.match(await $('.sentence textarea').last().inputValue(),/根号二除以二/)
  await close()
  console.log('✓ 三道新题投课前核对；x2 提示回看')

  await page.evaluate(()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('math-teacher-v1',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('lessons',{keyPath:'id'})
    req.onsuccess=()=>{
      const tx=req.result.transaction('lessons','readwrite')
      const step={title:'旧题',body:'先看原式。',hint:'你发现了什么？',formula:'x=7',speech:'核对原式。等式成立吗？'}
      tx.objectStore('lessons').put({id:'old',question:'2x+3=17',lesson:{steps:[step],title:'兼容',visual:{type:'none'}},
        level:'初中',method:'',picture:'',strokes:[{key:'0scene',color:'#333',pts:[[.1,.1],[.2,.2]]}],updated:1})
      tx.oncomplete=()=>{req.result.close();resolve()}
      tx.onabort=()=>reject(Error('旧库写入失败'))
    }
  }))
  await click('[data-do=library]');await click('[data-load="0"]')
  assert.ok(await $('#ink').isVisible())
  await click('#rehearse');assert.equal(await $('.sentence').count(),1)
  await click('#resplit');assert.equal(await $('.sentence').count(),2)
  await click('#applyReading');await close()
  await $('#voiceMode').selectOption('hint')
  assert.equal(await $('.step.active .formula,#scene .formula').count(),0)
  await click('#voice');await state('ended')
  assert.equal(sent.at(-1).data.text,'你发现了什么？')
  await click('.reveal');assert.equal(await $('.step.active .formula').count(),1)
  await $('#voiceMode').selectOption('step')
  console.log('✓ 旧题、批注、单段兼容与仅提示')

  await open(2);await click('#voice');await state('waiting')
  assert.equal(await $('.whole').count(),2)
  assert.equal(await $('.strip').count(),0)
  await saveShot('fraction-wait')
  await click('#voice');await state('ended')
  assert.equal(await $('.strip b').count(),5)
  await click('#next');assert.equal(await $('.strip b').count(),12)
  await saveShot('fraction-parts')
  await open(1);await click('#voice');await state('waiting')
  assert.equal(await $('.mp-focus').count(),1)
  assert.equal(await $('.mp-view path[stroke]').count(),0)
  await saveShot('plot-wait')
  const originalPause=sent.length
  await $('.mp-knobs input').first().press('End')
  // P1: the original queue is parked. The new button starts a separate
  // script, not the old answer, and dragging alone makes no speech request.
  await state('idle')
  assert.equal(await $('#voice').innerText(),'讲解变式')
  assert.ok(await $('#replay').isDisabled())
  assert.match(await $('#question').inputValue(),/3x²-4x\+3/)
  assert.equal(sent.length,originalPause)
  await click('.mp-reset');await state('waiting')
  assert.equal(await $('.mp-view path[stroke]').count(),0)
  assert.equal(sent.length,originalPause)
  await click('#voice');await state('ended')
  assert.equal(await $('.mp-view path[stroke]').count(),1)
  await open(0);await $('#voiceMode').selectOption('continuous')
  await click('#cast');await click('[data-step="1"]')
  assert.doesNotMatch(await $('.cube-scene').getAttribute('aria-label'),/垂线|射影/)
  assert.equal(await $('.step.active .formula').count(),0)
  await click('#voice')
  await $('.cube-scene[aria-label*="垂线"]:not([aria-label*="射影"])').waitFor()
  await state('waiting')
  assert.equal(await $('#count b').innerText(),'2')
  assert.doesNotMatch(await $('.cube-scene').getAttribute('aria-label'),/所求角/)
  await click('#voice');await $('.cube-scene[aria-label*="所求角 A1CA"]').waitFor()
  await click('[data-do=exit]');await state('idle')
  console.log('✓ 分数、抛物线、线面角提问前不揭示结论；退出投屏停音')

  await open(2);await click('#rehearse');await click('#offlineTab')
  const start=sent.length
  failAt=start+2
  await click('#prepare');await $('#failedClips button:enabled').waitFor()
  const incomplete=sent.length
  await click('#failedClips button');await $('#offlineTitle').filter({hasText:'离线已就绪'}).waitFor()
  assert.equal(sent.length,incomplete+1)
  await close();await page.reload()
  await click('[data-do=library]');await click('[data-load="0"]')
  await $('#voiceStatus').filter({hasText:'离线已就绪'}).waitFor()
  await context.setOffline(true)
  await click('#voice');await state('waiting');await click('#voice');await state('ended')
  assert.equal(sent.length,incomplete+1)
  await context.setOffline(false)
  await click('#rehearse');await $('.sentence textarea').first().fill('看一看这两条纸带。')
  await click('#applyReading');await click('#offlineTab')
  await $('#offlineDetails').filter({hasText:'待合成 1 段'}).waitFor()
  await click('#prepare');await $('#offlineInfo').filter({hasText:'已保存本题'}).waitFor()
  assert.equal(sent.length,incomplete+2)
  await close()
  await click('[data-do=library]');await click('[data-del="0"]');await click('[data-do=confirm]')
  await $('[data-load="0"]').filter({hasText:'兼容'}).waitFor()
  assert.equal(await page.evaluate(async()=>{
    const req=indexedDB.open('math-lecture-audio')
    return new Promise(resolve=>{
      req.onsuccess=()=>{
        const count=req.result.transaction('clips').objectStore('clips').count()
        count.onsuccess=()=>{req.result.close();resolve(count.result)}
      }
    })
  }),0)
  await close()
  console.log('✓ 失败句重试、断网读库、改一句只重建一句、删除联动')

  online=true
  pendingCheck=Promise.withResolvers()
  const verifying=page.waitForRequest(req=>req.url()===site+'/api/check')
  await page.reload();await verifying
  await click('#rehearse');await click('#offlineTab')
  await $('#offlineDetails').filter({hasText:'系统中文'}).waitFor()
  const localEstimate=sent.length
  pendingCheck.resolve();pendingCheck=null
  await $('#engine').filter({hasText:'密钥已验证'}).waitFor()
  await click('#scriptTab');await click('[data-listen="0"]')
  await $('#scriptFeedback').filter({hasText:'试听结束'}).waitFor()
  await click('#offlineTab');await click('#prepare')
  await $('#offlineInfo').filter({hasText:'已保存本题'}).waitFor()
  assert.ok(sent.length>localEstimate)
  assert.ok(sent.slice(localEstimate).every(x=>x.key==='native-speech'))
  await close()
  console.log('✓ 后台验证成功也不会把已打开的本地试听、离线准备改为在线合成')

  await click('header [data-do=settings]');await click('.checks summary')
  const before=sent.length
  await click('#checkAll');await $('#probe-voice[data-state=ok]').waitFor()
  assert.equal(await $('#checkRows [data-state=ok]').count(),3)
  assert.match(await $('#probe-read').innerText(),/余额不足/)
  assert.deepEqual(sent.slice(before).map(x=>x.key),['check','read','solve','voice'])
  assert.ok(sent[before+1].data.image.startsWith('data:image/png;base64,'))
  assert.equal(sent[before+2].data.text,'解方程 4x+7=39')
  await close()
  await click('[data-level="初中"]');await click('#clear')
  await $('#question').fill('已知二次函数 y=0.5x²-2x+1，求顶点坐标。')
  const beforeLocal=sent.length
  await click('#solveLocal');await click('#suggest')
  assert.ok(await $('#variantTag').isVisible())
  assert.equal(sent.length,beforeLocal)
  await click('#clear');await $('#question').fill('解方程 5x-2=38');await click('#solve')
  await $('#voice:enabled').waitFor();await click('#voice');await state('failed')
  assert.ok(await $('#variantBar').isHidden())
  assert.equal(sent.at(-1).key,'solve')
  await click('#rehearse');await click('#applyReading')
  assert.match(await $('#dialog .error').innerText(),/反函数/)
  await $('.sentence textarea').first().fill('这是反函数在这一点的值。')
  await click('#applyReading');await close();await click('#voice');await state('ended')
  assert.equal(sent.at(-1).data.text,'这是反函数在这一点的值。')
  failAt=sent.length+1
  await click('#editStep');await $('#sRead').fill('这是一句新的讲解。')
  await click('[data-do=applyStep]');await click('#voice');await state('ended')
  assert.deepEqual(sent.slice(-2).map(x=>x.key),['voice','native-speech'])
  console.log('✓ 四项诊断与待核对讲稿拦截')

  online=false;await page.reload()
  await testVariants({page,open,sent,saveShot})
  await open(0)
  for(const [width,height] of [[1440,900],[1280,720],[800,800],[390,844],[320,700]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>document.fonts.ready)
    await saveShot('board-'+width)
    for(const selector of ['body','.lesson .bar','.voicebar']){
      const excess=await $(selector).evaluate(e=>e.scrollWidth-e.clientWidth)
      assert.ok(excess<=1,width+'px: '+selector+' 横向溢出 '+excess)
    }
  }
  assert.deepEqual(errors,[])
  console.log('✓ 宽屏、投影和窄屏布局；无运行错误、无外网请求')
  await testTrialSheet(browser)
}catch(e){
  const page=browser?.contexts()[0]?.pages()[0]
  if(page)await page.screenshot({path:join(results,'failure.png'),fullPage:true}).catch(()=>{})
  throw e
}finally{
  await browser?.close()
  if(server?.exitCode===null){const exit=once(server,'exit');server.kill();await exit}
  await rm(temp,{recursive:true,force:true,maxRetries:3})
}
