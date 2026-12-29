import assert from 'node:assert/strict'
import test from 'node:test'
import {localSolve} from './public/local.js'
import {solveEquation} from './public/equation.js'
import {handleApi} from './api.mjs'
const solve=(q,grade)=>localSolve(q,grade)||solveEquation(q,grade)
const samples=[
 ['小学','计算 2/3 + 1/4','none','11'],
 ['初中','解方程 2(x-1)=4。','none','3'],
 ['初中','解方程 x²-5x+6=0。','none','2'],
 ['初中','已知二次函数 y=x²-6x+5，求顶点坐标和对称轴。','function','4'],
 ['高中','在正方体 ABCD-A1B1C1D1 中，求直线 B1D 与平面 ABCD 所成角的正弦值。','cube','3']
]
for(const [level,text,kind,symbol] of samples)test(text,()=>{
 const lesson=solve(text,level)
 assert.equal(lesson.visual.type,kind)
 assert.ok(lesson.steps.length>=2)
 assert.ok(lesson.steps.some(s=>s.formula.includes(symbol)))
 for(const s of lesson.steps)assert.ok(s.title&&s.body&&s.speech)
})
test('未支持的条件不能直接套模板',()=>{
 for(const q of ['x+y=9','已知二次函数 y=x²-2x+1，求在[3,5]上的最小值。','2/3÷0/3','解方程 x^3=9','在正方体 ABCD-A₁B₁C₁D₁ 中，求 A₁A 与底面所成角。']){
   assert.equal(solve(q,'高中'),null,q)
 }
})
test('模拟在线读题、生成与语音，隔离外网',async t=>{
 const steps=[1,2,3].map(i=>({title:'步骤'+i,hint:'观察',body:'代入',formula:'1+1=2',speech:'一加一等于二'}))
 let status=200
 t.mock.method(globalThis,'fetch',async(url,o)=>{
  assert.equal(new URL(url).hostname,'api.deepseek.com')
  assert.equal(o.headers.Authorization,'Bearer test-only')
  const body=JSON.parse(o.body)
  if(status===401)return new Response(null,{status})
  if(url.endsWith('/tts')){
   const wav=Buffer.alloc(100);wav.write('RIFF');wav.write('WAVE',8)
   return new Response(wav,{headers:{'Content-Type':'audio/wav'}})
  }
  const doc=body.messages[1].content.length>1?{text:'1+1'}:{title:'加法',steps,visual:{type:'none'}}
  return Response.json({choices:[{message:{content:JSON.stringify(doc)}}]})
 })
 const run=(name,body)=>handleApi('/api/'+name,{stage:'小学',...body},'test-only')
 assert.equal((await run('read',{image:'data:image/jpeg;base64,eA=='})).data.text,'1+1')
 assert.equal((await run('solve',{text:'1+1'})).data.steps.length,3)
 assert.equal((await run('voice',{text:'本步'})).type,'audio/wav')
 status=401
 await assert.rejects(run('solve',{text:'1+1'}),err=>err.message.includes('DeepSeek')&&!err.message.includes('test-only'))
})
