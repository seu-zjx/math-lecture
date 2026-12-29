// A small, closed set of lesson templates for offline practice. Unrecognised
// conditions are left to the teacher rather than silently dropping assumptions.
const step = (title,hint,body,formula,speech=body) => ({title,hint,body,formula,speech})
function timeline(step,...segments){
  step.speech=segments.map(s=>s.text).join('')
  step.segments=segments
}
const plain = s => s.replace(/²/g,'^2').normalize('NFKC').replace(/[\s$。？?！!、,，;；：:]/gu,'')
  .replace(/[﹣−–—]/g,'-').replace(/[′’]/g,"'").replace(/\\(?:left|right)/g,'')
  .replace(/\\(?:d|t)?frac\{(-?\d+)\}\{(\d+)\}/g,'$1/$2')
  .replace(/\\(?:times|cdot)/g,'×').replace(/\\div/g,'÷').replace(/\\(?:quad|,|;)/g,'')
  .replace(/\^\{2\}/g,'^2')
function gcd(a,b){return b?gcd(b,a%b):Math.abs(a)||1}
function frac(n,d=1) {
  if(d<0){n=-n;d=-d}
  const g=gcd(n,d)
  return d===g?String(n/g):(n<0?'-':'')+'\\frac{'+Math.abs(n/g)+'}{'+d/g+'}'
}
function readFraction(x){
  return x.replace(/\\frac\{(\d+)\}\{(\d+)\}/g,'$2分之$1').replace(/-/g,'负')
}
function radical(q){
  let k=1
  for(let i=2;i*i<=q;i++)while(q%(i*i)===0){k*=i;q/=i*i}
  return [k,q]
}
function speakPoint(x){return x.replace('1',' 一')}
function solveCube(raw){
  let unit=''
  const s=raw.toUpperCase().replace(/(?:_|\^)?(?:\{1\}|1|')/g,(m,i,str)=>/[ABCD]$/.test(str.slice(0,i))?'1':m)
    .replace(/[‐‑~]/g,'-').replace(/\\(?:LINE|OVERLINE)\{([A-D1]+)\}/g,'$1')
    .replace(/(?:的)?棱长(?:度)?(?:是|为|等于|=)?(\d+(?:\.\d+)?)(CM|MM|DM|M|厘米|分米|毫米|米|个单位长度|个单位)?/,(_,n,u)=>{
      unit=(u||'').toLowerCase()
      return '棱长'+n
    })
  // Capture the two vertices in either order, even when asked from the base up.
  const match=s.match(/^(.*?)(?:请)?(?:求出|求|计算|试求|则)?(?:直线|斜线|线段|体对角线|面对角线|对角线)?([A-D]1[A-D]|[A-D][A-D]1)(?:与|和|跟)(?:底面(?:ABCD)?|底平面(?:ABCD)?|平面ABCD|面ABCD)(?:所成|形成|构成|的|所夹|夹)(?:的)?(?:锐角|夹角|角)(?:度数|的大小|的度数|的正弦值?|的余弦值?|的正切值?|为多少|是多少|大小|度)?$/)
  if(!match)return null
  if(!s.includes('ABCD'))return null
  const prefix=match[1].replace(/(?:已知|若|设)$/,'').replace(/中(?:已知|若|设)/,'中')
  const meta=prefix.match(/^(?:已知|如图所示|如图)?(?:在|有)?(?:一个)?(?:棱长(\d+(?:\.\d+)?)的?)?正方体(?:ABCD-?A1B1C1D1)?中?(?:的?棱长(\d+(?:\.\d+)?))?$/)
  if(!meta||meta[1]&&meta[2])return null
  const edge=Number(meta[1]||meta[2]||1)
  if(!(edge>0&&edge<=10000))return null
  const line=match[2],from=line[1]==='1'?line.slice(0,2):line.slice(1),to=line[1]==='1'?line[2]:line[0]
  const foot=from[0]
  if(foot===to)return null
  const diag=Math.abs(foot.charCodeAt(0)-to.charCodeAt(0))===2
  if((s.includes('体对角线')&&!diag)||(s.includes('面对角线')&&diag))return null
  const label=from[0]+'_1', word=speakPoint(from), slant=label+to, side=foot+to, ang='\\angle '+label+to+foot
  const ln=diag?'\\sqrt{2}':'1', norm=diag?'\\sqrt{3}':'\\sqrt{2}'
  const mode=s.includes('正弦')?'sin':s.includes('余弦')?'cos':'tan'
  const asked=mode==='sin'?'正弦':mode==='cos'?'余弦':'正切'
  const value=diag?({sin:'\\frac{\\sqrt{3}}{3}',cos:'\\frac{\\sqrt{6}}{3}',tan:'\\frac{\\sqrt{2}}{2}'})[mode]:mode==='tan'?'1':'\\frac{\\sqrt{2}}{2}'
  const v=diag?({sin:'根号三除以三',cos:'根号六除以三',tan:'根号二除以二'})[mode]:mode==='tan'?'一':'根号二除以二'
  const ratio={sin:label+foot+'}{'+slant,cos:side+'}{'+slant,tan:label+foot+'}{'+side}[mode]
  const needsAngle=!/(?:正弦|余弦|正切)/.test(s)
  const given=!!(meta[1]||meta[2])
  const introText=given?'题中给出的棱长为 '+edge+unit+'，记作 a。':'设正方体的棱长为 a，计算角度时这个长度会约去。'
  const sideLength=given?String(edge):'a'
  const timesRoot=root=>given?(edge===1?'':sideLength)+root:root+'a'
  const steps=[
    step('找出斜线和底面','这条线的哪个端点落在底面上？',introText+'斜线与底面的交点是 '+to+'。',slant+'\\cap\\text{平面 }ABCD=\\{'+to+'\\}',introText+'请找到高亮的斜线。它在底面上的端点是'+to+'。'),
    step('画出底面上的射影','所求角的顶点在哪里？','侧棱垂直于底面，垂足为 '+foot+'。把垂足与 '+to+' 连起来，就得到斜线的射影。',label+foot+'\\perp\\text{平面 }ABCD,\\quad '+side+'\\perp '+label+foot),
    step('锁定所求角','所求角的两条边各指向哪一点？','斜线与它的射影在 '+to+' 点相交，二者所夹的锐角就是所求角。切换到正视图观察这个直角三角形。','\\theta='+ang),
    step('算出三条边','射影是正方形的边还是对角线？',diag?'射影是底面对角线。先用勾股定理求射影长，再求斜线长。':'射影是底面的一条边，和侧棱等长。用勾股定理求斜线长。',label+foot+'='+sideLength+',\\quad '+side+'='+(diag?timesRoot(ln):sideLength)+',\\quad '+slant+'='+timesRoot(norm),diag?'底面对角线长为根号二乘以棱长。把两条直角边的平方相加再开方，斜线长为根号三乘以棱长。':'两条直角边等长，所以斜边长是棱长的根号二倍。'),
    step('代入边长比','怎样从直角三角形的边长找到这个角？',({sin:'正弦等于对边除以斜边。',cos:'余弦等于邻边除以斜边。',tan:'正切等于对边除以邻边。'})[mode]+'分子和分母都有相同的长度因子，可以约掉。','\\'+mode+'\\theta=\\frac{'+ratio+'}='+value,'将边长代入'+asked+'的定义，约掉共同的棱长。所求角的'+asked+'值是'+v+'。')
  ]
  timeline(steps[1],
    {text:'从 '+word+' 向底面作垂线，垂足是 '+foot+'。',onStart:'show_perpendicular'},
    {text:'连接 '+foot+' 和 '+to+'，这就是斜线在底面上的射影。',onStart:'show_projection'},
    {text:'请想一想，所求角的顶点在哪里？',waitForTeacher:true})
  timeline(steps[2],
    {text:'所求角的顶点是 '+to+'，两条边分别指向 '+word+' 和 '+foot+'。',onStart:'show_angle'},
    {text:'转到正面看看，这个角在直角三角形的哪个位置。'})
  if(needsAngle)steps.push(step('确定角度','结果与刚才观察到的大小一致吗？',diag?'对边比邻边短，所以角度应小于 45°。保留精确表达式，或计算近似值。':'两条直角边相等，这个等腰直角三角形的两个锐角都是 45°。',diag?'\\theta=\\arctan\\frac{\\sqrt{2}}{2}\\approx35.26^\\circ':'\\theta=45^\\circ',diag?'这个角的正切值小于一，所以小于四十五度。用计算器反查，约为三十五点二六度。':'直角三角形的两个锐角相等，所求角是四十五度。'))
  return {
    lesson:{title:'正方体中的线面角',steps,visual:{type:'cube',edge,from,to,plane:'ABCD',symbolic:!given}},
    spec:{kind:'cube',values:[from,to,given?String(edge):''],unit,ask:needsAngle?'角度':asked+'值'}
  }
}

// Convert a small polynomial to (A*x²+B*x+C)/D, keeping rational
// arithmetic throughout the derivation so that zero discriminants stay zero.
function coefficients(poly){
  const monomial=/([+-]?)((?:\d+(?:\.\d+)?|\.\d+)(?:\/\d+)?)?(\*?x(?:\^2)?)?/gy
  const numbers=[0,0,0]
  let scale=1, pos=0
  while(pos<poly.length){
    monomial.lastIndex=pos
    const part=monomial.exec(poly)
    if(!part||!part[0]||(!part[2]&&!part[3])||(pos&&!part[1])||(!part[2]&&part[3].startsWith('*')))return null
    const [base,den='1']=(part[2]||'1').split('/')
    const decimals=base.split('.')[1]?.length||0
    let q=Number(den)*10**decimals
    let p=Number(base.replace('.',''))*(part[1]==='-'?-1:1)
    if(!q||q>1000||Math.abs(p)>100000)return null
    const common=gcd(p,q)
    p/=common;q/=common
    const next=scale*q/gcd(scale,q)
    if(next>1000)return null
    for(let i=0;i<3;i++)numbers[i]*=next/scale
    numbers[!part[3]?2:part[3].includes('2')?0:1]+=p*(next/q)
    scale=next
    pos=monomial.lastIndex
  }
  if(numbers.some(x=>Math.abs(x)>10000)||(!numbers[0]&&!numbers[1]))return null
  return [...numbers,scale]
}
function polynomial(a,b,c,d) {
  let expr=''
  for(const [value,variable] of [[a,'x^2'],[b,'x'],[c,'']]){
    if(value)expr+=(value<0?'-':expr?'+':'')+(variable&&Math.abs(value)===d?'':frac(Math.abs(value),d))+variable
  }
  return expr
}
const question=/^(?:已知|给定|如图)?(?:一个)?(二次函数|一次函数|抛物线|函数|直线)?(?:的解析式)?(?:为|是|:)?(?:y|f\(x\))=([0-9x.+*^/-]+)(.*)$/
function solveFunction(raw,strategy) {
  const s=raw.toLowerCase().replace(/^(?:请|试)?(?:求出|求)(?=(?:二次函数|函数|抛物线|一次函数|直线|y=|f\(x\)=))/,'').replace(/^((?:已知)?(?:二次函数|函数|抛物线|一次函数|直线)?(?:y|f\(x\))=[0-9x.+*^/-]+)\((x∈r|x为实数)\)/,'$1定义域为r').replace(/与横轴/g,'与x轴').replace(/横轴交点/g,'x轴交点').replace(/和x轴/g,'与x轴').replace(/的根(?=$|和|与)/,'的零点').replace(/的实数根/g,'的零点').replace(/\^\(2\)/g,'^2').replace(/(x∈r|x为(?:任意)?实数|x取(?:一切|所有|任意)?实数|定义域为(?:全体)?实数集?)/g,'定义域为r').replace(/在实数集r上/g,'在r上').replace(/的图像与x轴/g,'与x轴').replace(/求(?:该|此)?(?:二次函数|一次函数|函数|抛物线|直线)的/g,'求').replace(/图象/g,'图像').replace(/×/g,'*')
  const m=s.match(/^(?:请|试)?(?:画出|作出|画|作)(?:出)?(?:函数|二次函数|一次函数|抛物线|直线)?(?:y|f\(x\))=([0-9x.+*^/-]+)的?图像$/)
  const found=m?['','',m[1],'画出图像']:s.match(question)
  if(!found)return null
  const [,kind,expr,ask]=found
  const parsed=coefficients(expr)
  if(!parsed||!ask)return null
  const [a,b,c,d]=parsed
  if((!a&&['二次函数','抛物线'].includes(kind))||(a&&['一次函数','直线'].includes(kind)))return null
  const domain=/(?:x(?:∈r|为(?:任意)?实数|取(?:一切|所有|任意)?实数)|(?:定义域为|在)(?:全体实数集?|实数范围内?|r上?|\(-∞\+∞\)))/g
  const real=domain.test(ask)
  const req=ask.replace(domain,'').replace(/(?:二次函数|一次函数|函数|抛物线|直线)的/g,'的').replace(/(?:该|此|这个|这条|它|其|这)(?:二次函数|一次函数|函数|抛物线|图像|直线)?/g,'')
  const terms=/求出|找出|指出|的|与|和|以及|及|并|且|再|请|试|求|则|图像|画出|绘制|作出|画|作|零点(?:坐标)?|对称轴(?:方程)?|顶点(?:坐标)?|最大值|最小值|最值|x轴(?:的)?交点(?:坐标)?|交点(?:坐标)?|为多少|是多少|是什么|分别/g
  if(req.replace(terms,'')||!/图像|零点|对称轴|顶点|最值|最大值|最小值|交点/.test(req))return null
  if(/与x轴和y轴|x轴交点个数/.test(req))return null
  if(req.includes('交点')&&!req.includes('x轴'))return null
  if(req.includes('x轴')&&!req.includes('交点'))return null
  const optimum=/最值|最大值|最小值/.test(req)
  if(optimum&&(!real||!a))return null
  if(!a&&/顶点|对称轴/.test(req))return null
  const exprTex=polynomial(a,b,c,d)
  const visual={type:'function',a:a/d,b:b/d,c:c/d}
  const steps=[]
  const graph=ask.includes('图像')
  const coords=req.includes('交点')
  const solveRoots=/零点|交点/.test(ask)||graph
  // Keep the original task, not every intermediate fact needed to solve it.
  // E.g. finding only the vertex must not silently turn into finding roots.
  const asks=req.match(/顶点(?:坐标)?|对称轴(?:方程)?|零点(?:坐标)?|最大值|最小值|最值/g)||[]
  if(coords)asks.push('与 x 轴的交点'+(req.includes('交点坐标')?'坐标':''))
  const asInput=n=>frac(n,d).replace(/\\frac\{(\d+)\}\{(\d+)\}/,'$1/$2')
  const spec={kind:'function',values:[a,b,c].map(asInput),real,graph,asks,quadratic:!!a}
  if(!a) {
    const root=frac(-c,b),start=frac(c,d)
    steps.push(
      step('读出直线的特征','横坐标增加一个单位，纵坐标怎样变化？','一次项系数决定直线的倾斜方向。横坐标取零，得到直线与纵轴的交点。','y='+exprTex+'\\quad (0,'+start+')','这条直线随横坐标增加而'+(b>0?'上升':'下降')+'。它在纵轴上的截距是'+readFraction(start)+'。'),
      step('令纵坐标为零','横轴上的每一点有什么共同特征？','横轴上各点的纵坐标都为零。把这个条件代入解析式，得到一元一次方程。',exprTex+'=0'),
      step('解出横坐标','移项后，怎样把未知数的系数化为一？','把常数项移到另一边，再除以非零的一次项系数。这个横坐标就是零点。','x='+root+'\\quad ('+root+',0)','解得零点为'+readFraction(root)+'，就找到了直线与横轴的交点。')
    )
    if(graph)steps.push(step('用两点画直线','如果两个截距都是零，还能选什么点？','让横坐标分别取零和一，标出两个不同的点。经过它们作直线并向两端延伸。','(0,'+start+'),\\quad (1,'+frac(b+c,d)+')'))
    return {lesson:{title:'一次函数与坐标轴',steps,visual},spec}
  }
  const delta=b*b-4*a*c, x=frac(-b,2*a),y=frac(-delta,4*a*d)
  const square=b===0?'x^2':'\\left(x'+(x.startsWith('-')?'+':'-')+x.replace(/^-/,'')+'\\right)^2'
  const vertex=polynomial(a,0,0,d).replace('x^2',square)+(y==='0'?'':y.startsWith('-')?y:'+'+y)
  const dir=a>0?'上':'下',name=a>0?'最小值':'最大值'
  steps.push(
    step('观察开口与截距','二次项系数的正负决定什么？','二次项系数'+(a>0?'大':'小')+'于零，抛物线开口向'+dir+'。令横坐标为零，可得纵轴上的交点。','y='+exprTex+'\\quad (0,'+frac(c,d)+')'),
    step('配方找对称轴','怎样把含未知数的两项合成一个完全平方？',b?'提出二次项系数，加上再减去括号内一次项系数一半的平方。整理得到顶点式。':'一次项系数为零，原式已经是顶点式。互为相反数的两个横坐标对应相同的函数值。','y='+vertex+',\\quad \\text{对称轴 } x='+x,'把式子整理成顶点式，平方项内部为零时，横坐标是'+readFraction(x)+'。经过它的竖直线就是对称轴。'),
    step('读出顶点','平方项在什么位置等于零？','平方部分最小为零，在对称轴上得到顶点。','V=\\left('+x+','+y+'\\right)','顶点的横坐标是'+readFraction(x)+'，纵坐标是'+readFraction(y)+'。')
  )
  timeline(steps[0],
    {text:'先看二次项系数，它是'+(a>0?'正':'负')+'的。',onStart:'show_coefficient'},
    {text:'抛物线往哪边开？',waitForTeacher:true},
    {text:'抛物线开口向'+dir+'。',onStart:'show_curve'},
    {text:'它与纵轴相交时，纵坐标是'+readFraction(frac(c,d))+'。'})
  if(strategy==='vertex'){
    steps[1]=step('用公式找对称轴','怎样从二次项和一次项系数求对称轴？',
      '代入对称轴公式。分子是一次项系数的相反数，分母是二次项系数的两倍。',
      'x=-\\frac{b}{2a}=\\frac{'+frac(-b,d)+'}{2\\times('+frac(a,d)+')}='+x,
      '用一次项系数的相反数，除以二次项系数的两倍。对称轴的横坐标是'+readFraction(x)+'。')
    steps[2]=step('代回原式求顶点','已知顶点的横坐标，怎样求纵坐标？',
      '把对称轴对应的横坐标代入原函数，计算出纵坐标，写成有序数对。',
      'y_V=f\\left('+x+'\\right)='+y+',\\quad V=\\left('+x+','+y+'\\right)',
      '把'+readFraction(x)+'代入原函数，顶点的纵坐标是'+readFraction(y)+'。')
    spec.strategy='vertex'
  }
  if(optimum) {
    const both=req.includes('最值')||req.includes('最大值')&&req.includes('最小值')
    const exists=both||req.includes(name)
    const opposite=a>0?'最大值':'最小值'
    const statement=(exists?'顶点处取得'+name+'。':'')+((!exists||both)?'在实数范围内，函数没有'+opposite+'。':'')
    steps.push(step('判断最值','开口方向说明顶点是最高点还是最低点？',statement,'y'+(a>0?'\\ge ':'\\le ')+y+',\\quad x\\in\\mathbb R','顶点处取得'+name+'，为'+readFraction(y)+'。'+((!exists||both)?'函数没有'+opposite+'。':'')))
  }
  if(solveRoots){
    // Scale the coefficients by d, so the discriminant below uses integers.
    const equation=polynomial(a,b,c,1)+'=0'
    const reason=d===1?'令纵坐标等于零，在实数范围内求解。':'令纵坐标等于零，等式两边同乘 '+d+' 清除分母。'
    let roots,words,body
    if(delta<0){
      roots='\\Delta='+delta+'<0';words='判别式小于零，函数没有实数零点。';body='判别式为负，图像与横轴没有交点。'
    } else if(!delta) {
      roots='x_1=x_2='+x;words='二次方程有两个相等的实根，函数只有一个零点，为'+readFraction(x)+'。';body='判别式等于零，顶点恰在横轴上，只有一个零点。'
    } else {
      const [k,q]=radical(delta)
      if(q===1){
        const l=frac(-b-Math.sign(a)*k,2*a),h=frac(-b+Math.sign(a)*k,2*a)
        roots='x_1='+l+',\\quad x_2='+h;words='从左到右，两个零点分别是'+readFraction(l)+'和'+readFraction(h)+'。'
      } else {
        const g=gcd(gcd(b,k),2*a),d0=Math.abs(2*a)/g,p0=-b*Math.sign(a)/g,t0=k/g
        const num=(p0||'')+'\\pm '+(t0===1?'':t0)+'\\sqrt{'+q+'}'
        roots='x_{1,2}='+(d0===1?num:'\\frac{'+num+'}{'+d0+'}')
        const radius=(t0===1?'':t0+'倍的')+'根号'+q+(d0===1?'':'再除以'+d0)
        words='判别式大于零。两个零点关于对称轴对称。从'+readFraction(x)+'出发，向左和向右各走相同的距离。这个距离是'+radius+'。'
      }
      body='判别式为正，求根公式给出两个不同的零点。两者的中点应在对称轴上。'
    }
    if(coords&&delta>=0){
      const marks=roots.includes('\\quad')?roots.split(',\\quad ').map(part=>'\\left('+part.split('=')[1]+',0\\right)').join(',\\quad '):'\\left('+roots.slice(roots.lastIndexOf('=')+1)+',0\\right)'
      roots=marks
      body+='交点的纵坐标均为零。'
      words+='把零点当作横坐标，纵坐标填零，就得到交点坐标。'
    }
    if(steps.length<5)steps.push(step('把交点转成方程','图像与横轴相交处的纵坐标是多少？',reason,equation+',\\quad \\Delta='+b**2+'-4\\times('+a+')\\times('+c+')='+delta,reason+'计算一次项系数的平方，减去四倍的二次项系数与常数项的积，结果是'+readFraction(String(delta))+'。'))
    steps.push(step(coords?'给出交点坐标':'确定实数零点','从图像与横轴的相对位置可以判断有几个交点？',body+(graph?'配合顶点和对称轴核对抛物线的形状。':''),roots,words))
  }
  // Reading the vertex is not permission to label the roots. An optional
  // extremum step may come between them, so don't infer this from step count.
  steps[1].plotStage='axis'
  for(const s of steps.slice(2))s.plotStage='vertex'
  if(solveRoots)steps.at(-1).plotStage='roots'
  return {lesson:{title:'二次函数的图像与性质',steps,visual},spec}
}
function solveFraction(raw){
  const match=raw.match(/^(?:请)?(?:计算|求值|求|算一算)?(\d+)\/(\d+)([+×÷*-])(\d+)\/(\d+)(?:=多少|等于多少|=?|=\?)$/)
  if(!match)return null
  const [,na,da,op,nb,db]=match
  const [a,b,c,d]=[na,da,nb,db].map(Number)
  if(!b||!d||Math.max(a,b,c,d)>9999||op==='÷'&&c===0)return null
  const sum=op==='+'||op==='-',divide=op==='÷'
  const q=sum?b*d/gcd(b,d):b*(divide?c:d)
  const left=a*(q/b),right=c*(q/d)
  const p=sum?left+(op==='+'?right:-right):a*(divide?d:c)
  const mk=(x,y)=>'\\frac{'+x+'}{'+y+'}'
  const val=frac(p,q),symbol=sum?op:divide?'\\div':'\\times'
  const word=op==='+'?'加':op==='-'?'减':divide?'除以':'乘'
  const steps=[
    step('看清运算符号','先看符号，应该先通分还是先把除法改写成乘法？',sum?'分母代表把整体平均分成几份，要先统一每一份的大小。':divide?'除以一个非零分数，等于乘它的倒数。':'分子与分子相乘，分母与分母相乘。',mk(a,b)+symbol+mk(c,d),b+'分之'+a+word+d+'分之'+c+'，先观察运算符号。'),
    step(sum?'通分':divide?'改写成乘法':'分别相乘','每个数在这一步发生了怎样的变化？',sum?'取两个分母的最小公倍数作公分母，分子与分母同时乘相同的数。':divide?'只把第二个分数的分子和分母交换位置，第一个分数保持不变。':'把乘积写在同一条分数线上下，留意可以约分的因数。',sum?mk(left,q)+op+mk(right,q):divide?mk(a,b)+'\\times'+mk(d,c):mk(a+'\\times'+c,b+'\\times'+d),sum?'通分以后，公分母是'+q+'。':'现在可以把分子相乘，再把分母相乘。'),
    step('计算并化简','分子和分母还有没有公共因数？',(sum?'分母不变，只对分子做加减。':'计算两个乘积。')+'检查结果是否已经化到最简。',mk(p,q)+(val===mk(p,q)?'':'='+val),'把结果化到最简，得到'+readFraction(val)+'。')
  ]
  const visual={type:'none'}
  if(op==='+'&&a&&c&&a<=b&&c<=d&&q<=30){
    visual.demo='fraction'
    visual.values=[a,b,c,d]
    steps[0].hint='两条纸带一样长吗？每份一样大吗？'
    timeline(steps[0],
      {text:'先看这两条纸带。',onStart:'show_wholes'},
      {text:'它们一样长吗？',waitForTeacher:true},
      {text:'现在把第一条平均分成'+b+'份，把第二条平均分成'+d+'份。',onStart:'show_parts'},
      {text:b+'分之'+a+'加'+d+'分之'+c+'，要先统一每一份的大小。'})
    steps[1].speech='接下来，把每条纸带都平均分成'+q+'份。这就是通分。'
  }
  return {lesson:{title:'分数的'+word+'法',steps,visual},
    spec:{kind:'fraction',values:[a,b,c,d].map(String),op:op==='*'?'×':op}}
}
// The validated inputs live outside the lesson. Re-derive them on opening
// a saved record, including records from before the variation editor existed.
export function localProblem(text,stage,strategy){
  if(typeof text!=='string'||text.length>1200)return null
  // NFKC turns x², x₂ and x2 into the same string. Only an explicit square
  // is safe here; a bare digit in OCR must be reviewed by the teacher.
  if(/[⁰¹³⁴-⁹₀₂-₉]|(?<![ABCD])₁/i.test(text))return null
  const raw=plain(text)
  if(stage==='小学'&&/x|正方体/i.test(raw))return null
  return solveCube(raw)||solveFunction(raw,strategy)||solveFraction(raw)
}
export function localSolve(text,stage){
  return localProblem(text,stage)?.lesson||null
}
