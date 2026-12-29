import test from 'node:test'
import assert from 'node:assert/strict'
import {localSolve} from '../public/local.js'
import {solveEquation} from '../public/equation.js'
import {plan,prepareSteps} from '../public/segments.js'
import {describeLesson,changeConditions,suggestVariant,sameConditions} from '../public/variants.js'

const parabola='已知二次函数 y=x²-4x+3，求顶点坐标、对称轴和零点。'
const cube='在棱长为 2 的正方体 ABCD-A₁B₁C₁D₁ 中，求直线 A₁C 与平面 ABCD 所成角的正弦值。'
function original(question,level='初中'){
  const lesson=localSolve(question,level)||solveEquation(question,level)
  assert.ok(lesson,question)
  prepareSteps(lesson,'local')
  const base=describeLesson(question,level,lesson)
  assert.ok(base,question)
  return base
}
const words=doc=>plan(doc.lesson,0,'continuous').map(s=>s.text).join('')

test('改题 · 变式从条件重算，不能带入原题手稿、确认读音或旧答案',()=>{
  const base=original(parabola)
  base.lesson.steps[0].segments[0].spoken='教师确认的原题读音。'
  base.lesson.steps[2].body='教师的板书。'
  const before=structuredClone(base)
  const next=changeConditions(base,[-1,6,-5])
  assert.match(next.question,/y=-x²\+6x-5/)
  assert.deepEqual(next.lesson.visual,{type:'function',a:-1,b:6,c:-5})
  assert.equal(next.lesson.steps[2].formula,'V=\\left(3,4\\right)')
  assert.equal(next.lesson.steps.at(-1).formula,'x_1=1,\\quad x_2=5')
  assert.doesNotMatch(JSON.stringify(next),/教师/)
  assert.match(words(next),/负的.*向下.*横坐标是三.*纵坐标是四.*分别是一和五/)
  assert.equal(changeConditions(base,['2/2','-4.0','03']),base)
  assert.deepEqual(base,before)
})

test('改题 · 分数和小数系数精确通分，重复根不能分裂',()=>{
  const base=original('已知二次函数 y=1/3x²-4x+3，求顶点和零点。')
  assert.equal(base.lesson.visual.a,1/3)
  assert.deepEqual(base.spec.values,['1/3','-4','3'])
  assert.equal(base.lesson.steps[2].formula,'V=\\left(6,-9\\right)')
  const half=changeConditions(base,['.5','-1.5','1'])
  assert.deepEqual(half.lesson.visual,{type:'function',a:.5,b:-1.5,c:1})
  assert.equal(half.lesson.steps.at(-1).formula,'x_1=1,\\quad x_2=2')
  const mixed=changeConditions(base,['1/2','-3/2','2/3'])
  assert.match(mixed.lesson.steps[3].formula,/3x\^2-9x\+4=0.*=33$/)
  assert.match(words(mixed),/根号三十三再除以六/)
  const double=changeConditions(base,['-0.1','0.6','-0.9'])
  assert.equal(double.lesson.steps.at(-1).formula,'x_1=x_2=3')
  assert.equal(double.lesson.steps[2].formula,'V=\\left(3,0\\right)')
  assert.equal(changeConditions(base,['1','0','1']).lesson.steps.at(-1).formula,'\\Delta=-4<0')
})

