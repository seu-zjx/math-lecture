// Older fraction lessons contain only a question, not visual.values.
function parts(visual,question){
  if(visual.values)return visual.values
  return question.normalize('NFKC').replace(/\s|\$|计算|。|[:：]/g,'')
    .replace(/\\frac\{(\d+)\}\{(\d+)\}/g,'$1/$2')
    .match(/^(\d+)\/(\d+)\+(\d+)\/(\d+)$/)?.slice(1).map(Number)
}

function editable(rail,index,num,den,onChange){
  rail.tabIndex=0
  rail.setAttribute('role','slider')
  rail.setAttribute('aria-label','第 '+(index+1)+' 个分数的分子')
  rail.setAttribute('aria-valuemin','1')
  rail.setAttribute('aria-valuemax',den)
  rail.setAttribute('aria-valuenow',num)
  rail.onclick=e=>{
    const cell=[...rail.children].indexOf(e.target)
    if(cell>=0)onChange(index*2,cell+1)
  }
  rail.onkeydown=e=>{
    const value={ArrowLeft:num-1,ArrowDown:num-1,ArrowRight:num+1,ArrowUp:num+1,Home:1,End:den}[e.key]
    if(typeof value!=='number')return
    e.preventDefault();e.stopPropagation()
    const root=rail.closest('.fractions')
    if(value>=1&&value<=den&&onChange(index*2,value))root.querySelectorAll('.strip')[index]?.focus({preventScroll:true})
  }
}

export function mountFractions(root,visual,question,math,onChange){
  const values=parts(visual,question)
  if(!values)return null
  const [a,b,c,d]=values
  if(![a,b,c,d].every(n=>Number.isInteger(n)&&n>=1&&n<=30)||a>b||c>d)return null
  let unit=b
  while(unit%d!==0)unit+=b
  if(unit>30)return null
  root.className='fractions'
  const frac=(p,q)=>'\\frac{'+p+'}{'+q+'}'
  const strip=(num,den,color)=>{
    const cells=Array.from({length:den},(_,i)=>'<b style="background:'+(i<num?color:'#fff')+'"></b>').join('')
    return '<div class="fraction-row"><span>'+math(frac(num,den))+'</span><div class="strip">'+cells+'</div></div>'
  }
  const x=a*unit/b,y=c*unit/d
  return {
    setStep(n,cue,markers,actualStep){
      if(cue==='show_wholes'){
        root.innerHTML='<h3>先比较两个整体</h3><div class="whole"></div><div class="whole"></div>'
        return
      }
      const title=['把两个整体平均分','换成一样大的小份','把同样大的份合起来'][Math.min(n,2)]
      const base=strip(n?x:a,n?unit:b,'#8779ff')+strip(n?y:c,n?unit:d,'#39bdad')
      const result=n>1?'<div class="frac-result">'+math(frac(x,unit)+'+'+frac(y,unit)+'='+frac(x+y,unit))+'</div>':''
      root.innerHTML='<h3>'+title+'</h3>'+base+result
      // A cell after finding a common denominator would mean something else.
      if(!n&&onChange&&actualStep===0){
        root.insertAdjacentHTML('beforeend','<small>点小格改变分子，也可用左右键调整</small>')
        root.querySelectorAll('.strip').forEach((rail,i)=>editable(rail,i,values[2*i],values[2*i+1],onChange))
      }
    },
    destroy(){root.replaceChildren();root.className=''}
  }
}
