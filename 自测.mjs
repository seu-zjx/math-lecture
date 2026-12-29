import assert from 'node:assert/strict'
import test from 'node:test'
import './tests/reading.mjs'
import './tests/player.mjs'
import './tests/lessons.mjs'
import './tests/variants.mjs'
import {localSolve} from './public/local.js'
import {solveEquation} from './public/equation.js'
import {handleApi,verify,validWave} from './api.mjs'
import {checkResult} from './public/diagnostics.js'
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
   return new Response(wave(),{headers:{'Content-Type':'audio/wav'}})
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

function wave(){
 const b=Buffer.alloc(100)
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8)
 b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
 b.writeUInt32LE(24000,24);b.writeUInt32LE(48000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34)
 b.write('data',36);b.writeUInt32LE(b.length-44,40)
 return b
}
test('不把空壳、断帧、被截断的文件当成已合成音频',()=>{
 const b=wave()
 assert.ok(validWave(b))
 assert.equal(validWave(b.subarray(0,-1)),false)
 b.writeUInt32LE(0xffffffff,4);b.writeUInt32LE(0xffffffff,40)
 assert.ok(validWave(b))
 assert.equal(validWave(b.subarray(0,-1)),false)
 b.writeUInt32LE(0,40)
 assert.equal(validWave(b),false)
 assert.equal(validWave(Buffer.alloc(100)),false)
})
test('验证模型列表不代表已验证三项服务；区分服务错误与题意不明',async t=>{
 let response
 t.mock.method(globalThis,'fetch',async(url,options)=>{
   if(url.endsWith('/models')){assert.equal(options.method,'GET');assert.equal(options.body,undefined)}
   return response()
 })
 const key='only-test'
 response=()=>Response.json({data:[{id:'deepseek-flash'}]})
 assert.deepEqual(await verify(key),{flash:true})
 response=()=>Response.json({data:[{id:'other'}]})
 assert.deepEqual(await verify(key),{flash:false})
 response=()=>Response.json({})
 await assert.rejects(verify(key),{code:'format'})
 for(const [status,code] of [[401,'auth'],[402,'balance'],[403,'permission'],[408,'timeout'],[429,'rate_limit'],[503,'upstream'],[504,'timeout']]){
   response=()=>new Response('not for classroom: '+key,{status})
   for(const query of [()=>verify(key),()=>handleApi('/api/voice',{text:'测试'},key)]){
     await assert.rejects(query(),err=>err.code===code&&err.status===status&&!err.message.includes(key))
   }
 }
 response=()=>{throw Error('offline')}
 await assert.rejects(verify(key),{code:'network'})
 response=()=>Response.json({choices:[{message:{content:'{"clarify":"请补充边长。"}'}}]})
 await assert.rejects(handleApi('/api/solve',{text:'求面积',stage:'小学'},key),{code:'clarify'})
})
test('内置检查标明识图歧义与未检出核对答案的解题结果',()=>{
 assert.equal(checkResult('read',{text:'解方程 4x + 7 = 39'})[0],'ok')
 assert.equal(checkResult('read',{text:'4x+7=39',uncertain:'数字模糊'})[0],'review')
 assert.equal(checkResult('solve',{steps:[{formula:'x=80',body:''}]})[0],'review')
 assert.equal(checkResult('solve',{steps:[{formula:'x=8',body:''}]})[0],'ok')
})