test('改题 · 保留问法和定义域，不把顶点题换成零点题或提前揭示结论',()=>{
  for(const ask of ['求顶点坐标','求与 x 轴的交点','求零点','画出图像','求最小值','求最值','求对称轴和最大值']){
    const base=original('已知二次函数 y=x²-2x+1，定义域为实数集，'+ask+'。')
    const next=changeConditions(base,[-2,4,-2],'vertex')
    assert.deepEqual(next.spec.asks,base.spec.asks)
    assert.equal(next.spec.graph,base.spec.graph)
    assert.equal(next.spec.real,true)
    assert.match(next.lesson.steps[1].title,/公式/)
    assert.match(next.lesson.steps[2].formula,/V=\\left\(1,0\\right\)/)
    assert.equal(next.lesson.steps[1].plotStage,'axis')
    assert.equal(next.lesson.steps[2].plotStage,'vertex')
    assert.equal(next.lesson.steps.at(-1).plotStage,/交点|零点|画出/.test(ask)?'roots':'vertex')
    if(ask.includes('最小值'))assert.match(words(next),/没有最小值/)
    const reopened=describeLesson(next.question,next.level,structuredClone(next.lesson))
    assert.equal(reopened.spec.strategy,'vertex')
  }
  const line=changeConditions(original('一次函数 y=-2x+4，求与 x 轴的交点。'),[0,'1/2',-3])
  assert.match(line.lesson.steps.at(-1).formula,/\(6,0\)/)
  assert.match(words(line),/上升.*零点为六/)
})

test('改题 · 两种函数讲法逐一核对 240 组开口、顶点、判别式与语句',()=>{
  const base=original(parabola)
  for(const a of [-2,-1,1,2])for(const h of [-2,-1,0,1,2])for(const k of [-4,-2,0,1,2,3]){
    for(const method of ['','vertex']){
      const doc=changeConditions(base,[a,-2*a*h,a*h*h+k],method)
      const {steps,visual}=doc.lesson
      assert.equal(visual.a,a)
      assert.equal(visual.a*h*h+visual.b*h+visual.c,k)
      assert.ok(steps[2].formula.endsWith('V=\\left('+h+','+k+'\\right)'))
      assert.ok(steps[3].formula.endsWith('='+(-4*a*k)))
      const speech=words(doc)
      assert.ok(speech.includes(a>0?'向上':'向下'))
      assert.ok(speech.includes(!k?'一个零点':a*k>0?'没有实数零点':'两个零点'))
    }
  }
})

test('改题 · 换底面端点和棱长重画射影，保留原题所求量和长度单位',()=>{
  const base=original(cube.replace('2 的','2 cm 的'),'高中')
  const next=changeConditions(base,['A1','B','3.5'])
  assert.match(next.question,/3\.5cm.*A₁B/)
  assert.equal(next.lesson.visual.to,'B')
  assert.equal(next.lesson.steps[2].formula,'\\theta=\\angle A_1BA')
  assert.match(next.lesson.steps[3].formula,/AB=3\.5.*A_1B=3\.5\\sqrt\{2\}/)
  assert.match(words(next),/三点五厘米.*连接 A 和 B.*顶点是 B.*根号二除以二/)
  assert.doesNotMatch(words(next),/根号三除以三/)
  assert.deepEqual(plan(next.lesson,1).map(s=>s.cue||s.waitForTeacher),['show_perpendicular','show_projection',true])
  for(const ask of ['的正弦值','的余弦值','的正切值','']){
    const source=original(cube.replace('的正弦值',ask),'高中')
    for(const foot of 'ABCD')for(const to of 'ABCD'){
      if(foot===to)continue
      const changed=changeConditions(source,[foot+'1',to,''])
      assert.equal(changed.spec.ask,source.spec.ask)
      assert.equal(changed.lesson.visual.symbolic,true)
      assert.equal(changed.lesson.steps[2].formula,'\\theta=\\angle '+foot+'_1'+to+foot)
      assert.equal(changed.lesson.steps.length,ask?5:6)
    }
  }
})

test('改题 · 分数纸带与板书同步，过密时明确退回普通板书',()=>{
  const base=original('计算 1/2 + 2/3','小学')
  const next=changeConditions(base,[2,5,1,4])
  assert.deepEqual(next.lesson.visual.values,[2,5,1,4])
  assert.equal(next.lesson.steps[1].formula,'\\frac{8}{20}+\\frac{5}{20}')
  assert.equal(next.lesson.steps.at(-1).formula,'\\frac{13}{20}')
  assert.match(words(next),/五份.*四份.*二十份.*二十分之十三/)
  const large=changeConditions(base,[1,7,1,8])
  assert.equal(large.lesson.visual.demo,undefined)
  assert.equal(large.lesson.steps.at(-1).formula,'\\frac{15}{56}')
  assert.doesNotMatch(words(large),/纸带/)
  for(const [op,den] of [['-',6],['×',6],['÷',3]]){
    const changed=changeConditions(original('计算 2/3 '+op+' 1/4','小学'),[1,2,1,3])
    assert.match(changed.lesson.steps.at(-1).formula,new RegExp(op==='÷'?'3.*2':'1.*'+den))
  }
})

