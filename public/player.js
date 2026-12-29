// sources(item, signal, preparing) yields pausable clips. A clip resolves play()
// on end, not on start. The AbortSignal belongs to ONE attempt at ONE sentence.
export function createPlayer({sources,onState,onStart=()=>{}}){
  let queue=[],index=0,task=null,state='idle',source='',message=''
  function emit(next){
    state=next
    onState({state,source,message,item:queue[index],hasNext:index+1<queue.length})
  }
  function invalidate(){
    const old=task
    task=null
    old?.controller.abort()
    old?.unblock?.()
  }
  function stop(){
    invalidate()
    queue=[];index=0;source='';message=''
    emit('idle')
  }
  function advance(){
    if(index+1===queue.length){invalidate();emit('ended')}
    else{index++;begin()}
  }
  async function begin(){
    invalidate()
    const item=queue[index]
    if(!item)return stop()
    const job=task={controller:new AbortController(),paused:false,clip:null,started:false}
    const {signal}=job.controller
    const preparing=label=>{
      if(job!==task)return
      source=label
      if(!job.paused)emit('preparing')
    }
    const wait=()=>new Promise(resolve=>{job.unblock=resolve})
    message='';preparing('')
    try{
      if(item.needsReview)throw Error('请在「语音备课」中确认第 '+(item.step+1)+' 步讲稿。')
      if(item.warning)throw Error('第 '+(item.step+1)+' 步：'+item.warning)
      let failure
      for await(const clip of sources(item,signal,preparing)){
        if(job!==task)return
        if(job.paused)await wait()
        if(job!==task)return
        job.clip=clip
        source=clip.label
        try{
          job.start=()=>{
            if(job!==task||job.clip!==clip||job.started)return
            if(job.paused){job.pendingStart=true;return}
            job.started=true
            job.pendingStart=false
            onStart(item)
            emit('playing')
          }
          await clip.play(signal,job.start)
        }catch(e){
          if(job!==task)return
          // Do not repeat a half-played sentence in a different voice.
          if(job.started)throw e
          job.clip=null
          job.pendingStart=false
          failure=e
          continue
        }
        if(job!==task)return
        job.clip=null
        if(job.paused)await wait()
        if(job!==task)return
        if(item.waitForTeacher)emit('waiting')
        else advance()
        return
      }
      throw failure||Error('未找到可播放的中文语音。')
    }catch(e){
      if(job!==task)return
      invalidate()
      message=e.message||'语音播放失败，请重试。'
      emit('failed')
    }
  }
  return {
    get state(){return state},
    start(items){queue=items;index=0;begin()},
    stop,
    // Keep a bookmark, never a live clip/request. Returning to the original
    // question must not make a sound until the teacher explicitly continues.
    park(){
      const items=queue,position=index,previous=state
      stop()
      if(!['waiting','playing','paused','preparing'].includes(previous))return null
      return ()=>{
        stop()
        queue=items;index=position
        emit(previous==='waiting'?'waiting':'paused')
      }
    },
    pause(){
      if(!task||!['playing','preparing'].includes(state))return
      task.paused=true
      task.clip?.pause()
      emit('paused')
    },
    resume(){
      if(state==='waiting')return advance()
      if(state!=='paused')return
      if(!task)return begin()
      task.paused=false
      emit(task.started?'playing':'preparing')
      task.clip?.resume()
      if(task.pendingStart)task.start()
      task.unblock?.()
      task.unblock=null
    },
    replay(){if(queue[index])begin()}
  }
}
