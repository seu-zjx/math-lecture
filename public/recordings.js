import {readingVersion} from './reading.js'

// Separate from math-teacher-v1: the handoff version can still open lessons.
// One clip may serve several identical sentences in the same lesson.
async function access(write,action){
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('math-lecture-audio',1)
    req.onupgradeneeded=()=>{
      const store=req.result.createObjectStore('clips',{keyPath:['lessonId','key']})
      store.createIndex('lesson','lessonId')
    }
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(Error('无法打开离线语音，请检查浏览器存储权限。'))
  })
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('clips',write?'readwrite':'readonly')
      const request=action(tx.objectStore('clips'))
      tx.oncomplete=()=>resolve(request?.result)
      tx.onabort=()=>reject(Error('语音未保存，请检查浏览器可用空间。'))
    })
  }finally{db.close()}
}

export function providers({useCloud,voice,health,nativeVoice}){
  const choices=[]
  if(useCloud)choices.push({api:'voice',model:'deepseek/v1/tools/tts',voice,
    label:voice==='tide'?'在线 · 暗潮':'在线 · 海星',available:health==='ready'})
  if(nativeVoice)choices.push({api:'native-speech',model:'system',voice:nativeVoice,
    label:'系统中文',available:true})
  return choices
}
export function clipKey(provider,text){
  // Speed is a playback setting, not a synthesis parameter.
  return JSON.stringify([readingVersion,provider.model,provider.voice,'wav',text])
}
export async function catalog(lessonId){
  if(!lessonId)return new Map()
  const rows=await access(false,store=>store.index('lesson').getAll(lessonId))
  return new Map(rows.map(r=>[r.key,r.blob.size]))
}
export async function readClip(lessonId,key){
  if(!lessonId)return
  const row=await access(false,store=>store.get([lessonId,key]))
  return row?.blob
}
export function storeClip(lessonId,key,blob){
  return access(true,store=>store.put({lessonId,key,blob}))
}
export async function pruneClips(lessonId,keepText){
  if(!lessonId)return
  await access(true,store=>{
    const req=store.index('lesson').openKeyCursor(lessonId)
    req.onsuccess=()=>{
      const cursor=req.result
      if(!cursor)return
      const key=cursor.primaryKey
      let keep=false
      if(keepText){
        try{
          const [version,,,,text]=JSON.parse(key[1])
          keep=version===readingVersion&&keepText.has(text)
        }catch{ /* Discard an obsolete key. */ }
      }
      if(!keep)store.delete(key)
      cursor.continue()
    }
  })
}

export function inventory(queue,choices,files){
  const target=choices.find(p=>p.available)
  const jobs=new Map()
  let ready=0,review=0
  for(const item of queue){
    if(item.warning||item.needsReview){review++;continue}
    if(choices.some(p=>files.has(clipKey(p,item.text))))ready++
    if(!target)continue
    const key=clipKey(target,item.text)
    if(!files.has(key)&&!jobs.has(key))jobs.set(key,item)
  }
  const bytes=[...files.values()].reduce((n,size)=>n+size,0)
  const chars=[...jobs.values()].reduce((n,item)=>n+[...item.text].length,0)
  return {target,ready,review,total:queue.length,jobs,bytes,chars}
}
