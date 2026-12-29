import {pronounce,checkSpoken} from './reading.js'

const cues={
  cube:['show_perpendicular','show_projection','show_angle'],
  function:['show_coefficient','show_curve'],
  fraction:['show_wholes','show_parts']
}

export function splitSpeech(speech,previous=[]){
  // Preserve overrides on untouched sentences, including when the teacher
  // inserts a sentence. Each old occurrence can be matched at most once.
  const pool=previous.slice()
  return (speech.match(/[^。！？!?\n]+[。！？!?]*/g)||[]).map(s=>s.trim()).filter(Boolean).map(text=>{
    const index=pool.findIndex(item=>item.text===text)
    return index<0?{text,waitForTeacher:/[?？]$/.test(text)}:{...pool.splice(index,1)[0]}
  })
}

export function prepareSteps(lesson,source){
  if(source==='saved')return
  for(const step of lesson.steps){
    if(!step.segments?.length)step.segments=splitSpeech(step.speech)
    if(source==='online')step.needsReview=true
  }
}

export function segmentsFor(step){
  // The original database contains one speech string and no timeline.
  return step.segments?.length?step.segments:[{text:step.speech,waitForTeacher:false}]
}

export function readingFor(segment){
  if(typeof segment.spoken==='string')return {text:segment.spoken,warning:checkSpoken(segment.spoken)}
  return pronounce(segment.text)
}

export function plan(lesson,start=0,mode='step'){
  const queue=[]
  const last=mode==='continuous'?lesson.steps.length:start+1
  for(let i=start;i<last;i++){
    const step=lesson.steps[i]
    const segments=mode==='hint'?[{text:step.hint}]:segmentsFor(step)
    const allowed=cues[lesson.visual.demo||lesson.visual.type]||[]
    // Timed demonstrations have their own reveal points. For a teacher's
    // plain question/answer script, keep the board covered through the question.
    const lastQuestion=segments.some(s=>allowed.includes(s.onStart))?-1:segments.findLastIndex(s=>s.waitForTeacher===true)
    segments.forEach((segment,n)=>{
      const {text,warning}=readingFor(segment)
      const cue=segment.onStart
      queue.push({step:i,at:n,total:segments.length,text,
        warning:mode==='hint'&&!step.hint?'本步没有提问，请先在「修改」中补充。':warning,
        needsReview:!!step.needsReview,waitForTeacher:segment.waitForTeacher===true,
        cue:allowed.includes(cue)?cue:'',hint:mode==='hint',holdBoard:n<=lastQuestion,
        revealBoard:lastQuestion>=0&&n===lastQuestion+1})
    })
  }
  return queue
}
