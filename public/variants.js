// Never rewrite a teacher's prose, LaTeX or recorded sentences by substitution.
// Build a complete, checked question, then run the same offline solver as for
// a new lesson. This also regenerates the timeline and the diagram's cues.
import {localProblem} from './local.js'
import {equationProblem} from './equation.js'
import {prepareSteps,plan} from './segments.js'

const parse=(text,level,strategy)=>localProblem(text,level,strategy)||equationProblem(text,level,strategy)
const requireThat=(valid,message)=>{if(!valid)throw Error(message)}

export function describeLesson(question,level,lesson,method){
  if(method||lesson.steps.some(s=>s.needsReview))return null
  const result=parse(question,level,lesson.strategy)
  if(!result||result.lesson.title!==lesson.title||result.lesson.steps.length!==lesson.steps.length)return null
  const {spec,lesson:{visual}}=result
  // A similar title is not enough to enable a slider on an imported diagram.
  const keys={function:['a','b','c'],cube:['from','to','edge'],none:['demo']}[visual.type]
  if(lesson.visual.type!==visual.type||keys.some(k=>visual[k]!==lesson.visual[k]))return null
  if(visual.demo==='fraction'&&lesson.visual.values&&visual.values.some((v,i)=>v!==lesson.visual.values[i]))return null
  if(spec.kind==='equation'&&(!spec.values.length||spec.values.length>12))return null
  return {question,level,lesson,spec}
}

export function methods(spec){
  if(!spec.quadratic)return []
  return spec.kind==='function'?[['','配方法'],['vertex','顶点公式法']]:[['','公式法'],['square','配方法']]
}

const sameValues=(a,b)=>a.kind===b.kind&&a.values.length===b.values.length&&a.values.every((v,i)=>v===b.values[i])
export function sameConditions(a,b){
  return (a.strategy||'')===(b.strategy||'')&&sameValues(a,b)
}

function coefficient(v){
  requireThat(/^[+-]?(?:\d{1,5}(?:\.\d{1,3})?|\.\d{1,3}|\d{1,5}\/[1-9]\d{0,3})$/.test(v),
    '系数可填整数、最多三位小数或分数（如 -1/2），分母必须为正。')
  const [n,d=1]=v.split('/').map(Number)
  return d===1||!n?String(n):n+'/'+d
}

export function functionExpression([a,b,c]){
  let expr=''
  for(const [n,x] of [[a,'x²'],[b,'x'],[c,'']]){
    if(n==='0')continue
    const sign=n[0]==='-'?'-':expr?'+':'',abs=n.replace(/^-/,'')
    expr+=sign+(abs==='1'&&x?'':abs)+x
  }
  return 'y='+expr
}

function functionText(spec,values){
  const [a,b,c]=values.map(coefficient)
  if(spec.quadratic)requireThat(a!=='0','二次项系数 a 不能为 0，原题是二次函数。')
  else requireThat(a==='0'&&b!=='0','一次函数的斜率不能为 0。')
  const tasks=[]
  if(spec.asks.length)tasks.push('求'+spec.asks.join('、').replace(/、([^、]+)$/,'和$1'))
  if(spec.graph)tasks.push('画出图像')
  return '已知'+(spec.quadratic?'二':'一')+'次函数 '+functionExpression([a,b,c])+(spec.real?'，定义域为实数集':'')+'，'+tasks.join('，并')+'。'
}

function cubeText(spec,[from,to,edge]){
  requireThat(/^[ABCD]1$/.test(from)&&/^[ABCD]$/.test(to)&&from[0]!==to,'请选择不在同一条竖棱上的两个端点。')
  requireThat(!edge||/^(?:\d{1,5}(?:\.\d{1,4})?|\.\d{1,4})$/.test(edge)&&+edge>0&&+edge<=10000,
    '棱长须大于 0、不超过 10000，最多四位小数。留空表示未知棱长。')
  const given=edge?'棱长为 '+Number(edge)+spec.unit+' 的':''
  const ask=spec.ask==='角度'?'':'的'+spec.ask
  return '在'+given+'正方体 ABCD-A₁B₁C₁D₁ 中，求直线 '+from[0]+'₁'+to+' 与平面 ABCD 所成角'+ask+'。'
}

