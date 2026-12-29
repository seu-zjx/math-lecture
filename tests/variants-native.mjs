// Optional real system TTS. Store only anonymous timing / playback counts;
// the browser's throwaway profile, including all audio, is removed by browser.mjs.
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'

const cases=[
  {sample:2,values:['2','5','1','4'],question:'计算 2/5 + 1/4',answer:'二十分之十三',count:7,wait:2},
  {sample:1,values:['-0.5','2','2.5'],method:'vertex',question:'已知二次函数 y=-0.5x²+2x+2.5，求顶点坐标、对称轴和零点。',answer:'负一和五',count:10,wait:2},
  {sample:0,values:['D1','C','5'],question:'在棱长为 5 的正方体 ABCD-A₁B₁C₁D₁ 中，求直线 D₁C 与平面 ABCD 所成角的正弦值。',answer:'根号二除以二',count:11,wait:6}
]

export async function runVariantTrial({chromium,temp,results,site}){
  const sent=[],errors=[],originals=[],replayed=[]
  let context,page
  const $=selector=>page.locator(selector)
  const click=selector=>$(selector).click()
  async function launch(){
    context=await chromium.launchPersistentContext(join(temp,'variant-profile'),{channel:'chrome',headless:true,locale:'zh-CN'})
    page=context.pages()[0]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',req=>{
      if(req.url()===site+'/api/native-speech')sent.push(req.postDataJSON().text)
      else if(req.method()==='POST'||/^https?:/.test(req.url())&&!req.url().startsWith(site+'/'))errors.push('意外的服务请求')
    })
    await page.goto(site)
    await $('#voiceStatus').filter({hasText:'系统中文'}).waitFor()
  }
  try{
    await launch()
    for(const trial of cases){
      await click('#examples');await click('[data-demo="'+trial.sample+'"]')
      originals.push(await $('#question').inputValue())
      await click('#conditions')
      for(const [i,v] of trial.values.entries()){
        const field=$('[data-condition="'+i+'"]')
        if(trial.sample===0&&i<2)await field.selectOption(v)
        else await field.fill(v)
      }
      if(trial.method)await $('input[value="'+trial.method+'"]').check()
      await click('#applyConditions')
      assert.equal(await $('#question').inputValue(),trial.question)
      const start=sent.length
      await click('#rehearse');await click('#offlineTab');await click('#prepare:enabled')
      await $('#offlineInfo').filter({hasText:'已保存本题'}).waitFor({timeout:120000})
      await $('#offlineTitle').filter({hasText:'离线已就绪'}).waitFor()
      assert.equal(sent.length-start,trial.count)
      assert.ok(sent.slice(start).some(s=>s.includes(trial.answer)))
      await click('#dialog .dialoghead [data-do=close]')
    }
    const prepared=sent.length
    await context.close()
    await launch()
    await context.setOffline(true)
    await page.evaluate(()=>{
      const play=HTMLMediaElement.prototype.play
      let last
      window.trial={started:0,ended:0,overlaps:0}
      HTMLMediaElement.prototype.play=function(...args){
        if(last&&!last.ended&&!last.paused)window.trial.overlaps++
        last=this
        this.addEventListener('playing',()=>window.trial.started++,{once:true})
        this.addEventListener('ended',()=>window.trial.ended++,{once:true})
        return play.apply(this,args)
      }
    })
    await $('#voiceMode').selectOption('continuous')
    for(const [index,trial] of cases.entries()){
      await click('header [data-do=library]');await click('[data-load="'+(cases.length-index-1)+'"]')
      assert.equal(await $('#question').inputValue(),trial.question)
      await $('#voiceStatus').filter({hasText:'离线已就绪'}).waitFor()
      const before=await page.evaluate(()=>window.trial.ended)
      await click('#cast');await click('#voice')
      await $('#voiceStatus[data-state=waiting]').waitFor({timeout:90000})
      assert.equal(await page.evaluate(()=>window.trial.ended)-before,trial.wait)
      if(trial.sample===2)assert.equal(await $('.whole').count(),2)
      if(trial.sample===1)assert.equal(await $('.mp-view path[stroke]').count(),0)
      if(trial.sample===0)assert.doesNotMatch(await $('.cube-scene').getAttribute('aria-label'),/所求角/)
      await click('#voice')
      await $('#voiceStatus[data-state=ended]').waitFor({timeout:150000})
      const count=await page.evaluate(()=>window.trial.ended)-before
      assert.equal(count,trial.count)
      replayed.push(count)
      await click('#restore');assert.equal(await $('#question').inputValue(),originals[index])
      await click('[data-do=exit]')
      console.log('✓ 断网投屏、提问停顿、复原',trial.question,count,'段')
    }
    const report={prepared,replayed,additional:sent.length-prepared,...await page.evaluate(()=>window.trial)}
    await writeFile(join(results,'variants-native.json'),JSON.stringify(report,null,2))
    assert.deepEqual(errors,[])
    assert.equal(report.additional,0)
    assert.equal(report.started,prepared)
    assert.equal(report.ended,prepared)
    assert.equal(report.overlaps,0)
  }finally{await context?.close()}
}
