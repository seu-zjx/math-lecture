// These checks deliberately do not receive the teacher's question or picture.
const probe='4x+7=39'
const sample='把八代入原式，等式两边都等于三十九。'
const names={check:'密钥验证',read:'题图识别',solve:'分步解题',voice:'语音合成'}
const reasons={missing:'未配置',auth:'认证失败',balance:'余额不足',permission:'权限不足',timeout:'超时',
  rate_limit:'请求过多',network:'连接失败',upstream:'服务异常',format:'响应不完整',input:'输入有误',clarify:'题意待核对'}

export const checksHTML=`<details class="checks">
  <summary>在线服务检查</summary>
  <p>只发送内置测试题 4x + 7 = 39 和一句讲稿，不发送当前题目。读图、解题和合成语音可能产生费用。</p>
  <div id="checkRows" aria-live="polite">`+Object.entries(names).map(([key,label])=>
    '<div id="probe-'+key+'"><strong>'+label+'</strong><span>待检查</span><button class="light" type="button" data-probe="'+key+'">检查</button></div>').join('')+
  `</div><div class="actions"><button class="white" type="button" id="checkAll">运行四项检查</button></div>
  <p>通过仅表示本次请求成功。请对照答案 x = 8 并试听，授课前仍需核对。</p>
</details>`

export function checkResult(key,data){
  if(key==='check')return ['ok',data.flash?'已列出 Flash':'列表未见 Flash']
  if(key==='read'){
    const text=data.text.replace(/[\s$]/g,'')
    return [!data.uncertain&&/^(?:解方程[:：]?)?4x\+7=39[。.]?$/.test(text)?'ok':'review','识别为 '+data.text.slice(0,60)+(data.uncertain?'（需核对）':'')]
  }
  if(key==='solve'){
    const last=data.steps.at(-1)
    const result=(last.formula||last.body).slice(0,90)
    const matches=data.steps.some(s=>/(?:^|[^a-zA-Z0-9])x=8(?![\d./+\-])/.test((s.formula+' '+s.body).replace(/\s/g,'')))
    return [matches?'ok':'review',data.steps.length+' 步 · '+(matches?'含 x = 8':'请核对末步：'+result)]
  }
}

// A fresh image, drawn locally; never copy the page's upload canvas.
function picture(){
  const sheet=document.createElement('canvas')
  sheet.width=640;sheet.height=160
  const pen=sheet.getContext('2d')
  pen.fillStyle='white';pen.fillRect(0,0,640,160)
  pen.fillStyle='black';pen.font='54px sans-serif'
  pen.fillText('解方程  '+probe,42,99)
  return sheet.toDataURL('image/png')
}

export function bindChecks({dialog,api,setEngine,health}){
  const field=id=>dialog.querySelector('#'+id)
  const controls=dialog.querySelectorAll('[data-probe], #checkAll, #selVoice, [data-do=verify], [data-do=forget], #secret')
  let run,url
  function release(){
    const player=field('probeAudio')
    if(player){player.pause();player.remove()}
    if(url)URL.revokeObjectURL(url)
    url=null
  }
  function show(key,state,label){
    const row=field('probe-'+key)
    row.dataset.state=state
    row.querySelector('span').textContent=label
    row.querySelector('button').textContent=state?'重试':'检查'
  }
  function reset(){
    release()
    for(const key of Object.keys(names))show(key,'','待检查')
  }
  async function probeOne(key,signal){
    show(key,'busy','正在检查…')
    const start=performance.now()
    const stage='初中'
    try{
      if(key==='voice')release()
      const body=key==='check'?{}:key==='read'?{stage,image:picture()}:
        key==='solve'?{stage,text:'解方程 '+probe}:{text:sample,voice:field('selVoice').value}
      const data=await api(key,body,signal)
      signal.throwIfAborted()
      let status
      if(key==='voice'){
        const seconds=await duration(data)
        signal.throwIfAborted()
        const player=document.createElement('audio')
        player.controls=true;player.id='probeAudio';player.setAttribute('aria-label','试听合成结果')
        player.src=url=URL.createObjectURL(data)
        field('probe-voice').append(player)
        status=['ok','音频 '+seconds.toFixed(1)+' 秒 · 请试听']
      }else{
        if(key==='check'){setEngine(data.health);field('keyInfo').textContent='密钥验证通过。各项服务请分别检查。'}
        status=checkResult(key,data)
      }
      const [state,label]=status
      show(key,state,(state==='ok'?'通过':'待核对')+' · '+label+' · '+((performance.now()-start)/1000).toFixed(1)+' s')
    }catch(e){
      signal.throwIfAborted()
      show(key,'failed',(reasons[e.code]||'未通过')+' · '+e.message)
      return key==='check'||e.code==='auth'||e.code==='missing'
    }
  }
  async function launch(list){
    if(run){run.abort();return}
    if(field('secret').value.trim()){
      dialog.querySelector('.error').textContent='请先验证并保存新密钥，或清空输入框后检查现有密钥。'
      return
    }
    dialog.querySelector('.error').textContent=''
    const btn=field('checkAll')
    if(list.length>1)reset()
    if(health()==='empty'){
      for(const key of list)show(key,'failed','未配置 · 请先验证并保存密钥')
      return
    }
    run=new AbortController()
    const {signal}=run
    for(const c of controls)c.disabled=c!==btn
    btn.textContent='停止检查'
    let blocked=false
    try{
      for(const key of list){
        if(blocked)show(key,'','已跳过 · 请先通过密钥验证')
        else blocked=await probeOne(key,signal)
        signal.throwIfAborted()
      }
    }catch{
      if(btn.isConnected)for(const key of list)if(field('probe-'+key)?.dataset.state==='busy')show(key,'','已停止')
    }finally{
      run=null
      for(const c of controls)c.disabled=false
      btn.textContent='运行四项检查'
    }
  }
  field('checkAll').onclick=()=>launch(Object.keys(names))
  for(const btn of dialog.querySelectorAll('[data-probe]'))btn.onclick=()=>launch([btn.dataset.probe])
  field('selVoice').onchange=()=>{release();show('voice','','待检查')}
  return {reset,dispose(){run?.abort();release()}}
}

export async function duration(blob){
  try{
    const ctx=new OfflineAudioContext(1,1,24000)
    const decoded=await ctx.decodeAudioData(await blob.arrayBuffer())
    if(decoded.duration>0)return decoded.duration
  }catch{ /* Not a playable recording. */ }
  throw Object.assign(Error('无法解码这段音频，请重新合成。'),{code:'format'})
}
