// Conservative classroom pronunciation, not a CAS. Unsupported notation needs a
// teacher's spoken replacement, never a best guess or a raw TeX command in TTS.
export const readingVersion=1
const digits='零一二三四五六七八九'
function check(ok,message='有未识别的数学符号，请改写为口语。'){
  if(!ok)throw Error(message)
}
function number(value){
  const [whole,decimal]=value.split('.')
  check(/^\d{1,12}$/.test(whole)&&!/^0\d/.test(whole),'请核对数字和位数。')
  let text='',zero=false
  for(let i=0;i<whole.length;i++){
    const n=Number(whole[i]),pos=whole.length-i-1
    if(n){
      if(zero&&text)text+='零'
      if(n!==1||pos%4!==1||text)text+=digits[n]
      text+=' 十百千'[pos%4].trim()
      zero=false
    }else zero=true
    if(pos&&pos%4===0&&Number(whole.slice(Math.max(0,i-3),i+1)))text+=pos===4?'万':'亿'
  }
  return (text||'零')+(decimal?'点'+[...decimal].map(d=>digits[d]).join(''):'')
}

function normalize(raw){
  return raw.replace(/[−﹣–]/g,'-').replace(/⟂/g,'⊥').replace(/\\(?:left|right|displaystyle)\b/g,'')
    .replace(/\\(?:,|;|quad\b|!)/g,' ').replace(/\\(?:\(|\)|\[|\])|\$/g,'')
    .replace(/\\text\{\s*(平面|直线)\s*\}/g,'$1 ')
    .replace(/\\(?:mathrm|text)\{(cm|mm|dm|m|km)\}/g,'$1')
    .replace(/\^(\{\\circ\}|\\circ)/g,'°')
    .replace(/\\(dfrac|tfrac|frac|sqrt|angle|perp|times|cdot|div|in|leq?|geq?|prime)(?![a-zA-Z])/g,(_,op)=>({
      frac:'⁄',dfrac:'⁄',tfrac:'⁄',sqrt:'√',angle:'∠',perp:'⊥',times:'×',cdot:'×',
      div:'÷',in:'∈',le:'≤',leq:'≤',ge:'≥',geq:'≥',prime:'′'
    })[op])
    .replace(/([a-zA-Z])([ₙ₀-₉₊₋]+)/g,(_,base,sub)=>base+'_{'+[...sub].map(c=>'n0123456789+-'['ₙ₀₁₂₃₄₅₆₇₈₉₊₋'.indexOf(c)]).join('')+'}')
    .replace(/⁻¹/g,'^{-1}').replace(/²/g,'^2').replace(/³/g,'^3')
    .replace(/\^\{([23])\}/g,'^$1').replace(/_\{(\d)\}/g,'_$1')
    .replace(/（/g,'(').replace(/）/g,')').replace(/[′’]/g,"'")
    .replace(/\s+/g,' ')
}
const letter=s=>s==='x'?'艾克斯':s==='y'?'歪':s
const point=s=>s[0]+(s.length>1?' '+digits[s.at(-1)]:'')
const relation={'=':'等于','≤':'小于等于','≥':'大于等于','<':'小于','>':'大于'}

