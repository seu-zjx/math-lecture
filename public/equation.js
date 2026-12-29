// Parse only polynomials in x with numeric divisors. Unknown input is passed
// back to the caller. No expression in the problem is executed as JavaScript.
const step=(title,hint,body,formula,speech=body)=>({title,hint,body,formula,speech})
const lesson=(title,steps)=>({title,steps,visual:{type:'none'}})
const gcd=(a,b)=>b ? gcd(b,a%b) : Math.abs(a)
function frac(n,d=1){
  if(d<0){d=-d;n=-n}
  const g=gcd(n,d)
  return d===g ? String(n/g) : (n<0?'-':'')+'\\frac{'+Math.abs(n/g)+'}{'+d/g+'}'
}
function spoken(s){
  return s.replace(/\\frac\{(\d+)\}\{(\d+)\}/g,'$2分之$1').replace('-','负')
}
function polynomial(a,b,c){
  let s=''
  for(const [k,v] of [[a,'x^2'],[b,'x'],[c,'']]){
    if(k)s+=(k<0?'-':s?'+':'')+(v&&Math.abs(k)===1?'':Math.abs(k))+v
  }
  return s||'0'
}

// [quadratic, linear, constant, common denominator]
function parse(src){
  if(!src||src.length>96)return null
  let i=0
  const make=(a,b,c,d)=>{
    if(!(d>0)||Math.max(Math.abs(a),Math.abs(b),Math.abs(c),d)>1e6)throw Error()
    const g=gcd(gcd(a,b),gcd(c,d))
    return [a/g,b/g,c/g,d/g]
  }
  function atom(){
    let p
    if(src[i]==='('){
      i++;p=expr()
      if(src[i++]!==')')throw Error()
    }else if(src[i]==='x'){
      i++;p=[0,1,0,1]
    }else{
      const start=i
      while(i<src.length&&src[i]>='0'&&src[i]<='9')i++
      if(i===start)throw Error()
      p=make(0,0,Number(src.slice(start,i)),1)
    }
    if(src[i]==='^'){
      if(src[++i]!=='2')throw Error()
      i++
      p=times(p,p)
    }
    return p
  }
  function times([a,b,c,d],[e,f,g,h]){
    if(a*e||a*f+b*e)throw Error()
    return make(a*g+b*f+c*e,b*g+c*f,c*g,d*h)
  }
  function product(){
    let z=atom()
    while(i<src.length&&'*/x('.includes(src[i])){
      if(src[i]==='/'){
        i++
        const [a,b,c,d]=atom()
        if(a||b||!c||['x','('].includes(src[i]))throw Error()
        z=times(z,[0,0,d*Math.sign(c),Math.abs(c)])
      }else{
        if(src[i]==='*')i++
        z=times(z,atom())
      }
    }
    return z
  }
  function expr(){
    let z=[0,0,0,1]
    do{
      const sign=src[i]==='-'?-1:1
      if(src[i]==='-'||src[i]==='+')i++
      const [a,b,c,d]=z,[e,f,g,h]=product()
      z=make(a*h+sign*d*e,b*h+sign*d*f,c*h+sign*d*g,d*h)
    }while(src[i]==='-'||src[i]==='+')
    return z
  }
  try {
    const z=expr()
    return i===src.length?z:null
  }catch{return null}
}

