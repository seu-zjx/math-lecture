// Opt-in timing of native Chinese speech in a disposable Chrome profile.
// No external services, system-volume changes, microphone or audio recording.
import assert from 'node:assert/strict'
import {writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {platform,release} from 'node:os'

const scripts=[
 '先看这两条纸带，它们的总长度相同，再比较每一小份的大小是否一致。',
 '分数的分母表示把整体平均分成的份数，分子表示其中取出的份数。',
 '计算分数加法时先通分，分数的大小保持不变，只是计数单位改变了。',
 '一张长方形纸，长和宽的单位相同，把长乘宽，结果的单位是平方厘米。',
 '两人同时从两地出发相向而行，相遇前两人的路程相加就是两地之间的距离。',
 '比较两个小数的大小时，先比较整数部分，再从十分位开始逐位比较。',
 '等式两边同时加上相同的数，或者减去相同的数，等式仍然保持成立。',
 '先把括号打开，注意括号前面的负号，里面每一项的符号都要一起改变。',
 '一元一次方程的解可以代回原式验算，核对左右两边的值是否完全一样。',
 '二次项的系数小于零，所以图像的开口向下，顶点是整条抛物线的最高点。',
 '把这个式子配成完全平方式，再利用平方的非负性，找出函数的最小值。',
 '令纵坐标等于零，就可以求出函数的零点，注意区分零点与交点的坐标。',
 '两个三角形中有两组对应边相等，还需要找出这两组边之间的夹角相等。',
 '数列中相邻两项的差是一个常数，先写出首项和公差，再去求指定的项。',
 '看清这个区间的左端点，方括号表示可以取到，圆括号表示不能取到。',
 '根据正方体的结构，侧棱垂直于底面，所以垂足就是与它对应的底面顶点。',
 '把垂足与斜线在底面上的交点连接起来，就得到了斜线在这个平面上的射影。',
 '找出所求角的对边与斜边，用对边长度除以斜边长度，得到这个角的正弦值。',
 '圆上每一个点到圆心的距离都等于半径，可以根据这个关系建立圆的方程。',
 '最后回到题目给出的条件，核对取值范围与单位，再检查有没有漏掉其他情况。'
]

export async function runNativeTrial({chromium,temp,results,site}){
  const report={system:platform()+' '+release(),lengths:scripts.map(s=>s.length),first:[],offline:[],pause:[],overlaps:0}
  let context,page,requests=0
  const $=selector=>page.locator(selector)
  const click=selector=>$(selector).click()
  async function launch(){
    context=await chromium.launchPersistentContext(join(temp,'profile'),{channel:'chrome',headless:true,locale:'zh-CN'})
    page=context.pages()[0]
    page.setDefaultTimeout(30000)
    page.on('request',req=>{if(req.url()===site+'/api/native-speech')requests++})
    await page.addInitScript(()=>{
      window.trial={played:[],paused:[],overlaps:0}
      const play=HTMLMediaElement.prototype.play
      let clickTime,current
      window.addEventListener('click',e=>{
        if(e.target.closest('[data-listen]'))clickTime=performance.now()
      },true)
      HTMLMediaElement.prototype.play=function(...args){
        if(current&&!current.paused&&!current.ended)window.trial.overlaps++
        current=this
        this.addEventListener('playing',()=>window.trial.played.push(Math.round(performance.now()-clickTime)),{once:true})
        this.addEventListener('pause',()=>{if(!this.ended)window.trial.paused.push(Math.round(performance.now()-clickTime))},{once:true})
        return play.apply(this,args)
      }
    })
    await page.goto(site)
    report.browser=await page.evaluate(()=>navigator.userAgent)
    await $('#voiceStatus').filter({hasText:'系统中文'}).waitFor()
  }
  async function measure(name){
    await click('#rehearse')
    for(let i=0;i<10;i++){
      await $('#scriptStep').selectOption(String(i))
      for(let j=0;j<2;j++){
        const selector='[data-listen="'+j+'"]'
        await click(selector)
        await $('#scriptFeedback').filter({hasText:'正在试听第'}).waitFor()
        const label=await $('#scriptFeedback').innerText()
        assert.match(label,name==='first'?/系统中文/:/离线/)
        await click(selector)
        await page.waitForFunction(n=>window.trial.paused.length>=n,i*2+j+1)
      }
    }
    const m=await page.evaluate(()=>window.trial)
    report[name]=m.played
    report.pause.push(...m.paused)
    report.overlaps+=m.overlaps
    assert.equal(m.played.length,20)
  }
  try{
    await launch()
    await click('#clear');await $('#question').fill('语音等待时间检查')
    await click('#manual')
    const notes=Array.from({length:10},(_,i)=>'试读 '+(i+1)+'\n'+scripts[i*2]+scripts[i*2+1])
    await $('#manualInput').fill(notes.join('\n\n'))
    await click('[data-do=applyManual]')
    await measure('first')
    assert.equal(requests,20)
    await click('#offlineTab');await click('#prepare')
    await $('#offlineInfo').filter({hasText:'已保存本题'}).waitFor()
    assert.match(await $('#offlineTitle').innerText(),/20 \/ 20/)
    await context.close()
    await launch()
    await context.setOffline(true)
    await click('[data-do=library]');await click('[data-load="0"]')
    await $('#voiceStatus').filter({hasText:'离线已就绪'}).waitFor()
    await measure('offline')
    report.nativeRequests=requests
    await writeFile(join(results,'native-speech.json'),JSON.stringify(report,null,2))
    console.log('本机 3 秒内',report.first.filter(ms=>ms<=3000).length,'/ 20；离线 0.5 秒内',
      report.offline.filter(ms=>ms<=500).length,'/ 20；最长停止等待',Math.max(...report.pause),'ms（媒体事件）')
    assert.equal(requests,20)
    assert.equal(report.overlaps,0)
  }finally{await context?.close()}
}
