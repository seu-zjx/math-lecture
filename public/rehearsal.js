import {createPlayer} from './player.js'
import {plan,segmentsFor,readingFor,splitSpeech} from './segments.js'
import {checkSpoken} from './reading.js'
import {catalog,inventory,providers,pruneClips,storeClip} from './recordings.js'

const cueNames={show_perpendicular:'作垂线',show_projection:'画射影',show_angle:'标出角',
  show_coefficient:'看系数',show_curve:'显示曲线',show_wholes:'看整体',show_parts:'等分纸带'}
const units=n=>n<1024*1024?Math.ceil(n/1024)+' KB':(n/1024/1024).toFixed(1)+' MB'

export function openRehearsal({dialog,modal,lesson,step,esc,renderStep,audio,settings,save,refresh,markEdited,variant}){
  // A background key check may finish while the teacher is reading the estimate.
  // Never change a local rehearsal into a paid one behind the open dialog.
  const allowCloud=settings().useCloud&&settings().health==='ready'
  modal(variant?'语音备课 · 变式':'语音备课',`<div class="segment prepTabs">
    <button id="scriptTab" class="on">逐句试听</button>
    <button id="offlineTab">全题离线</button>
  </div>
  <section id="scriptPanel">
    <select id="scriptStep" aria-label="选择讲稿步骤"></select>
    <details class="scriptBoard"><summary>对照本步板书与提问</summary><div id="scriptBoard"></div></details>
    <p>下方是实际朗读稿。可改读音或设置提问停顿，不改原板书。${allowCloud?'在线试听将发送本句，可能产生费用。':''}</p>
    <div id="sentences"></div>
    <div class="actions">
      <button id="resplit" class="light">按标点拆句</button>
      <span class="spacer"></span>
      <button id="applyReading" class="primary">确认本步</button>
    </div>
    <p id="scriptFeedback" role="status"></p>
  </section>
  <section id="offlinePanel" hidden>
    <h3 id="offlineTitle"></h3>
    <progress id="offlineProgress" max="1" value="0"></progress>
    <p id="offlineDetails"></p><p id="offlineInfo" role="status"></p>
    <div class="actions">
      <button id="clearClips" class="light">清除本题音频</button>
      <span class="spacer"></span>
      <button id="prepare" class="primary">保存本题并准备</button>
    </div>
    <div id="failedClips"></div>
    <hr><p>仅保存到当前浏览器的本机题库，不包含「仅提示」。改稿后可只补缺段。删除题目或清理站点数据会移除音频。</p>
  </section>`,'rehearsal')
  const $=id=>dialog.querySelector('#'+id)
  const error=message=>{dialog.querySelector('.error').textContent=message}
  const say=message=>{$('scriptFeedback').textContent=message}
  let current=step,parts,dirty=false,active=-1,job=null,files=new Map(),closed=false
  const failures=new Map()
  const preview=createPlayer({sources:audio.sources,onState({state,message,source}){
    if(closed)return
    const buttons=dialog.querySelectorAll('[data-listen]')
    buttons.forEach((btn,i)=>btn.textContent=i===active&&['playing','preparing'].includes(state)?'停止':'试听')
    if(state==='failed')error(message)
    else if(state==='preparing')say('正在准备… '+source)
    else if(state==='playing')say('正在试听第 '+(active+1)+' 句 · '+source)
    else if(state==='ended')say('试听结束 · '+source)
    else say('')
  }})
  function markDirty(){
    if(preview.state!=='idle')preview.stop()
    dirty=true;error('')
    $('scriptStep').disabled=$('offlineTab').disabled=$('resplit').disabled=true
    say('改动尚未应用。请确认本步，或关闭窗口放弃这次改动。')
  }
  function renderParts(){
    $('sentences').innerHTML=parts.map((segment,i)=>{
      const {text,warning}=readingFor(segment)
      const action=cueNames[segment.onStart]
      return `<div class="sentence">
        <div class="original">${i+1}. ${esc(segment.text)}</div>
        <textarea aria-label="第 ${i+1} 句实际朗读稿" rows="1" maxlength="5000" placeholder="请写成能直接朗读的口语">${esc(text)}</textarea>
        ${warning?'<p class="readingWarning">'+esc(warning)+'</p>':''}
        <div class="line">${typeof action==='string'?'<small class="stagepill">'+action+'</small>':''}
          <label><input type="checkbox" ${segment.waitForTeacher?'checked':''}>讲完等学生</label>
          <span class="spacer"></span><button class="speak" data-listen="${i}">试听</button>
        </div></div>`
    }).join('')
    $('resplit').hidden=splitSpeech(lesson.steps[current].speech).length<=parts.length
    $('sentences').scrollTop=0
    for(const [i,row] of [...$('sentences').children].entries()){
      const field=row.querySelector('textarea')
      field.oninput=()=>{
        markDirty()
        parts[i].spoken=field.value.trim()
        const warning=row.querySelector('.readingWarning')
        if(warning)warning.textContent=checkSpoken(parts[i].spoken)
      }
      row.querySelector('input').onchange=e=>{markDirty();parts[i].waitForTeacher=e.target.checked}
      row.querySelector('button').onclick=()=>{
        error('')
        if(active===i&&['playing','preparing'].includes(preview.state))return preview.stop()
        const text=field.value.trim(),warning=checkSpoken(text)
        if(warning)return error(warning)
        active=i
        preview.start([{text,allowCloud}])
      }
    }
  }
  function edit(){
    preview.stop();error('')
    const s=lesson.steps[current]
    parts=segmentsFor(s).map(item=>({...item}))
    $('scriptStep').innerHTML=lesson.steps.map((s,i)=>'<option value="'+i+'">'+(i+1)+'. '+esc(s.title)+(s.needsReview?' · 待确认':'')+'</option>').join('')
    $('scriptStep').value=current
    $('scriptBoard').innerHTML=renderStep(s)+(s.hint?'<div class="hint">'+esc(s.hint)+'</div>':'')
    dialog.querySelector('.scriptBoard').open=!!s.needsReview
    if(s.needsReview)say('在线生成的讲稿需逐步核对，确认后才能课堂播放。')
    renderParts()
  }
  $('scriptStep').onchange=e=>{current=Number(e.target.value);edit()}
  $('resplit').onclick=()=>{
    markDirty()
    parts=splitSpeech(lesson.steps[current].speech,parts)
    renderParts()
  }
  $('applyReading').onclick=()=>{
    preview.stop()
    const issue=parts.findIndex(item=>readingFor(item).warning)
    if(issue>=0)return error('第 '+(issue+1)+' 句：'+readingFor(parts[issue]).warning)
    const s=lesson.steps[current]
    if(dirty||s.needsReview)markEdited()
    s.segments=parts
    delete s.needsReview
    dirty=false
    $('scriptStep').disabled=$('offlineTab').disabled=$('resplit').disabled=false
    failures.clear()
    edit()
    say('本步已确认。点击「'+(variant?'保存变式':'保存本题')+'」可留到下次使用。')
    refresh()
  }

  function update(){
    const queue=plan(lesson,0,'continuous')
    const prefs=settings()
    const choices=providers(allowCloud?prefs:{...prefs,health:'unverified'})
    const info=inventory(queue,choices,files)
    const {ready,total,review,bytes,jobs,chars,target}=info
    $('offlineTitle').textContent=(ready===total?'离线已就绪':'离线语音')+' · '+ready+' / '+total+' 段'
    $('offlineProgress').max=total;$('offlineProgress').value=ready
    const source=target?'目标音色：'+target.label+' · 待合成 '+jobs.size+' 段，约 '+chars+' 字。':'缺少可合成音频的语音服务。'
    $('offlineDetails').textContent=source+' 已占用 '+units(bytes)+'。'+(target?.api==='voice'?'合成将向 DeepSeek 发送缺少的朗读稿，可能产生费用。':'')+
      (review?' 有 '+review+' 段未核对，请先在「逐句试听」中确认。':'')
    $('prepare').disabled=!job&&(!jobs.size||review>0)
    $('prepare').textContent=job?'停止准备':variant?'保存变式并准备':'保存本题并准备'
    $('clearClips').disabled=!!job||!files.size
    $('scriptTab').disabled=!!job
    $('failedClips').replaceChildren()
    for(const [key,{item,message}] of failures){
      const row=document.createElement('div'),retry=document.createElement('button')
      row.className='line'
      const detail=document.createElement('span')
      detail.textContent='第 '+(item.step+1)+' 步，第 '+(item.at+1)+' 句 · '+message
      retry.className='light';retry.textContent='只重试这句';retry.disabled=!!job||!jobs.has(key)
      retry.onclick=()=>prepare(key)
      row.append(detail,retry);$('failedClips').append(row)
    }
    return info
  }
  async function prepare(only){
    if(job){job.abort();return}
    error('')
    if(!only)failures.clear()
    $('clearClips').textContent='清除本题音频'
    const {target,jobs,review}=update()
    if(!target||review||only&&!jobs.has(only))return
    job=new AbortController()
    const {signal}=job
    update()
    try{
      const lessonId=await save(false)
      signal.throwIfAborted()
      files=await catalog(lessonId)
      signal.throwIfAborted()
      const batch=only?[[only,jobs.get(only)]]:[...jobs]
      let count=0
      for(const [key,item] of batch){
        if(files.has(key))continue
        signal.throwIfAborted()
        $('offlineInfo').textContent='正在准备 '+(++count)+' / '+batch.length+' · 第 '+(item.step+1)+' 步，第 '+(item.at+1)+' 句'
        try{
          const blob=await audio.synthesize(target,item.text,signal)
          signal.throwIfAborted()
          await storeClip(lessonId,key,blob)
          files.set(key,blob.size)
          failures.delete(key)
        }catch(e){
          signal.throwIfAborted()
          failures.set(key,{item,message:e.message})
          if(['auth','balance','permission','rate_limit','network','timeout','upstream','native'].includes(e.code))break
        }
        signal.throwIfAborted()
        update()
      }
      if(!closed)$('offlineInfo').textContent=failures.size?'部分语音未准备好，可检查设置后重试。':'已保存本题和合成音频。'
    }catch(e){
      if(!closed)$('offlineInfo').textContent=signal.aborted?'已停止，已保存的段落可继续使用。':e.message
    }finally{
      job=null
      if(!closed)update()
      refresh()
    }
  }
  $('prepare').onclick=()=>prepare()
  $('clearClips').onclick=async()=>{
    if($('clearClips').textContent!=='确认清除'){
      $('clearClips').textContent='确认清除'
      $('offlineInfo').textContent='再点一次仅清除本题的已存音频，保留讲稿和批注。'
      return
    }
    try{
      await pruneClips(settings().lessonId)
      audio.clear();files.clear();failures.clear();refresh()
      if(closed)return
      $('clearClips').textContent='清除本题音频'
      $('offlineInfo').textContent='已清除本题音频。'
      update()
    }catch(e){if(!closed)error(e.message)}
  }
  async function toggle(offline){
    if(dirty||job)return
    preview.stop();error('')
    $('scriptTab').classList.toggle('on',!offline)
    $('offlineTab').classList.toggle('on',offline)
    $('scriptPanel').hidden=offline;$('offlinePanel').hidden=!offline
    if(!offline)return
    $('clearClips').textContent='清除本题音频'
    $('prepare').disabled=$('clearClips').disabled=true
    $('offlineInfo').textContent='正在读取本机音频…'
    try{
      files=await catalog(settings().lessonId)
      if(closed)return
      $('offlineInfo').textContent=''
      update()
    }catch(e){
      if(!closed){$('offlineInfo').textContent='';error(e.message)}
    }
  }
  $('scriptTab').onclick=()=>toggle(false)
  $('offlineTab').onclick=()=>toggle(true)
  edit()
  return ()=>{closed=true;preview.stop();job?.abort()}
}
