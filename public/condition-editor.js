import {changeConditions,methods,sameConditions,functionExpression} from './variants.js'

const names={cube:'正方体线面角',fraction:'分数运算',equation:'方程',function:'函数'}
const pretty=s=>s.replaceAll('^2','²').replaceAll('*','×').replaceAll('-','−')

// Show only the givens, never the answer or an edited step's formula.
export function conditionSummary(spec,math){
  const [a,b,c,d]=spec.values
  if(spec.kind==='cube')return math(a[0]+'_1'+b)+' · 棱长 '+(c?c+spec.unit:'a')
  if(spec.kind==='fraction')return math('\\tfrac{'+a+'}{'+b+'}'+spec.op+'\\tfrac{'+c+'}{'+d+'}')
  if(spec.kind==='equation'){
    const expr=spec.values.reduce((s,v,i)=>s+v+spec.parts[i+1],spec.parts[0])
    return math(expr.replaceAll('*','\\times ').replaceAll('/','\\div '))
  }
  return math(functionExpression(spec.values).replace('²','^2').replace(/(\d+)\/(\d+)/g,'\\tfrac{$1}{$2}'))
}

function fields(spec,esc){
  const {kind,values}=spec
  const input=(i,label,mode='numeric')=>'<input data-condition="'+i+'" value="'+esc(values[i])+
    '" aria-label="'+label+'" maxlength="12" inputmode="'+mode+'" autocomplete="off" spellcheck="false">'
  const field=(label,control)=>'<label>'+label+control+'</label>'
  if(kind==='function'){
    const labels=spec.quadratic?['二次项 a','一次项 b','常数项 c']:['','斜率 k','截距 b']
    return '<div class="condition-grid">'+labels.map((label,i)=>label&&field(label,input(i,label,'text'))).join('')+
      '</div><p>支持整数、小数和分数，如 −1/2。也可以直接拖动图下的滑块。</p>'
  }
  if(kind==='cube'){
    const select=i=>'<select data-condition="'+i+'">'+[...'ABCD'].map(name=>{
      const value=name+(i?'':'1')
      return '<option value="'+value+'" '+(value===values[i]?'selected':'')+'>'+name+(i?'':'₁')+'</option>'
    }).join('')+'</select>'
    return '<div class="condition-grid">'+field('上端点',select(0))+field('底面端点',select(1))+
      field('棱长'+(spec.unit?' ('+esc(spec.unit)+')':''),input(2,'棱长','decimal'))+'</div>'+
      '<p>底面仍是 ABCD，求'+esc(spec.ask)+'。棱长留空时用 a 表示。</p>'
  }
  if(kind==='fraction'){
    const pair=(i,name)=>'<div class="fraction-input">'+input(i,name+'分子')+input(i+1,name+'分母')+'</div>'
    return '<div class="expression-input">'+pair(0,'第一个分数的')+pretty(spec.op)+pair(2,'第二个分数的')+'</div>'+
      '<p>保留运算符号，分别修改分子和分母。</p>'
  }
  return '<div class="expression-input">'+spec.parts.map((part,i)=>esc(pretty(part))+
    (i<values.length?input(i,'第 '+(i+1)+' 个数'):'')).join('')+'</div>'+
    '<p>按原来的运算顺序与括号改数。次数不变，除数不能为零。</p>'
}

export function openConditions({dialog,modal,base,current,apply,promptText,esc}){
  const {spec}=current,choices=methods(spec)
  const strategy=choices.length?'<fieldset><legend>讲解方法</legend>'+choices.map(([id,label])=>
    '<label><input type="radio" name="strategy" value="'+id+'" '+(id===(spec.strategy||'')?'checked':'')+'>'+label+'</label>'
  ).join('')+'</fieldset>':''
  modal('改条件 · '+names[spec.kind],'<form id="conditionForm">'+
    '<div class="base-question"><b>原题</b> '+promptText(base.question)+'</div>'+
    fields(spec,esc)+strategy+
    '<div class="variant-preview"><b>题干预览</b><div id="variantPreview"></div><p id="variantNote"></p></div>'+
    '<p>在本机重算板书、图形和讲稿。原题的手改内容和批注会保留，变式可以另存。</p>'+
    '<div class="actions"><button type="button" class="white" data-do="close">取消</button>'+
    '<button type="submit" class="primary" id="applyConditions">应用变式</button></div></form>','conditions',true)
  const form=dialog.querySelector('form')
  const error=dialog.querySelector('.error'),preview=form.querySelector('#variantPreview')
  const note=form.querySelector('#variantNote'),submit=form.querySelector('#applyConditions')
  const inputs=[...form.querySelectorAll('[data-condition]')]
  let candidate
  function update(){
    const values=spec.values.slice()
    if(spec.kind==='cube'){
      const [top,bottom]=inputs
      for(const option of bottom.options)option.disabled=option.value===top.value[0]
      if(bottom.value===top.value[0])bottom.value=[...bottom.options].find(o=>!o.disabled).value
    }
    for(const input of inputs)values[input.dataset.condition]=input.value
    error.textContent=note.textContent=''
    candidate=null;submit.disabled=true
    try{
      candidate=changeConditions(base,values,form.elements.strategy?.value)
      preview.innerHTML=promptText(candidate.question)
      const unchanged=sameConditions(spec,candidate.spec)
      submit.disabled=unchanged
      submit.textContent=candidate===base&&current!==base?'恢复原题':'应用变式'
      if(candidate.spec.kind==='fraction'&&!candidate.lesson.visual.demo)
        note.textContent='本组数将改用分步板书，不绘制纸带。'
      else if(choices.length)note.textContent='解法：'+choices.find(([id])=>id===(candidate.spec.strategy||''))[1]
    }catch(e){
      preview.textContent='请先检查输入的条件'
      error.textContent=e.message
    }
  }
  form.oninput=update
  form.onsubmit=e=>{
    e.preventDefault()
    update()
    if(!candidate||submit.disabled)return
    dialog.close()
    apply(candidate)
  }
  update()
  inputs[0].focus()
  inputs[0].select?.()
}
