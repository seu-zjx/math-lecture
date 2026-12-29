import {solveEquation} from './equation.js'
import {mountCube} from './cube.js'
import {mountPlot} from './plot.js'
import {localSolve} from './local.js'
import {checksHTML,bindChecks} from './diagnostics.js'
import {createPlayer} from './player.js'
import {createAudio} from './audio.js'
import {plan,prepareSteps,segmentsFor,splitSpeech} from './segments.js'
import {catalog,inventory,providers,pruneClips} from './recordings.js'
import {openRehearsal} from './rehearsal.js'

const $=id=>document.getElementById(id)
const out=(id,html)=>{$(id).innerHTML=html}
const esc=v=>String(v??'').replace(/[<>&"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const ico=(name,cl='')=>'<i class="'+cl+'" data-lucide="'+name+'"></i>'
const icons=()=>{if(document.querySelector('i[data-lucide]'))window.lucide?.createIcons()}
const flag=(id,show)=>$(id).hidden=!show
const levels=['小学','初中','高中']
const samples=[
 ['高中','立体几何','在棱长为 2 的正方体 ABCD-A₁B₁C₁D₁ 中，求直线 A₁C 与平面 ABCD 所成角的正弦值。'],
 ['初中','二次函数','已知二次函数 y=x²-4x+3，求顶点坐标、对称轴和零点。'],
 ['小学','异分母分数相加','计算 1/2 + 2/3'],
 ['初中','一次函数','已知一次函数 y=-2x+4，求与 x 轴的交点。'],
 ['高中','线面角','在正方体 ABCD-A₁B₁C₁D₁ 中，已知棱长为 4，求 B₁C 与底面所成角的正切值。'],
 ['初中','一元一次方程','解方程 2(x-1)=4。'],
 ['初中','一元二次方程','解方程 x²-5x+6=0。']
]
const stageKey='math.level',speedKey='math.speed'
let level=localStorage.getItem(stageKey)||'高中'
let engine='empty',apple=false,lesson=null,step=0,mode='',question='',picture='',method='',openEdit=false,busy=false
let drawing=false,strokes=[],paint='#5146D6',line=null,display=null,tab='scene',project=false
let rate=Number(localStorage.getItem(speedKey))||1
let voice=localStorage.getItem('math.voice')||'stella'
let useCloud=localStorage.getItem('math.tts')!=='device'
let savedId=null, timer=0, sampleIndex=-1
let checks=null,nativeVoice=''
const api=async(name,data,signal)=>{
 let res
 try{
   res=await fetch('/api/'+name,data===undefined?{signal}:{method:'POST',headers:{'Content-Type':'application/json','X-Math-Class':'teacher'},body:JSON.stringify(data),signal})
 }catch{
   signal?.throwIfAborted()
   throw Object.assign(Error('无法连接本机工作台，请检查启动窗口。'),{code:'network'})
 }
 if(res.ok&&(name==='voice'||name==='native-speech'))return res.blob()
 const json=await res.json()
 signal?.throwIfAborted()
 if(!res.ok){if(json.health)setEngine(json.health);throw Object.assign(Error(json.error||'请重新打开本地服务。'),{code:json.code})}
 return json
}
function setEngine(state){
 engine=state
 flag('linkApi',engine!=='ready')
 $('engine').textContent=({ready:'DeepSeek 密钥已验证',unverified:'验证 DeepSeek 连接',empty:'本机试讲 · 连接 DeepSeek',invalid:'本机试讲 · 更新密钥'})[engine]
 $('engine').classList.toggle('ok',engine==='ready')
 refreshOffline()
}
function notice(msg='',action='',title='',info=false){
  const handwrite=msg&&msg.includes('自编板书')
 flag('message',!!msg)
 $('message').classList.toggle('info',info)
 out('message',msg?ico(info?'info':'circle-alert')+'<span>'+esc(msg)+'</span>'+(action?'<button data-do="'+action+'">'+esc(title)+'</button>':'')+(handwrite?'<button data-do="manual">自编板书</button>':'')+'<button data-do="dismiss" aria-label="关闭提示">'+ico('x')+'</button>':'')
 icons()
}
function toast(s){clearTimeout(timer);flag('toast',true);$('toast').textContent=s;timer=setTimeout(()=>flag('toast',false),3100)}
function warn(e){if($('dialog').open){let n=$('dialog').querySelector('.error');if(n){n.textContent=e.message;return}return toast(e.message)}notice(e.message,'settings','检查设置')}
const dlg=$('dialog')
function modal(title,html,cl=''){
 stopVoice()
 disposeRehearsal?.();disposeRehearsal=null
 checks?.dispose();checks=null
 dlg.className=cl
 dlg.innerHTML='<div class="dialoghead"><h2>'+esc(title)+'</h2><span class="spacer"></span><button class="icon" data-do="close" aria-label="关闭">'+ico('x')+'</button></div>'+html+'<p class="error" role="alert"></p>'
 if(!dlg.open)dlg.showModal()
 icons()
}
const acts=(label,action,side='')=>'<div class="actions">'+side+'<span class="spacer"></span><button data-do="close" class="white">取消</button><button data-do="'+action+'" class="primary">'+label+'</button></div>'
function ask(title,body,yes,callback){
 modal(title,'<p>'+esc(body)+'</p>'+acts(yes,'confirm'))
 $('dialog').querySelector('[data-do=confirm]').onclick=()=>{dlg.close();callback()}
}
function settings(){
 const status={invalid:'身份验证失败，请粘贴新的 DeepSeek 官方 API Key。',empty:'本机试讲支持分数、方程、函数、正方体线面角的部分常见问法。',ready:'密钥验证通过。各项服务请分别检查。留空保留原密钥。',unverified:'已在本机设置密钥，可点击重新验证。'}[engine]
 modal('工作台设置',`<h3>DeepSeek 连接</h3><p id="keyInfo">${status}</p>
 <label>API Key<input id="secret" autocomplete="off" type="password" spellcheck="false" placeholder="粘贴后验证并保存"></label>
 <p>只保存在本机服务目录，验证成功后生效。在线识别和讲解会把本题发给 DeepSeek，请先裁去学生姓名。<a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noreferrer">获取密钥</a></p>
 <div class="actions"><button class="light" data-do="forget" ${engine==='empty'?'hidden':''}>移除密钥</button><span class="spacer"></span><button class="white" data-do="verify">验证并保存密钥</button></div>
 ${checksHTML}
 <hr><h3>课堂偏好</h3>
 <div class="line"><label>默认学段<select id="selGrade">${levels.map(x=>'<option '+(x===level?'selected':'')+'>'+x+'</option>').join('')}</select></label>
 <label>语音来源<select id="selTTS"><option value="auto">优先在线语音</option><option value="device" ${useCloud?'':'selected'}>系统语音</option></select></label></div>
 <div class="line"><label>在线音色<select id="selVoice"><option value="stella">海星 · 女声</option><option value="tide" ${voice==='tide'?'selected':''}>暗潮 · 男声</option></select></label>
 <label>播放速度<select id="selRate">${[.75,.9,1,1.15,1.25,1.5].map(x=>'<option value="'+x+'" '+(x===rate?'selected':'')+'>'+x+' 倍速</option>').join('')}</select></label></div>
 <p>在线讲解会发送本题，在线语音会发送朗读稿，可能产生费用。可在「在线服务检查」中试听所选音色。</p>
 <div class="actions"><button class="primary" data-do="prefs">完成</button></div>`)
 checks=bindChecks({dialog:dlg,api,setEngine,health:()=>engine})
}
async function changeKey(action,btn){
 const clear=action==='forget',key=$('secret').value.trim()
 if(!clear&&!key&&engine==='empty')throw Error('请先粘贴 API Key。')
 const controls=dlg.querySelectorAll('[data-probe], #checkAll, [data-do=verify], [data-do=forget], #secret')
 for(const c of controls)c.disabled=true
 $('secret').value='';btn.textContent='正在处理…'
 try{
   const result=await api(clear||key?'key':'check',{key,clear})
   setEngine(result.health)
   if(!btn.isConnected)return
   checks?.reset();audio.clear()
   $('keyInfo').classList.remove('issue')
   $('secret').value='';$('keyInfo').textContent=clear?'已移除密钥，正在使用本机试讲。':'密钥验证通过。请展开下方检查，分别验证在线读图、解题和语音。'
   dlg.querySelector('.error').textContent=''
   dlg.querySelector('[data-do=forget]').hidden=clear;notice()
 }catch(e){
   if(!btn.isConnected)return
   $('keyInfo').classList.add('issue')
   $('keyInfo').textContent=e.message+(key?' 新密钥未保存。':'')
   $('keyInfo').scrollIntoView({block:'nearest'})
 }finally{for(const c of controls)c.disabled=false;btn.textContent=clear?'移除密钥':'验证并保存密钥'}
}
const options={throwOnError:false,strict:false,trust:false,maxExpand:240,maxSize:10,output:'html'}
const math=(s,displayMode=false)=>{try{return katex.renderToString(s,{...options,displayMode})}catch{return esc(s)}}
function rich(t){
 const p=t.replace(/\\\((.+?)\\\)/g,(_,expr)=>'$'+expr+'$').replace(/\\\[(.+?)\\\]/g,(_,expr)=>'$'+expr+'$')
 return p.split(/(\$\$[^$]+\$\$|\$[^$\n]+\$)/g).map((s,i)=>i%2?math(s.replace(/^\$+|\$+$/g,'')):esc(s)).join('')
}
function promptText(t){
 if(t.includes('$'))return rich(t)
 const formula=t.replace(/([ABCD])₁/g,'$1_1').replace(/²/g,'^2')
 return formula.split(/(ABCD\s*[-–—]\s*A_1B_1C_1D_1|[ABCD](?:_1)?[ABCD](?:_1)?(?:[ABCD](?:_1)?){0,2}|y\s*=\s*[-+\d .x^²]+|\d+\/\d+\s*[+×÷-]\s*\d+\/\d+)/ig).map((s,i)=>i%2?math(s.trim().replace(/(\d+)\/(\d+)/g,'\\frac{$1}{$2}')):esc(s.replaceAll('_1','₁').replaceAll('^2','²'))).join('')
}
function updateGrade(){
 for(const el of document.querySelectorAll('[data-level]')){
   el.classList.toggle('on',level===el.dataset.level);el.setAttribute('aria-pressed',level===el.dataset.level)
 }
}
function changeStage(v){
 if(!levels.includes(v))return
 localStorage.setItem(stageKey,v)
 $('grades').classList.remove('pick');if(level===v)return
 level=v;updateGrade()
 if(sampleIndex>=0||(!question&&!picture))return demo(samples.findIndex(s=>s[0]===level))
 resetLesson();renderQuestion();notice('已切换为'+level+'。题目已保留，请重新生成该学段的讲解。','','',true)
}
function renderQuestion(){
 flag('qdisplay',!openEdit);flag('question',openEdit)
 $('question').value=question
 out('qdisplay',promptText(question));$('topic').textContent=level+(lesson?'数学  /  '+(sampleIndex>=0?samples[sampleIndex][1]:lesson.title):'数学')
 $('qbadge').textContent=sampleIndex>=0?'示例题':picture?'题图':mode==='manual'?'自编':'题目'
 $('methodName').textContent=method||'讲解要求'
 $('editQuestion').innerHTML=ico(openEdit?'check':'square-pen')+(openEdit?'完成':'编辑')
 $('editQuestion').disabled=busy
 document.body.classList.toggle('proofread',!!picture&&openEdit);flag('photo',!!picture);flag('drop',!picture);flag('reread',!!picture)
 if(picture)$('thumb').src=picture;else $('thumb').removeAttribute('src')
 $('clear').disabled=busy||(!picture&&!question);$('question').disabled=busy
 $('solve').disabled=busy||(!question.trim()&&!lesson)
 $('save').disabled=$('cast').disabled=!lesson||busy
 $('solve').innerHTML=busy?ico('loader-circle','spin')+busy:ico('sparkles')+(lesson&&sampleIndex<0?'重新讲解':'生成讲解')
 flag('board',!!lesson);flag('empty',!lesson)
 icons()
}
function beginEdit(){
 stopVoice()
 openEdit=true;renderQuestion();$('question').focus();$('question').setSelectionRange(question.length,question.length)
}
function resetLesson(){
 variant=false;covered=false;catalogTicket++;offlineStatus='';audio.clear()
 stopVoice();setPen(false);lesson=null;display?.destroy();display=null;step=0;mode='';savedId=null;sampleIndex=-1;strokes=[];tab='scene';$('board').classList.remove('expanded');$('scene').replaceChildren();$('sourceImage').removeAttribute('src')
}
function newQuestion(){
 resetLesson();question='';picture='';method='';openEdit=true;notice();renderQuestion();$('question').focus()
}
function loadLesson(doc,how,id=null,sample=-1){
 resetLesson();sizeIcon();lesson=doc;mode=how;savedId=id;sampleIndex=sample;openEdit=false;notice()
 if(!lesson.steps.length)throw Error('讲解为空，请重新生成。')
 prepareSteps(lesson,how)
 renderQuestion();updateGrade();buildScene();showStep(0);refreshOffline()
}
function demo(i){
 let [s,_,q]=samples[i];const result=localSolve(q,s)||solveEquation(q,s)
 if(!result)throw Error('此例题载入失败，请重新选择。')
 level=s;$('grades').classList.remove('pick');localStorage.setItem(stageKey,level);picture='';method='';question=q;loadLesson(result,'sample',null,i)
}
function fractions(root){
 const m=question.normalize('NFKC').replace(/\s|\$|计算|。|[:：]/g,'').replace(/\\frac\{(\d+)\}\{(\d+)\}/g,'$1/$2').match(/^(\d+)\/(\d+)\+(\d+)\/(\d+)$/)
 const values=lesson.visual.values||m?.slice(1).map(Number)
 if(!values)return
 const [a,b,c,d]=values
 if(![a,b,c,d].every(n=>Number.isInteger(n)&&n>=1&&n<=30)||a>b||c>d)return
 let unit=b
 while(unit%d!==0)unit+=b
 if(unit>30)return
 root.className='fractions'
 const strip=(num,den,color)=>'<div class="fraction-row"><span>'+math('\\frac{'+num+'}{'+den+'}')+'</span><div class="strip">'+Array.from({length:den},(_,i)=>'<b style="background:'+(i<num?color:'#ffffff')+'"></b>').join('')+'</div></div>'
 const x=a*unit/b,y=c*unit/d
 display={setStep(n,cue){
  if(cue==='show_wholes'){
    root.innerHTML='<h3>先比较两个整体</h3><div class="whole"></div><div class="whole"></div>'
    return
  }
  const base=strip(n?x:a,n?unit:b,'#8779ff')+strip(n?y:c,n?unit:d,'#39bdad')
  root.innerHTML='<h3>'+(n===0?'把两个整体平均分':n===1?'换成一样大的小份':'把同样大的份合起来')+'</h3>'+base+(n>1?'<div class="frac-result">'+math('\\frac{'+x+'}{'+unit+'}+\\frac{'+y+'}{'+unit+'}=\\frac{'+(x+y)+'}{'+unit+'}')+'</div>':'')
 },destroy(){root.replaceChildren();root.className=''}}
}
function buildScene(){
 display?.destroy();display=null
 const visual=lesson.visual,el=$('scene')
 el.replaceChildren();el.className=''
 const isCube=visual.type==='cube',plot=visual.type==='function'
 if(isCube)display=mountCube(el,visual,step)
 else if(plot)display=mountPlot(el,visual,step,changed=>{
   variant=changed
   if(variant)player.pause()
   voiceButton()
 })
 else if(visual.demo==='fraction'||mode==='local'||mode==='sample'||mode==='saved'&&lesson.title==='分数的加法')fractions(el)
 out('visualTitle',ico(isCube?'box':plot?'chart-spline':display?'panels-top-left':'presentation')+(isCube?'三维演示':plot?'函数图像':display?'分数演示':'课堂板书'))
 flag('sceneHelp',isCube);out('sceneHelp',ico('hand')+'拖动旋转')
 if(picture)$('sourceImage').src=picture
 flag('tabs',!!picture)
 out('tabs','<button data-do="scene">演示</button><button data-do="image">原图</button>')
 tab=picture&&!display?'image':'scene'
 setTab(tab)
}
function setTab(name){
 setPen(false);tab=name;flag('scene',tab==='scene');flag('photoBoard',tab==='image')
 flag('sceneHelp',tab==='scene'&&lesson?.visual.type==='cube')
 for(const b of $('tabs').children)b.classList.toggle('on',b.dataset.do===tab)
 refreshInk()
}
function renderStep(s){
 return '<div>'+rich(s.body)+'</div>'+(s.formula?'<div class="formula">'+math(s.formula,true)+'</div>':'')
}
function openingCue(cue){
 return cue==='show_wholes'?cue:cue==='show_coefficient'?'hide_curve':cue==='show_perpendicular'?'hide_construction':''
}
function showStep(n,item=null){
 if(!lesson||n<0||n>=lesson.steps.length)return
 if(!item)stopVoice()
 const hint=item?item.hint:$('voiceMode').value==='hint'
 const opening=hint||project&&!item?plan(lesson,n)[0]:null
 const cue=item?.cue||openingCue(opening?.cue)
 const hold=item?item.holdBoard:project&&opening?.holdBoard
 covered=!!hint||!!hold||['show_wholes','hide_curve','show_coefficient','hide_construction','show_perpendicular'].includes(cue)
 const keepPen=item&&n===step&&drawing
 step=n;setPen(keepPen||false)
 const steps=lesson.steps
 let old=$('steps').scrollTop
 out('steps',steps.map((s,i)=>{
 const active=i===step,done=i<step
 const title=project&&i>n||active&&(hint||hold)?'第 '+(i+1)+' 步':s.title
 const prompt=hint?s.hint:hold&&item?.waitForTeacher?item.text:cue==='show_wholes'?'这两条纸带一样长吗？':['hide_construction','show_perpendicular'].includes(cue)?'垂足在哪里？':s.hint
 const body=active&&!covered?renderStep(s):''
 const question=prompt?'<div class="hint">'+ico('lightbulb')+'<span>'+rich(prompt)+'</span></div>':''
 const reveal=covered?'<button class="speak reveal" data-do="reveal">显示本步板书</button>':''
 return '<section class="step '+(active?'active':done?'done':'')+'"><button class="stephead" data-step="'+i+'" aria-expanded="'+active+'"><span class="num">'+(done?ico('check'):i+1)+'</span><span>'+rich(title)+'</span>'+ico(active?'chevron-up':'chevron-down')+'</button>'+(active?'<div class="stepbody">'+body+question+reveal+'</div>':'')+'</section>'
 }).join(''))
 $('steps').scrollTop=old
 const target=$('steps').querySelector('.active')
 const top=target.getBoundingClientRect().top-$('steps').getBoundingClientRect().top
 if(top<0||top+target.offsetHeight>$('steps').clientHeight)$('steps').scrollTop+=top-6
 const shown=hint||hold||cue==='hide_construction'?Math.max(0,n-1):n
 display?.setStep(shown,cue,steps[shown].plotStage)
 if(!display){
   out('scene','<div class="blackboard">'+steps.slice(0,covered?n:n+1).map((s,i)=>'<section><h3>'+(i+1)+'. '+rich(s.title)+'</h3>'+renderStep(s)+'</section>').join('')+(covered?'<h3>'+rich(steps[n].hint||'请先思考')+'</h3>':'')+'</div>')
   const bb=$('scene').firstElementChild;bb.scrollTop=bb.scrollHeight
 }
 $('prev').disabled=n===0
 out('count','<b>'+(n+1)+'</b> / '+steps.length)
 out('next',step<steps.length-1?'下一步 '+ico('chevron-right'):ico('rotate-ccw')+'从头讲')
 $('editStep').title='修改这一步的板书和语音'
 voiceButton();icons();refreshInk()
}

function spin(x=''){
 busy=x
 for(const id of ['reread','paste','drop','examples','thumb','methodName','manual','settings','save','solve','cast','clear'])if($(id))$(id).disabled=!!busy
 $('file').disabled=!!busy
 document.querySelectorAll('header button,#photo button').forEach(b=>b.disabled=!!busy)
 renderQuestion()
}
async function upload(file){
 if(busy)return
 if(!file?.type.startsWith('image/'))return notice('请上传一张题目图片，支持截图或手机拍照。')
 if(file.size>25*1024**2)return notice('请选择小于 25 MB 的图片。')
 spin('读取图片');notice()
 try{
   const url=URL.createObjectURL(file),im=new Image()
   try{im.src=url;await im.decode()}finally{URL.revokeObjectURL(url)}
   const sz=Math.min(1,2250/Math.max(im.naturalWidth,im.naturalHeight))
   const canvas=document.createElement('canvas');canvas.width=Math.ceil(im.naturalWidth*sz);canvas.height=Math.ceil(im.naturalHeight*sz)
   const pen=canvas.getContext('2d');pen.fillStyle='#fff';pen.fillRect(0,0,canvas.width,canvas.height);pen.drawImage(im,0,0,canvas.width,canvas.height)
   newQuestion();picture=canvas.toDataURL('image/jpeg',.93)
 }catch{spin();return notice('图片无法打开，请换成清晰的 JPEG 或 PNG 截图。')}
 await reread()
}
async function reread(){
 if(!picture)return
 spin('正在读图');notice()
 let result,err=''
 try{
   if(engine==='ready'||engine==='unverified'){
     try{result=await api('read',{image:picture,stage:level})}catch(e){err=e.message}
   }
   if(!result&&apple){
     notice('正在本机识别图片，第一次使用需要准备识图工具。','','',true)
     result=await api('local-read',{image:picture})
   }
   if(!result)throw Error('请对照原图输入题目，或在设置中连接 DeepSeek。')
   resetLesson();question=result.text;openEdit=true
   notice([err,result.uncertain||'请核对题干、数字和图形条件。'].filter(Boolean).join(' '),'preview','对照原图',!err)
 }catch(e){notice([err,e.message].filter(Boolean).join(' '),'preview','查看原图')}
 finally{spin();beginEdit()}
}
function handleFallback(reason){
 let result
 try{result=localSolve(question,level)||solveEquation(question,level)}catch{}
 if(result&&!method){
   loadLesson(result,'local')
   notice(reason?reason+' 已按本机规则生成，请校对后再投屏。':'已用本机规则讲解。请核对题目和学段。','settings','连接 DeepSeek',!reason)
 }else{
   notice((reason?reason+' ':'')+(method?'指定讲法需要连接 DeepSeek。':'本机仅支持部分分数四则、一元一次和二次方程、一次或二次函数、正方体线面角。请连接 DeepSeek 讲这道题，或点下方「自编板书」。'),'settings','打开设置')
 }
}
async function generate(){
 if(busy||!question.trim())return
 if(/二次函数|抛物线/.test(question)&&/x2(?!\d)/i.test(question)){
   beginEdit();return notice('请核对 x2：如果是平方，请改成 x² 或 x^2；如果是下标，请写 x_2。')
 }
 openEdit=false;stopVoice();notice()
 const sample=samples.findIndex(s=>s[0]===level&&s[2]===question)
 if(sample>=0&&!method&&!picture){demo(sample);toast('已重新载入示例讲解');return}
 if(!['ready','unverified'].includes(engine)){renderQuestion();return handleFallback('')}
 spin('正在解题')
 try{
  const result=await api('solve',{text:question,image:picture||undefined,stage:level,method})
  setEngine('ready');loadLesson(result,'online');toast('已生成讲解，请先核对板书和图形')
 }catch(e){
   if(['auth','missing','network','balance','permission','timeout','rate_limit','upstream'].includes(e.code))handleFallback(e.message)
   else notice(e.message,'settings','检查设置')
 }finally{spin()}
}
function editStep(i){
 const s=lesson.steps[i]
 modal('修改第 '+(i+1)+' 步',`<label>步骤标题<input id="sName" value="${esc(s.title)}" maxlength="60"></label><label>课堂提问<input id="sHint" value="${esc(s.hint)}"></label><label>讲解文字<textarea id="sBody" rows="3">${esc(s.body)}</textarea></label><label>板书公式（LaTeX）<textarea id="sMath" rows="2">${esc(s.formula)}</textarea></label><div id="mathPreview"></div><label>语音讲稿<textarea id="sRead" rows="3" maxlength="5000">${esc(s.speech)}</textarea></label><p>如有修改，请同步核对讲稿和图形。手工编辑只更改这一步的文字、公式与语音。</p>`+acts('应用修改','applyStep'))
 const view=()=>out('mathPreview',bytes('sMath')?'<div class="formula">'+math(bytes('sMath'),true)+'</div>':'')
 $('sMath').oninput=view;view()
}
const bytes=id=>$(id).value.trim()
function manual(){
 if(!question.trim()&&!picture)return toast('请先上传题图或输入一道题。')
 modal('自编板书','<p>每隔一个空行开始下一步。每步第一行是标题，之后是板书。用 $…$ 标记公式。</p><textarea id="manualInput" rows="11" placeholder="读题\n圈出已知条件。\n\n列式\n写出第一步算式。\n\n检验\n把结果代回原题。"></textarea>'+acts('开始讲解','applyManual'))
}
function createManual(){
 const parts=bytes('manualInput').split(/\n\s*\n/).filter(Boolean)
 if(!parts.length||parts.length>10)throw Error('请填写 1 至 10 个步骤。')
 const steps=parts.map((p,i)=>{
   const [head,...line]=p.split('\n')
   const body=line.join('\n')||head
   return {title:line.length?head:'第 '+(i+1)+' 步',body,hint:'',formula:'',speech:body}
 })
 dlg.close();loadLesson({steps,title:'自编板书',visual:{type:'none'}},'manual')
}
const voiceSettings=()=>({rate,voice,useCloud,nativeVoice,health:engine,lessonId:savedId})
const audio=createAudio({api,settings:voiceSettings,notify:toast})
const player=createPlayer({
 sources:audio.sources,
 onState(snapshot){voiceState=snapshot;voiceButton()},
 onStart(item){
   if(step!==item.step||item.cue||item.hint||item.holdBoard||item.revealBoard||covered&&item.at===0)showStep(item.step,item)
 }
})
let voiceState={state:'idle'},offlineStatus='',variant=false,covered=false,disposeRehearsal=null
function voiceButton(){
 const {state,item,source,message}=voiceState
 const running=['preparing','playing'].includes(state),hold=['paused','waiting'].includes(state)
 const action=running?['pause','暂停']:hold?['play','继续']:state==='failed'?['rotate-ccw','重试']:['volume-2','语音讲解']
 out('voice',ico(action[0])+action[1])
 $('voice').disabled=variant
 $('voice').setAttribute('aria-pressed',String(running))
 $('replay').disabled=variant||!item
 $('stopVoice').disabled=state==='idle'
 const sourceName=providers(voiceSettings()).find(p=>p.available)?.label||'浏览器朗读'
 const position=item?' · '+(item.at+1)+'/'+item.total+' 句':''
 const label={
   idle:offlineStatus||sourceName,preparing:'准备中 · '+source,playing:source+position,
   paused:'已暂停'+position,waiting:'等待学生回答 · 点继续',failed:message,ended:'本次讲解结束'
 }[state]
 const status=$('voiceStatus')
 status.dataset.state=variant?'paused':state
 status.textContent=status.title=variant?'变式中 · 恢复原题后再讲':label
 icons()
}
let catalogTicket=0
async function refreshOffline(){
 const ticket=++catalogTicket
 offlineStatus=''
 voiceButton()
 if(!savedId||!lesson)return
 try{
   const files=await catalog(savedId)
   if(ticket!==catalogTicket)return
   const {ready,total}=inventory(plan(lesson,0,'continuous'),providers(voiceSettings()),files)
   if(files.size)offlineStatus=(ready===total?'离线已就绪':'已离线')+' · '+ready+'/'+total+' 段'
   voiceButton()
 }catch{ /* Offline storage is optional for live classroom playback. */ }
}
function stopVoice(){player.stop()}
function speak(){
 if(!lesson||variant)return
 if(['preparing','playing'].includes(player.state))return player.pause()
 if(player.state==='waiting'&&!voiceState.hasNext){
   player.resume()
   if(covered)return showStep(step,{reveal:true})
   if(step+1<lesson.steps.length)return showStep(step+1)
   return
 }
 if(['waiting','paused'].includes(player.state))return player.resume()
 if(player.state==='failed')return player.replay()
 const queue=plan(lesson,step,$('voiceMode').value)
 const first=queue[0]
 const cue=openingCue(first?.cue)
 if(first?.hint||first?.holdBoard||cue)showStep(step,{...first,cue})
 player.start(queue)
}
function rehearse(){
 const index=player.state==='failed'?voiceState.item.step:step
 disposeRehearsal=openRehearsal({dialog:dlg,modal,lesson,step:index,esc,renderStep,audio,settings:voiceSettings,save,refresh:refreshOffline})
}
$('voiceMode').onchange=()=>showStep(step)
function refreshInk(){
 const can=$('ink')
 if(!can||!lesson||!can.clientWidth)return
 const m=window.devicePixelRatio||1,w=can.width=Math.round(can.clientWidth*m),h=can.height=Math.round(can.clientHeight*m)
 const ctx=can.getContext('2d')
 ctx.lineCap='round';ctx.lineJoin='round';ctx.lineWidth=m*3
 for(const stroke of strokes){
  if(stroke.key!==step+tab)continue
  ctx.strokeStyle=stroke.color;ctx.beginPath()
  stroke.pts.forEach(([x,y])=>ctx.lineTo(x*w,y*h))
  ctx.stroke()
 }
}
function setPen(on){
 drawing=on;flag('ink',on||!!lesson&&strokes.some(s=>s.key===step+tab))
 $('ink').style.pointerEvents=on?'auto':'none';flag('pens',on)
 $('draw').classList.toggle('on',on)
 $('draw').innerHTML=ico('pencil-line')+(on?'收笔':'批注')
 if(on){document.querySelectorAll('[data-col]').forEach(b=>{b.style.setProperty('--dot',b.dataset.col);b.classList.toggle('on',b.dataset.col===paint)})}
 icons();refreshInk()
}
function strokePoint(e){let box=$('ink').getBoundingClientRect();return [(e.clientX-box.x)/box.width,(e.clientY-box.y)/box.height]}
$('ink').onpointerdown=e=>{
 if(!drawing)return
 $('ink').setPointerCapture(e.pointerId)
 let pt=strokePoint(e)
 line={key:step+tab,color:paint,pts:[pt,[pt[0]+.001,pt[1]+.001]]};strokes.push(line);refreshInk()
}
$('ink').onpointermove=e=>{if(line&&drawing&&$('ink').hasPointerCapture(e.pointerId)){line.pts.push(strokePoint(e));refreshInk()}}
$('ink').onpointerup=$('ink').onpointercancel=()=>line=null
new ResizeObserver(()=>refreshInk()).observe($('stage'))
function projectMode(on){
 project=on;stopVoice();setPen(false)
 document.body.classList.toggle('project',on);flag('screen-title',on)
 $('board').classList.remove('expanded')
 if(on){
  out('projectQ',promptText(question||'请看原题图'))
  document.body.style.setProperty('--qheight',$('screen-title').offsetHeight+'px')
  showStep(0);window.scrollTo(0,0)
  document.documentElement.requestFullscreen?.().catch(()=>toast('已进入大字投屏模式'))
 }else{
  if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})
  showStep(step)
 }
}
new ResizeObserver(()=>{if(project)document.body.style.setProperty('--qheight',$('screen-title').offsetHeight+'px')}).observe($('screen-title'))
function showSamples(){
 modal('选择一道示例题','<p>切换示例时会同步记住对应学段。</p>'+samples.map(([s,name,q],i)=>'<button class="choice" data-demo="'+i+'"><strong>'+s+'　'+name+'</strong><span>'+promptText(q)+'</span></button>').join(''))
}
async function record(action,row){
 const db=await new Promise((resolve,reject)=>{
   const q=indexedDB.open('math-teacher-v1',1)
   q.onupgradeneeded=()=>q.result.createObjectStore('lessons',{keyPath:'id'})
   q.onerror=()=>reject(Error('题库未能打开，请检查浏览器存储权限。'));q.onsuccess=()=>resolve(q.result)
 })
 try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction('lessons',action==='getAll'?'readonly':'readwrite')
   const req=tx.objectStore('lessons')[action](row)
   tx.oncomplete=()=>resolve(req.result)
   tx.onabort=()=>reject(Error('题库保存失败，请检查浏览器可用空间。'))
 })}finally{db.close()}
}
async function save(announce=true){
 const doc=lesson,id=savedId||crypto.randomUUID()
 const row=structuredClone({id,question,picture,method,lesson,level,strokes,updated:Date.now()})
 await record('put',row)
 const keep=new Set(plan(row.lesson,0,'continuous').filter(x=>!x.warning).map(x=>x.text))
 let cleanup=true
 try{await pruneClips(id,keep)}catch{cleanup=false}
 if(lesson===doc){
   savedId=id;refreshOffline()
   if(announce)toast(cleanup?'已保存到本机题库':'讲稿已保存，但旧音频清理失败。')
 }
 return id
}
let saved=[]
async function library(){
 stopVoice()
 saved=(await record('getAll')).sort((a,b)=>b.updated-a.updated)
 modal('我的题库','<p>保存在这台电脑的当前浏览器中，点击题目即可打开。</p>'+(saved.length?saved.map((a,i)=>'<div class="saveditem"><button class="choice" data-load="'+i+'"><strong>'+esc(a.level)+'　'+esc(a.lesson.title)+'</strong><p>'+esc(a.question||'图片题')+'</p><small>'+new Date(a.updated).toLocaleString('zh-CN')+'</small></button><button class="icon" aria-label="删除题目" data-del="'+i+'">'+ico('trash-2')+'</button></div>').join(''):'<p style="padding:34px 0;text-align:center">题库还是空的。点击「保存本题」留住讲解和批注。</p>'))
}