function fractionText(spec,values,level){
  requireThat(values.every(v=>/^\d{1,4}$/.test(v)),'请填 0 到 9999 之间的整数。')
  const [a,b,c,d]=values.map(Number)
  requireThat(b&&d,'分母不能为 0。')
  requireThat(spec.op!=='÷'||c,'除数不能为 0。')
  requireThat(level!=='小学'||spec.op!=='-'||a*d>=c*b,'小学减法请让第一个分数不小于第二个。')
  return '计算 '+a+'/'+b+' '+spec.op+' '+c+'/'+d
}

function equationText(spec,values){
  requireThat(values.every(v=>/^\d{1,6}$/.test(v)),'请填非负整数，保留原式的运算符与括号。')
  const expr=values.reduce((s,v,i)=>s+Number(v)+spec.parts[i+1],spec.parts[0])
  return '解'+(spec.category?'一元'+spec.category:'')+'方程 '+expr.replaceAll('^2','²').replaceAll('*','×')+'。'
}

const render={function:functionText,cube:cubeText,fraction:fractionText,equation:equationText}
export function changeConditions(base,inputs,strategy=''){
  const {level,spec}=base
  requireThat(inputs.length===spec.values.length,'条件数不匹配。')
  requireThat(!strategy||methods(spec).some(([id])=>id===strategy),'请选用本题支持的解法。')
  const values=inputs.map(v=>String(v).normalize('NFKC').replace(/[−–]/g,'-').trim())
  const question=render[spec.kind](spec,values,level)
  const result=parse(question,level,strategy)
  requireThat(result&&result.spec.kind===spec.kind&&result.spec.quadratic===spec.quadratic,
    spec.kind==='function'?'系数超出可精确计算的范围，请减小数值或简化分母。':'无法按原题型求解，请检查除数、次数和数值范围。')
  if(sameConditions(spec,result.spec))return base
  const {lesson}=result
  if(strategy)lesson.strategy=strategy
  prepareSteps(lesson,'local')
  requireThat(!plan(lesson,0,'continuous').some(s=>s.warning),'存在无法安全朗读的数值，请简化条件。')
  return {question:sameValues(spec,result.spec)?base.question:question,level,...result}
}

// Prefer one changed condition at a time. On a parabola cycle through a
// tangent, no intersection and two intersections, whenever representable.
function* candidates(spec){
  const {kind,values}=spec
  const replace=(i,n)=>values.with(i,String(n))
  if(kind==='cube'){
    const foot='ABCD'.indexOf(values[0][0])
    const order=[2,1,3].map(i=>'ABCD'[(foot+i)%4])
    for(const to of order)if(to!==values[1])yield replace(1,to)
    return
  }
  if(kind==='function'){
    const [a,b,c]=values.map(v=>{const [n,d=1]=v.split('/');return +n/d})
    if(a){
      const tangent=b*b/(4*a)
      const targets=[tangent,tangent+a,tangent-4*a,tangent-a]
      const start=targets.indexOf(c)
      for(let i=1;i<=targets.length;i++)yield replace(2,targets[(start+i)%targets.length])
    }else yield replace(2,c-b)
    for(const offset of [1,2,-1,-2])yield replace(2,c+offset)
    const lead=a?0:1,v=values[lead]
    yield replace(lead,v.startsWith('-')?v.slice(1):'-'+v)
    return
  }
  if(kind==='fraction'){
    for(const i of [0,2])if(+values[i]+1<+values[i+1])yield replace(i,+values[i]+1)
    for(const d of [3,4,6,2,5,10,12,8])if(d>+values[0]&&d!==+values[3])yield replace(1,d)
  }
  for(let i=values.length-1;i>=0;i--){
    for(const offset of [1,2,-1,-2,3,-3])yield replace(i,+values[i]+offset)
  }
}

export function suggestVariant(base,current){
  for(const values of candidates(current.spec)){
    let next
    try{next=changeConditions(base,values,current.spec.strategy)}catch{continue}
    if(sameValues(next.spec,base.spec)||sameValues(next.spec,current.spec))continue
    if(current.lesson.visual.demo==='fraction'&&next.lesson.visual.demo!=='fraction')continue
    return next
  }
  throw Error('没有找到合适的变式，请点「改条件」手动调整。')
}
