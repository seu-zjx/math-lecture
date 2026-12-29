import test from 'node:test'
import assert from 'node:assert/strict'
import {pronounce,checkSpoken} from '../public/reading.js'
import {plan,prepareSteps,splitSpeech} from '../public/segments.js'

// These are transcript assertions, not a substitute for the teachers' blind listening test.
const samples={
  小学:[
    ['2/3 + 1/4','三分之二加四分之一'],
    ['5/6 - 2/7','六分之五减去七分之二'],
    ['\\frac{3}{5} \\times \\frac{4}{9}','五分之三乘以九分之四'],
    ['1/4 ÷ 3/5','四分之一除以五分之三'],
    ['2.5 cm² 与 30°','二点五平方厘米 与 三十度'],
    ['10.08 mm²','十点零八平方毫米'],
    ['12.03 m³','十二点零三立方米'],
    ['90°','九十度'],
    ['135^{\\circ}','一百三十五度'],
    ['一共有 10005 个。','一共有 一万零五 个。']
  ],
  初中:[
    ['−3² 与 (−3)²','三的平方的相反数 与 负三的平方'],
    ['-5^2 与 (-5)^2','五的平方的相反数 与 负五的平方'],
    ['-12^{2} 与 (-12)^{2}','十二的平方的相反数 与 负十二的平方'],
    ['x² − 4x + 3 = 0','艾克斯的平方减去四倍的艾克斯加三等于零'],
    ['x^2-7x+6=0','艾克斯的平方减去七倍的艾克斯加六等于零'],
    ['2x²+5x-8=0','二倍的艾克斯的平方加五倍的艾克斯减去八等于零'],
    ['√(a²+b²)','先把a的平方和b的平方相加，再把这个和开平方'],
    ['\\sqrt{3^2+4^2}','先把三的平方和四的平方相加，再把这个和开平方'],
    ['√(5²+12²)','先把五的平方和十二的平方相加，再把这个和开平方'],
    ['\\frac{\\sqrt{3}}{3}','根号三除以三']
  ],
  高中:[
    ['∠A₁CA','角 A 一、C、A，顶点是 C'],
    ['\\angle B_1DB','角 B 一、D、B，顶点是 D'],
    ['∠C1BC','角 C 一、B、C，顶点是 B'],
    ['A₁A ⟂ 平面 ABCD','直线 A 一 A 垂直于 平面 A B C D'],
    ['B_1B\\perp\\text{平面 }ABCD','直线 B 一 B 垂直于平面 A B C D'],
    ['D1D⊥平面 ABCD','直线 D 一 D 垂直于平面 A B C D'],
    ['aₙ₊₁','数列 a 的第 n 加一项'],
    ['b_{n+2}','数列 b 的第 n 加二项'],
    ['cₙ₋₃','数列 c 的第 n 减三项'],
    ['x ∈ [−2, 3)','艾克斯大于等于负二，并且小于三'],
    ['x\\in(0,5]','艾克斯大于零，并且小于等于五'],
    ['x∈[-1,4]','艾克斯大于等于负一，并且小于等于四'],
    ['f′(x)','函数 f 在 艾克斯 处的导数'],
    ["g'(t)",'函数 g 在 t 处的导数'],
    ['h\\prime(x)','函数 h 在 艾克斯 处的导数']
  ]
}
for(const [stage,pairs] of Object.entries(samples))test(stage+' · '+pairs.length+' 组数学口语化',()=>{
  for(const [input,text] of pairs)assert.deepEqual(pronounce(input),{text,warning:''},input)
})
test('不猜反函数、分母范围、未知命令；原始标记不送入语音',()=>{
  for(const s of ['f⁻¹(x)','g^{-1}(t)','h^-1(x)','1/2x','2/0','1/0.0','12 34','\\notknown{a}','\\sqrt{3','a_n+1','√a²','∠AC','***','DEBUG','x^20']){
    assert.ok(pronounce(s).warning,s)
    assert.equal(pronounce(s).text,'',s)
  }
  assert.ok(checkSpoken('x_1 * 2'))
  assert.equal(checkSpoken('函数 f 的反函数在此处的值。'),'')
})
test('旧稿单段兼容；新稿提问停顿，改动保留其余读音；忽略未登记动作',()=>{
  const s={speech:'连接 A 和 C。这是谁的射影？',hint:'你发现了什么？'}
  const doc={steps:[s,{speech:'f⁻¹(x)'}],visual:{type:'cube'}}
  prepareSteps(doc,'saved')
  assert.equal(plan(doc).length,1)
  prepareSteps(doc,'online')
  assert.equal(plan(doc)[1].waitForTeacher,true)
  assert.equal(plan(doc)[1].needsReview,true)
  assert.equal(plan(doc,0,'hint')[0].text,s.hint)
  assert.match(plan(doc,0,'continuous').at(-1).warning,/反函数/)
  s.segments[1].spoken='请指出射影。'
  s.segments[0].onStart='show_projection';s.segments[1].onStart='unknown'
  assert.deepEqual(plan(doc).map(x=>x.cue),['show_projection',''])
  s.segments=splitSpeech('先观察。这是谁的射影？',s.segments)
  assert.deepEqual(plan(doc).map(x=>x.text),['先观察。','请指出射影。'])
  assert.equal(plan(doc)[0].cue,'')
})
test('自编提问期间不展示本步答案，教师继续再展开',()=>{
  const lesson={steps:[{speech:'先来观察。结果是多少？答案是七。'}],visual:{type:'none'}}
  prepareSteps(lesson,'manual')
  const items=plan(lesson)
  assert.deepEqual(items.map(x=>x.holdBoard),[true,true,false])
  assert.deepEqual(items.map(x=>x.revealBoard),[false,false,true])
  assert.deepEqual(items.map(x=>x.waitForTeacher),[false,true,false])
})