const go=(n)=>{if(n<0)return;showStep(n>=lesson.steps.length?0:n)}
const sizeIcon=()=>{const expanded=$('board').classList.contains('expanded');$('expand').title=expanded?'恢复双栏':'放大演示';$('expand').setAttribute('aria-label',$('expand').title);out('expand',ico(expanded?'minimize':'maximize'));icons()}
const actions={
 home(){if(question||picture||lesson)window.scrollTo({top:0,behavior:'smooth'});else beginEdit()},
 file(){if(!busy)$('file').click()},
 async paste(){
   try{const items=await navigator.clipboard.read()
     for(const item of items){const type=item.types.find(t=>t.startsWith('image/'));if(type)return upload(await item.getType(type))}
   }catch{}
   $('question').focus();toast('请用 ⌘V 或 Ctrl+V 粘贴一张图片，或直接拖到页面。')
 },
 'remove-photo'(){picture='';resetLesson();notice();beginEdit()},
 preview(){modal('原始题图','<img id="zoomPhoto" alt="原始题图">','preview');$('zoomPhoto').src=picture},
 reread,solve:generate,edit(){if(openEdit){openEdit=false;renderQuestion()}else beginEdit()},
 examples:showSamples,settings,
 prefs(){const value=$('selGrade').value
   rate=Number($('selRate').value);voice=$('selVoice').value;useCloud=$('selTTS').value==='auto'
   localStorage.setItem(speedKey,rate);localStorage.setItem('math.voice',voice);localStorage.setItem('math.tts',useCloud?'auto':'device')
   stopVoice();audio.clear();dlg.close();changeStage(value);refreshOffline();toast('已保存本机偏好')
 },
 verify:btn=>changeKey('verify',btn),forget:btn=>changeKey('forget',btn),
 dismiss:()=>notice(),close:()=>dlg.close(),clear:newQuestion,manual,applyManual:createManual,
 method(){modal('这道题想怎么讲','<p>仅本题生效，换题后继续使用默认学段。指定讲法需要连接 DeepSeek。</p><textarea id="methodInput" maxlength="1500" rows="4" placeholder="例如：尚未学过向量法，请用几何法讲。">'+esc(method)+'</textarea>'+acts('应用要求','applyMethod'))},
 applyMethod(){const m=bytes('methodInput');dlg.close();if(m!==method){method=m;resetLesson();renderQuestion();notice(m?'讲解要求已更新。请重新生成讲解。':'已恢复默认讲法。','','',true)}},
 draw:()=>setPen(!drawing),undo(){const j=strokes.findLastIndex(x=>x.key===step+tab);if(j>=0)strokes.splice(j,1);refreshInk()},
 wipe(){strokes=strokes.filter(x=>x.key!==step+tab);refreshInk()},
 scene:()=>setTab('scene'),image:()=>setTab('image'),
 expand(){stopVoice();$('board').classList.toggle('expanded');sizeIcon();$('board').scrollIntoView({block:'start'})},
 cast:()=>projectMode(true),exit:()=>projectMode(false),
 async fullscreen(){if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()},
 prev:()=>go(step-1),next:()=>go(step+1),voice:speak,editstep:()=>editStep(step),
 rehearse,stopVoice,replay:()=>player.replay(),
 reveal(){stopVoice();showStep(step,{reveal:true})},
 applyStep(){
  if(!bytes('sName')||!bytes('sRead')||!(bytes('sBody')||bytes('sMath')))throw Error('请填写步骤名称、板书和语音讲稿。')
  if(bytes('sMath'))try{katex.renderToString(bytes('sMath'),{...options,throwOnError:true})}catch{throw Error('关键公式无法排版，请核对括号和 LaTeX 命令。')}
  const previous=lesson.steps[step],speech=bytes('sRead')
  const segments=speech===previous.speech?segmentsFor(previous):splitSpeech(speech,segmentsFor(previous))
  lesson.steps[step]={...previous,title:bytes('sName'),hint:bytes('sHint'),body:bytes('sBody'),formula:bytes('sMath'),speech,segments}
  dlg.close();showStep(step);refreshOffline();toast('已修改本步，请保存本题以便下次使用')
 },save,library
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('button')
 if(!b||b.disabled)return
 const a=b.dataset
 try{
  if(a.do){
    if(busy&&!['dismiss','preview','close'].includes(a.do))return
    await actions[a.do]?.(b)
  }
  else if(a.step!=null)showStep(Number(a.step))
  else if(a.level)changeStage(a.level)
  else if(a.demo){dlg.close();demo(+a.demo)}
  else if(a.col){paint=a.col;setPen(true)}
  else if(a.del){
    const key=saved[+a.del].id
    ask('删除保存的题目','这份讲解和对应的离线语音将从本机题库中移除。','删除',async()=>{
      try{
        await pruneClips(key);await record('delete',key)
        if(key===savedId){savedId=null;audio.clear();refreshOffline()}
        await library()
      }catch(err){warn(err)}
    })
  }else if(a.load){
    let rec=saved[+a.load]
    dlg.close();level=rec.level;localStorage.setItem(stageKey,level);question=rec.question;picture=rec.picture;method=rec.method
    loadLesson(rec.lesson,'saved',rec.id);strokes=rec.strokes||[];setPen(false);window.scrollTo(0,0)
  }
 }catch(err){warn(err)}
})
$('question').addEventListener('input',()=>{
 let start=$('question').selectionStart,end=$('question').selectionEnd
 question=$('question').value;notice()
 if(lesson){resetLesson();renderQuestion();$('question').setSelectionRange(start,end)}
 $('clear').disabled=!question&&!picture;$('solve').disabled=!question.trim()
})
$('qdisplay').onclick=()=>{if(!busy)beginEdit()}
$('qdisplay').onkeydown=e=>{if(e.key==='Enter'&&!busy)beginEdit()}
$('file').onchange=e=>{if(e.target.files[0])upload(e.target.files[0]);e.target.value=''}
document.addEventListener('paste',e=>{
 if(dlg.open||project||busy)return
 const file=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'))
 if(file){e.preventDefault();upload(file);return}
 if(document.activeElement!==$('question')&&e.clipboardData.getData('text/plain')&&!window.getSelection().toString()){
  e.preventDefault();newQuestion();question=e.clipboardData.getData('text/plain').slice(0,10000);beginEdit()
 }
})
document.addEventListener('dragover',e=>{e.preventDefault();if(!project&&!busy&&!dlg.open)document.body.classList.add('drag')})
document.addEventListener('dragleave',e=>{if(!e.relatedTarget)document.body.classList.remove('drag')})
document.addEventListener('drop',e=>{
 e.preventDefault();document.body.classList.remove('drag')
 if(!project&&!busy&&!dlg.open){
  if(e.dataTransfer.files.length!==1)return notice('一次请拖入一张题图。')
  upload(e.dataTransfer.files[0])
 }
})
document.addEventListener('keydown',e=>{
 if(dlg.open||busy)return
 if((e.metaKey||e.ctrlKey)&&e.key==='Enter'&&!project){e.preventDefault();generate();return}
 if(e.key==='Escape'){
   if(drawing)return setPen(false)
   if($('board').classList.contains('expanded')){actions.expand();return}
   if(project)return projectMode(false)
 }
 if(!lesson||e.target.closest('textarea,input,select,.cube-scene')||e.altKey||e.metaKey||e.ctrlKey)return
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();go(step+(e.key==='ArrowRight'?1:-1))}
})