function elementary(left,right) {
  if(/^\d+$/.test(left))[left,right]=[right,left]
  if(!/^\d+$/.test(right))return null
  const m=left.match(/^(?:x([+\-*/])(\d+)|(\d+)([+\-*]?)x)$/)
  if(!m)return null
  const n=Number(m[2]||m[3]),v=Number(right)
  if(n>9999||v>9999)return null
  const op=m[1]||m[4]||'*'
  const reverse=!m[1]&&op==='-'
  if((op==='/'||op==='*')&&!n)return null
  const p=op==='+'?v-n:op==='-'?(reverse?n-v:v+n):op==='*'?v:v*n
  const q=op==='*'?n:1
  if(p<0)return null
  const calc=reverse?n+'-'+v:v+({'+':'-','-':'+','*':'\\div ','/':'\\times '})[op]+n
  const body=reverse?'被减数减去差，得到减数。':({'+':'从和里减去已知加数。','-':'把差与减数相加，得到被减数。','*':'把积除以已知的非零因数。','/':'把商乘以除数，得到被除数。'})[op]
  const val=frac(p,q)
  const show=x=>x.replace('*','\\times ').replace('/','\\div ')
  return lesson('一步方程',[
    step('找未知数','未知数在算式的哪个位置？','先认清已知数和运算符号，再想怎样倒过来算。',show(left)+'='+v),
    step('用逆运算还原','哪种运算能还原前一步？',body,'x='+calc),
    step('代回原式','把结果换回去，两边相等吗？','把算出的数代入原等式，左边与右边相等。','x='+val+',\\quad '+show(left).replace('x','('+val+')').replace(/(\d)\(/,'$1\\times(')+'='+v,'未知数等于'+spoken(val)+'。代入后，两边都等于'+v+'。')
  ])
}

function solvePolynomial(lhs,rhs,l,r,category,strategy){
  const d=l[3]*r[3]/gcd(l[3],r[3])
  let [a,b,c]=[0,1,2].map(i=>l[i]*(d/l[3])-r[i]*(d/r[3]))
  if(Math.max(Math.abs(a),Math.abs(b),Math.abs(c))>10000||(!a&&!b))return null
  if(category==='一次'&&(a||l[0]||r[0])||category==='二次'&&!a)return null
  const show=s=>s.replace(/\*/g,'\\times ').replace(/\//g,'\\div ')
  const steps=[step('读出等式','未知数出现在哪些位置？','看清括号、次数和两边的符号。后面的每一次变形都要保持等式成立。',show(lhs)+'='+show(rhs))]
  if(d!==1||/[()]/.test(lhs+rhs))steps.push(step('整理等式','括号外的系数要乘几项？',d===1?'分配括号外的因数，逐项相乘并合并同类项。':'等式两边同乘 '+d+'，整理为整数系数形式。',polynomial(...l.slice(0,3).map(n=>n*(d/l[3])))+'='+polynomial(...r.slice(0,3).map(n=>n*(d/r[3])))))
  if(!a){
    const root=frac(-c,b)
    // The x² terms can cancel across the equals sign. Substitute x=-c/b
    // into the original left side, not just its remaining linear part.
    const value=frac(l[0]*c*c-l[1]*c*b+l[2]*b*b,l[3]*b*b)
    steps.push(step('把同类项放在一起','怎样让等式的一边只剩含未知数的项？','将未知数项集中到左边，常数项集中到右边，移项时注意变号。',polynomial(0,b,0)+'='+(-c)),
      step('把系数化为一','要让未知数单独留下，两边应同除以什么？','等式两边同除以未知数的非零系数，结果化简。','x=\\frac{'+(-c)+'}{'+b+'}='+root,'除以系数后，未知数等于'+spoken(root)+'。'),
      step('验根','将这个数代回原等式，左右两边各是多少？','把求得的值代回原方程，两边的值相等，所以它是原方程的解。','x='+root+'\\quad\\Longrightarrow\\quad \\text{左边}=\\text{右边}='+value,'代回原式，左边和右边都等于'+spoken(value)+'。'))
    return lesson('解一元一次方程',steps)
  }
  const g=gcd(gcd(a,b),c)*Math.sign(a)
  a/=g;b/=g;c/=g
  const delta=b*b-4*a*c
  const square=strategy==='square'
  const shift=b?(b>0?'+':'-')+frac(Math.abs(b),2*a):''
  const completed=shift?'\\left(x'+shift+'\\right)^2':'x^2'
  const right=frac(delta,4*a*a)
  steps.push(step('整理成一般式','等号右边怎样变成零？','左边减去右边，合并同类项。'+(g!==1?'再把两边同除以 '+g+'。':''),polynomial(a,b,c)+'=0'),
    square?step('配成完全平方','一次项系数的一半是多少？',
      b?'先把二次项系数化为一，再移走常数项。两边同加新的一次项系数一半的平方。':'一次项为零。把二次项系数化为一，将常数项移到右边。',
      completed+'='+right,'左边整理成一个完全平方，右边等于'+spoken(right)+'。'):
      step('判断实根个数','二次项、一次项、常数项的系数各是多少？','判别式大于零时有两个不同的实根，等于零时有重根，小于零时没有实根。','\\Delta=('+b+')^2-4\\times '+a+'\\times('+c+')='+delta,'一次项系数的平方减去四倍的二次项系数与常数项的积，得到'+spoken(String(delta))+'。'))
  if(delta<0){
    steps.push(step('核对无实根的结论','实数的平方可能小于零吗？',square?'左边非负而右边为负，所以没有实数解。':'把方程两边同乘四倍二次项系数并配方，左边非负而右边为负，所以没有实数解。',square?completed+'='+right+'<0':'(2\\cdot '+a+'x+('+b+'))^2='+delta+'<0'))
  }else{
    const solution=square?'x='+frac(-b,2*a)+(delta?'\\pm\\sqrt{'+right+'}':''):'x=\\frac{'+(-b)+'\\pm\\sqrt{'+delta+'}}{'+2*a+'}'
    const extract=step('两边开平方','开平方后有几种可能？',delta?'分别取正、负平方根，再移项得到两个解。':'平方等于零，说明被平方的式子等于零，得到两个相等的根。',solution)
    const sq=Math.sqrt(delta)
    if(Number.isInteger(sq)){
      const roots=(sq?[-b-sq,-b+sq]:[-b]).map(n=>frac(n,2*a))
      steps.push(square?extract:step('代入求根公式','根号前的正负号分别对应哪个根？',sq?'取减号和加号各算一次，注意分母是二次项系数的两倍。':'根号内是零，正负两种取法得到相同结果。',solution),
        step('验根并写出结果','将得到的值代入整理后的方程，结果为零吗？','把每个候选值代回一般式，左边都等于零。整理时每一步都等价，所以原方程也成立。',roots.map((v,i)=>'x_'+(i+1)+'='+v).join(',\\quad ')+(!sq?',\\quad x_2='+roots[0]:'')+'\\quad\\Rightarrow\\quad '+polynomial(a,b,c)+'=0',sq?'验算后，两个实根分别为'+spoken(roots[0])+'和'+spoken(roots[1])+'。':'两个相等的实根都是'+spoken(roots[0])+'。'))
    }else{
      let t=1,n=delta
      for(let i=2;i*i<=n;i++)while(n%(i*i)===0){n/=i*i;t*=i}
      const h=gcd(gcd(t,b),2*a),u=-b/h,k=t/h,w=2*a/h
      const expr=(u||'')+'\\pm '+(k===1?'':k)+'\\sqrt{'+n+'}'
      const simplified=w===1?expr:'\\frac{'+expr+'}{'+w+'}'
      const distance=(k===1?'':k+'倍的')+'根号'+n+(w===1?'':'再除以'+w)
      const words='先算出'+distance+'。从'+spoken(frac(u,w))+'分别减去和加上这个数，就得到两个实根。'
      extract.speech=words
      if(square)steps.push(extract,step('化简并验根','怎样核对两个带根号的解？','化简根式。将两种结果代回配方后的等式，平方后都与右边相等。','x='+simplified+',\\quad '+completed+'='+right))
      else steps.push(step('代入求根公式','怎样提取根号中的完全平方因数？','先代入公式，再把分子和分母的共同因数约去。',solution+'='+simplified,words),
        step('用完全平方验根','如何同时检验两个带根号的结果？','将候选根代入配方后的等式，正负两种取法平方后都等于判别式。两根都符合原方程。','('+polynomial(0,2*a,b)+')^2=(\\pm\\sqrt{'+delta+'})^2='+delta))
    }
  }
  return lesson('一元二次方程的实根',steps)
}

export function equationProblem(text,level,strategy){
  if(typeof text!=='string'||text.length>250)return null
  if(/[⁰¹³⁴-⁹₀-₉]/.test(text))return null
  const s=text.replace(/²/g,'^2').normalize('NFKC').replace(/[\s$]/g,'').replace(/[。?？!！]$/,'')
    .replace(/\\(?:left|right)/g,'').replace(/[−﹣–—]/g,'-').replace(/X/g,'x')
    .replace(/\\(?:d|t)?frac\{([+-]?\d+|x)\}\{(\d+)\}/g,'($1/$2)')
    .replace(/\\times|\\cdot|×|·/g,'*').replace(/\\div|÷/g,'/').replace(/\^\{2\}/g,'^2')

  const m=s.match(/^(?:请|试)?(?:解下列|解这个|解|已知|求解|求|计算|给定)?(?:一元(一次|二次))?(?:方程|等式)?[:，,]?([x0-9^()+*/-]+)=([x0-9^()+*/-]+)(?:[,，:])?(?:求出|求|解此方程|解方程|则)?(?:该|此|这个|它|其)?(?:方程)?(?:的)?(?:x的值|x|解|实数解|实根|根|所有实根|所有实数解|多少|的解集|解集)?$/)
  if(!m||!s.includes('x')||/[+\-*/^]$/.test(m[3]))return null
  const l=parse(m[2]),r=parse(m[3])
  if(!l||!r)return null
  const lesson=level==='小学'?(m[1]==='二次'?null:elementary(m[2],m[3])):solvePolynomial(m[2],m[3],l,r,m[1],strategy)
  if(!lesson)return null
  // Only numeric literals are variable. Powers, grouping and both sides of
  // the equation stay fixed, even for e.g. 2(x-1)²=4 or (x+1)/2=3.
  const expr=m[2]+'='+m[3]
  const parts=expr.split(/((?<![\d^])\d+)/)
  const quadratic=l[0]*r[3]!==r[0]*l[3]
  return {lesson,spec:{kind:'equation',quadratic,category:m[1],strategy:quadratic&&strategy==='square'?'square':undefined,
    values:parts.filter((_,i)=>i%2).map(n=>String(Number(n))),parts:parts.filter((_,i)=>!(i%2))}}
}
export function solveEquation(text,level){
  return equationProblem(text,level)?.lesson||null
}
