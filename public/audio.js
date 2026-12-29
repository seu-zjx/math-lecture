import {clipKey,providers,readClip} from './recordings.js'

export async function duration(blob){
  try{
    const ctx=new OfflineAudioContext(1,1,24000)
    const decoded=await ctx.decodeAudioData(await blob.arrayBuffer())
    for(let i=0;i<decoded.numberOfChannels;i++){
      if(decoded.getChannelData(i).some(value=>Math.abs(value)>0.0001))return decoded.duration
    }
  }catch{ /* Not a playable recording. */ }
  throw Object.assign(Error('这段音频无声或无法解码，请重新合成。'),{code:'format'})
}

function wavClip(blob,rate,label){
  let audio,resume,paused=false
  return {
    label,
    pause(){paused=true;audio.pause()},
    resume(){paused=false;resume()},
    play(signal,started){
      return new Promise((resolve,reject)=>{
        const url=URL.createObjectURL(blob)
        audio=new Audio(url)
        audio.playbackRate=rate
        let done=false
        const abort=()=>finish(signal.reason)
        function finish(error){
          if(done)return
          done=true
          signal.removeEventListener('abort',abort)
          audio.onended=audio.onerror=audio.onplaying=null
          audio.pause()
          URL.revokeObjectURL(url)
          if(error)reject(error);else resolve()
        }
        signal.addEventListener('abort',abort,{once:true})
        audio.onended=()=>finish()
        audio.onerror=()=>finish(Error('音频播放失败，请重新合成。'))
        audio.onplaying=started
        let attempt=0
        resume=()=>{
          const id=++attempt
          audio.play().catch(e=>{
            if(id===attempt&&!(paused&&e.name==='AbortError'))finish(Error('音频未能播放，请点击重听。'))
          })
        }
        resume()
      })
    }
  }
}

function deviceClip(rate,text){
  const synth=window.speechSynthesis
  return {
    label:'浏览器 · 本机中文',
    pause:()=>synth.pause(),
    resume:()=>synth.resume(),
    play(signal,started){
      const voices=synth?.getVoices().filter(v=>v.localService&&/^zh[-_](CN|Hans)/i.test(v.lang))
      if(!voices?.length)throw Error('找不到本机普通话语音。请检查中文语音包或改用教师讲解。')
      return new Promise((resolve,reject)=>{
        const utterance=new SpeechSynthesisUtterance(text)
        utterance.voice=voices[0];utterance.lang='zh-CN';utterance.rate=rate
        const abort=()=>finish(signal.reason)
        const failed=()=>finish(Error('浏览器朗读失败，请检查本机中文语音。'))
        const timer=setTimeout(failed,5000)
        function finish(error){
          clearTimeout(timer)
          signal.removeEventListener('abort',abort)
          utterance.onend=utterance.onerror=utterance.onstart=null
          if(error){synth.cancel();reject(error)}else resolve()
        }
        signal.addEventListener('abort',abort,{once:true})
        utterance.onstart=()=>{clearTimeout(timer);started()}
        utterance.onend=()=>finish()
        utterance.onerror=failed
        if(synth.paused)synth.resume()
        try{synth.speak(utterance)}catch{failed()}
      })
    }
  }
}

export function createAudio({api,settings,notify}){
  // Some browsers populate local voices asynchronously on the first query.
  globalThis.speechSynthesis?.getVoices()
  const memory=new Map()
  const limit=32*1024*1024
  let retryAfter=0,bytes=0
  async function synthesize(provider,text,signal){
    signal.throwIfAborted()
    const key=clipKey(provider,text)
    if(memory.has(key))return memory.get(key)
    const blob=await api(provider.api,{text,voice:provider.voice},signal)
    signal.throwIfAborted()
    await duration(blob)
    signal.throwIfAborted()
    if(blob.size<=limit&&!memory.has(key)){
      while(memory.size>=24||bytes+blob.size>limit){
        const oldest=memory.keys().next().value
        bytes-=memory.get(oldest).size;memory.delete(oldest)
      }
      memory.set(key,blob);bytes+=blob.size
    }
    return blob
  }
  async function* sources({text,allowCloud=true},signal,preparing){
    const prefs=settings(),choices=providers(prefs)
    const {lessonId,rate}=prefs
    // A saved or already played clip always wins over a new network call.
    for(const provider of choices){
      const key=clipKey(provider,text)
      const stored=await readClip(lessonId,key).catch(()=>null)
      signal.throwIfAborted()
      const blob=stored||memory.get(key)
      if(blob)yield wavClip(blob,rate,(stored?'离线 · ':'缓存 · ')+provider.label.replace(/^在线 · /,''))
      signal.throwIfAborted()
    }
    for(const provider of choices){
      const cloud=provider.api==='voice'
      if(!provider.available||cloud&&(!allowCloud||Date.now()<retryAfter))continue
      const key=clipKey(provider,text)
      if(memory.has(key))continue
      preparing(provider.label)
      const bound=cloud?AbortSignal.any([signal,AbortSignal.timeout(5500)]):signal
      let blob
      try{blob=await synthesize(provider,text,bound)}catch(e){
        signal.throwIfAborted()
        if(cloud){
          retryAfter=Date.now()+30000
          notify((bound.aborted?'在线语音超时。':e.message)+' 改用本机朗读。')
        }
        continue
      }
      signal.throwIfAborted()
      yield wavClip(blob,rate,provider.label)
      signal.throwIfAborted()
    }
    yield deviceClip(rate,text)
  }
  return {sources,synthesize,clear(){memory.clear();retryAfter=0;bytes=0}}
}