document.addEventListener('fullscreenchange',()=>{if(project&&!document.fullscreenElement){stopVoice();toast('已退出全屏，按 Esc 返回备课')}})
window.addEventListener('pagehide',()=>{stopVoice();if(dlg.open)dlg.close();disposeRehearsal?.();checks?.dispose()})
dlg.onclose=()=>{
 if(dlg.open)return
 disposeRehearsal?.();disposeRehearsal=null
 checks?.dispose();checks=null
 const key=$('secret');if(key)key.value=''
 dlg.replaceChildren()
}
dlg.addEventListener('click',e=>{if(e.target===dlg){const rect=dlg.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)dlg.close()}})
$('shortcut').textContent=/Mac|iPhone|iPad/i.test(navigator.platform)?'⌘ V':'Ctrl V'
const initialLevel=localStorage.getItem(stageKey)
demo(Math.max(0,samples.findIndex(([l])=>l===level)))
if(!initialLevel) {
 localStorage.removeItem(stageKey)
 $('grades').classList.add('pick')
 $('grades').title='选择学段，下次打开自动记住'
}
api('status').then(async s=>{
 apple=s.apple;nativeVoice=s.nativeVoice||'';setEngine(s.health)
 if(s.health==='unverified'&&!busy&&!dlg.open)try{setEngine((await api('check',{})).health)}catch{}
}).catch(()=>notice('未连接本机服务，请运行「启动数学工作台」后刷新页面。'))
