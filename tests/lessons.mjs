import test from 'node:test'
import assert from 'node:assert/strict'
import {localSolve} from '../public/local.js'
import {solveEquation} from '../public/equation.js'
import {plan,prepareSteps} from '../public/segments.js'
import {clipKey,inventory,providers} from '../public/recordings.js'

function lesson(input,stage){
  const lesson=localSolve(input,stage)||solveEquation(input,stage)
  assert.ok(lesson,input)
  prepareSteps(lesson,'local')
  const queue=plan(lesson,0,'continuous')
  assert.ok(queue.every(item=>!item.warning&&item.text),input)
  return {steps:lesson.steps,visual:lesson.visual,queue}
}

test('新题 · 分数纸带按最小公倍数等分',()=>{
  const {steps,visual,queue}=lesson('计算 3/8 + 1/6','小学')
  assert.equal(steps[1].formula,'\\frac{9}{24}+\\frac{4}{24}')
  assert.equal(steps[2].formula,'\\frac{13}{24}')
  assert.deepEqual(visual.values,[3,8,1,6])
  assert.deepEqual(queue.slice(0,3).map(s=>s.cue||s.waitForTeacher),['show_wholes',true,'show_parts'])
  assert.match(queue.at(-1).text,/二十四分之十三/)
})
test('新题 · 开口向下的抛物线先问后画，顶点、对称轴、零点一致',()=>{
  const {steps,visual,queue}=lesson('已知二次函数 y=-x²+6x-5，求顶点坐标、对称轴和零点。','初中')
  assert.deepEqual(visual,{type:'function',a:-1,b:6,c:-5})
  assert.match(steps[1].formula,/x=3/)
  assert.equal(steps[2].formula,'V=\\left(3,4\\right)')
  assert.equal(steps.at(-1).formula,'x_1=1,\\quad x_2=5')
  assert.deepEqual(queue.slice(0,3).map(s=>s.cue||s.waitForTeacher),['show_coefficient',true,'show_curve'])
  assert.match(queue[0].text,/负的/)
  assert.match(queue[2].text,/向下/)
})
test('新题 · 正方体 12 对斜线的垂足、顶点、正弦值与图形动作逐一核对',()=>{
  for(const foot of 'ABCD')for(const to of 'ABCD'){
    if(to===foot)continue
    const input='在棱长为 3 的正方体 ABCD-A₁B₁C₁D₁ 中，求直线 '+foot+'₁'+to+' 与平面 ABCD 所成角的正弦值。'
    const {steps,queue,visual}=lesson(input,'高中')
    assert.equal(visual.from,foot+'1');assert.equal(visual.to,to)
    assert.equal(steps[2].formula,'\\theta=\\angle '+foot+'_1'+to+foot)
    const diagonal=['AC','CA','BD','DB'].includes(foot+to)
    assert.ok(steps.at(-1).formula.endsWith(diagonal?'\\frac{\\sqrt{3}}{3}':'\\frac{\\sqrt{2}}{2}'))
    assert.equal(queue.at(-1).text,diagonal?'所求角的正弦值是根号三除以三。':'所求角的正弦值是根号二除以二。')
    assert.deepEqual(queue.filter(x=>x.step===1).map(s=>s.cue||s.waitForTeacher),['show_perpendicular','show_projection',true])
    assert.equal(queue.find(x=>x.step===2).cue,'show_angle')
  }
})
test('相同二次项消去后按原式验根，不能漏算二次项',()=>{
  for(const [input,value] of [['x²+x=x²+3','12'],['(x+1)²=x²+9','25'],['x²/2+2x=x²/2+1','\\frac{9}{8}'],['-x²+x=-x²-3','-12']]){
    const {steps}=lesson('解方程 '+input,'初中')
    assert.ok(steps.at(-1).formula.endsWith('右边}='+value),input)
  }
})
test('不把 OCR 平铺的 x2、下标、未支持的上标当作平方或十进制数字',()=>{
  for(const expr of ['x2','x₂','x³','x²+3³','x²+1₂']){
    const q='已知二次函数 y='+expr+'，求顶点。'
    assert.equal(localSolve(q,'初中'),null,q)
  }
  assert.equal(solveEquation('2³+x=25','初中'),null)
  for(const expr of ['x²','x^2','x^{2}'])assert.ok(localSolve('二次函数 y='+expr+'，求顶点。','初中'))
})
test('缓存按实际读音、来源和音色区分，重复句只合成一次，未确认句不能算离线完成',()=>{
  const settings={useCloud:true,voice:'stella',health:'ready',nativeVoice:'mac-tingting-190'}
  const choices=providers(settings)
  const [cloud,native]=choices
  const [tide]=providers({...settings,voice:'tide'})
  const queue=['第一句','第二句','第二句'].map(text=>({text}))
  const key=clipKey(cloud,'第一句')
  assert.notEqual(key,clipKey(native,'第一句'))
  assert.notEqual(key,clipKey(tide,'第一句'))
  assert.notEqual(key,clipKey(cloud,'修改后'))
  const files=new Map([[key,1024]])
  const result=inventory(queue,choices,files)
  assert.equal(result.jobs.size,1);assert.equal(result.chars,3)
  assert.equal(result.ready,1);assert.equal(result.bytes,1024)
  files.set(clipKey(cloud,'第二句'),2048)
  assert.equal(inventory(queue,providers({...settings,health:'empty'}),files).ready,3)
  assert.equal(inventory(queue,providers({...settings,useCloud:false}),files).ready,0)
  queue[1].needsReview=true
  assert.equal(inventory(queue,choices,files).ready,2)
})