// Numeric fractions, explicit products and coefficient juxtaposition. Parentheses
// and unary minus bind at different levels: -3² and (-3)² have distinct trees.
function expression(src){
  let i=0
  const peek=()=>src[i]||''
  function take(s){
    if(peek()!==s)return false
    i++;return true
  }
  function group(open,close){
    check(take(open))
    const node=sum()
    check(take(close))
    return node
  }
  function atom(){
    if(peek()==='(')return {op:'group',arg:group('(',')')}
    if(take('⁄'))return {op:'frac',left:group('{','}'),right:group('{','}')}
    if(take('√')){
      const grouped=peek()==='{'||peek()==='('
      const arg=peek()==='{'?group('{','}'):peek()==='('?group('(',')'):atom()
      check(grouped||peek()!=='^','请用括号说明根号范围。')
      return {op:'sqrt',arg}
    }
    const match=src.slice(i).match(/^\d+(?:\.\d+)?/)
    if(match){i+=match[0].length;return {op:'num',value:match[0]}}
    check(/[a-z]/.test(peek()))
    return {op:'letter',value:src[i++]}
  }
  function power(){
    const arg=atom()
    if(!take('^'))return arg
    check(peek()==='2'||peek()==='3','请确认指数的范围和读法。')
    return {op:'power',arg,n:src[i++]}
  }
  function signed(){
    return take('-')?{op:'minus',arg:power()}:power()
  }
  function unit(){
    const left=signed()
    if(!take('/'))return left
    const right=power()
    check((left.op==='num'||left.op==='minus'&&left.arg.op==='num')&&right.op==='num'&&!/[a-z(/]/.test(peek()),'请核对分子、分母的范围。')
    return {op:'frac',left,right}
  }
  function product(){
    let left=unit()
    while(peek()){
      if(/[×*÷]/.test(peek())){
        const op=src[i++]
        left={op,left,right:unit()}
      }else if(/[a-z(√]/.test(peek())&&['num','minus','frac'].includes(left.op)){
        left={op:'coef',left,right:power()}
      }else break
    }
    return left
  }
  function sum(){
    let left=product()
    while(peek()==='+'||peek()==='-')left={op:src[i++],left,right:product()}
    return left
  }
  let tree=sum()
  if(relation[peek()])tree={op:src[i++],left:tree,right:sum()}
  check(i===src.length)
  return tree
}

const simple=t=>t.op==='num'||t.op==='letter'
function readNode(t){
  if(t.op==='num')return number(t.value)
  if(t.op==='letter')return letter(t.value)
  if(t.op==='group'){
    if(simple(t.arg)||t.arg.op==='minus'&&simple(t.arg.arg))return readNode(t.arg)
    return '左括号，'+readNode(t.arg)+'，右括号'
  }
  if(t.op==='minus')return simple(t.arg)||t.arg.op==='frac'?'负'+readNode(t.arg):readNode(t.arg)+'的相反数'
  if(t.op==='power')return readNode(t.arg)+(t.n==='2'?'的平方':'的立方')
  if(t.op==='sqrt'){
    const a=t.arg
    if(simple(a))return '根号'+readNode(a)
    if(a.op==='+'&&a.left.op==='power'&&a.right.op==='power')
      return '先把'+readNode(a.left)+'和'+readNode(a.right)+'相加，再把这个和开平方'
    return '根号下，'+readNode({op:'group',arg:a})
  }
  const a=readNode(t.left),b=readNode(t.right)
  if(t.op==='frac'){
    check(t.right.op!=='num'||Number(t.right.value)!==0,'分母不能为零，请核对板书。')
    if(simple(t.right)&&simple(t.left))return b+'分之'+a
    if(simple(t.right)&&t.left.op==='minus'&&simple(t.left.arg))return '负'+b+'分之'+readNode(t.left.arg)
    const wrap=(node,text)=>simple(node)||node.op==='sqrt'&&simple(node.arg)?text:'左括号，'+text+'，右括号'
    return wrap(t.left,a)+'除以'+wrap(t.right,b)
  }
  if(t.op==='coef')return a+'倍的'+b
  return a+(relation[t.op]||{'+':'加','-':'减去','*':'乘以','×':'乘以','÷':'除以'}[t.op])+b
}

function readRun(input,previous){
  check(!/\d\s+\d/.test(input),'请核对空格两侧的数字。')
  const s=input.replace(/\s/g,'')
  if(!s)return ''
  check(s.length<=256,'算式太长，请分句核对读音。')
  if(/^[a-z]\^(?:\{-1\}|-1)\(/.test(s))throw Error('请区分反函数与倒数，写出实际读法。')
  let m=s.match(/^([a-z])'\(([a-z])\)$/)
  if(m)return '函数 '+m[1]+' 在 '+letter(m[2])+' 处的导数'
  m=s.match(/^([a-z])_\{n(?:([+-])(\d+))?\}$/)
  if(m)return '数列 '+m[1]+' 的第 n'+(m[2]?(m[2]==='+'?' 加':' 减')+number(m[3]):'')+'项'
  m=s.match(/^([a-z])∈([\[(])(-?\d+(?:\.\d+)?)[,，](-?\d+(?:\.\d+)?)([)\]])$/)
  if(m){
    const bound=n=>readNode(expression(n))
    return letter(m[1])+(m[2]==='['?'大于等于':'大于')+bound(m[3])+'，并且'+(m[5]===']'?'小于等于':'小于')+bound(m[4])
  }
  m=s.match(/^(-?\d+(?:\.\d+)?)(°|(?:[cdk]?m|mm)(?:\^[23])?)$/)
  if(m){
    const [unit,exponent]=m[2].split('^')
    const prefix=exponent==='2'?'平方':exponent==='3'?'立方':''
    return readNode(expression(m[1]))+prefix+({cm:'厘米',dm:'分米',km:'千米',m:'米',mm:'毫米','°':'度'})[unit]
  }
  m=s.match(/^(∠?)((?:[A-Z](?:_?\d)?){1,4})(⊥?)$/)
  if(m){
    const labels=m[2].match(/[A-Z](?:_?\d)?/g).map(point)
    if(m[1]){check(labels.length===3&&!m[3],'请核对角的三个点名。');return '角 '+labels.join('、')+'，顶点是 '+labels[1]}
    if(m[3])check(labels.length===2,'请核对垂直关系。')
    return (m[3]&&!previous.endsWith('直线')?'直线 ':'')+labels.join(' ')+(m[3]?' 垂直于':'')
  }
  return readNode(expression(s))
}

export function checkSpoken(text){
  if(!text?.trim())return '请填写能直接说出口的朗读稿。'
  if(text.length>5000)return '一段朗读稿不能超过 5000 字。'
  if(/[^\p{Script=Han}a-zA-Z0-9\s，、。？！：；…“”‘’《》,.?!:;·]/u.test(text)||/\b(?:DEBUG|TODO|undefined|NaN)\b/i.test(text))
    return '请用口语替换公式、标记或调试文字。'
  return ''
}

export function pronounce(raw){
  try{
    const base=normalize(String(raw??''))
    // Preserve punctuation outside expressions (including decimal points).
    const text=base.replace(/[a-zA-Z]\s*∈\s*[(\[]\s*-?[\d.]+\s*[,，]\s*-?[\d.]+\s*[)\]]|(?:[a-zA-Z0-9°∠⊥√⁄+\-×÷*/=<≤>≥^_{}()'\\]|\.(?=\d))(?:[a-zA-Z0-9°∠⊥√⁄+\-×÷*/=<≤>≥^_{}()'\\ ]|\.(?=\d))*/g,
      (run,at)=>readRun(run,base.slice(0,at).trimEnd())+(run.endsWith(' ')?' ':'')).trim()
    const warning=checkSpoken(text)
    return {text:warning?'':text,warning}
  }catch(e){
    return {text:'',warning:e.message}
  }
}