test('改题 · 方程保留括号和平方；配方与公式法的解、重根和无实根一致',()=>{
  const linear=original('解方程 2(x-1)=4。')
  const next=changeConditions(linear,[3,2,15])
  assert.equal(next.question,'解方程 3(x-2)=15。')
  assert.match(next.lesson.steps.at(-1).formula,/x=7.*=15/)
  const base=original('解方程 2(x-1)²=4。')
  assert.deepEqual(base.spec.values,['2','1','4'])
  assert.match(changeConditions(base,[3,2,12],'square').question,/3\(x-2\)²=12/)
  const q=original('解方程 x²-5x+6=0。')
  for(const c of [8,9,10,7]){
    const byFormula=changeConditions(q,[6,c,0])
    const bySquare=changeConditions(q,[6,c,0],'square')
    assert.match(bySquare.lesson.steps[2].formula,new RegExp('='+String(9-c)+'$'))
    assert.equal(bySquare.lesson.steps.length,byFormula.lesson.steps.length)
    if(c===10)assert.match(words(bySquare),/没有实数解/)
    else if(c===7){
      for(const method of [byFormula,bySquare])assert.match(words(method),/根号二.*从三/)
    }else assert.equal(bySquare.lesson.steps.at(-1).formula,byFormula.lesson.steps.at(-1).formula)
  }
})

test('改题 · 拒绝零分母、退化、答案超范围、夹带表达式及不匹配的记录',()=>{
  for(const [q,values] of [[parabola,[0,2,3]],[parabola,['-1/0',2,3]],[parabola,['0.0001',1,2]],
    [parabola,['1/997','1/991',1]],[parabola,['x',1,2]],[parabola,['1;2',1,2]],['函数 y=x+1，求零点',[0,0,1]],
    [cube,['A1','A','3']],[cube,['D1','C','0']],[cube,['E1','B','1']],['计算 1/2+2/3',[1,0,1,6]],
    ['计算 1/2÷1/4',[1,2,0,4]],['解方程 2(x-1)=4。',[0,1,4]],['解方程 2x²+x=4',[0,1,4]]]){
    const base=original(q)
    const before=structuredClone(base)
    assert.throws(()=>changeConditions(base,values))
    assert.deepEqual(base,before)
  }
  const {lesson}=original(parabola)
  assert.equal(describeLesson('二次函数 y=x²-4x+3，求在 [3,5] 上的最小值。','初中',lesson),null)
  assert.equal(describeLesson(parabola,'初中',lesson,'指定其他讲法'),null)
  lesson.steps[1].needsReview=true
  assert.equal(describeLesson(parabola,'初中',lesson),null)
  delete lesson.steps[1].needsReview
  lesson.visual.a=-1
  assert.equal(describeLesson(parabola,'初中',lesson),null)
})

test('改题 · 连续生成不返回原题或上一组，且每组都能独立再打开',()=>{
  for(const q of [parabola,cube,'已知一次函数 y=-2x+4，求与 x 轴的交点。','计算 1/2 + 2/3','解方程 2(x-1)=4。','解方程 x²-5x+6=0。']){
    const base=original(q)
    let current=base
    for(let i=0;i<6;i++){
      const next=suggestVariant(base,current)
      assert.notEqual(next,base)
      assert.ok(!sameConditions(next.spec,current.spec))
      assert.ok(describeLesson(next.question,next.level,structuredClone(next.lesson)))
      assert.ok(plan(next.lesson,0,'continuous').every(s=>!s.warning&&s.text))
      current=next
    }
  }
})
