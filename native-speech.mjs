import {tmpdir} from 'node:os'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {ServiceError,validWave} from './api.mjs'

const run=promisify(execFile)
export const nativeVoice=({darwin:'mac-tingting-190',win32:'windows-zh-CN'})[process.platform] || ''

async function say(words,signal){
  const temp=await mkdtemp(join(tmpdir(),'math-voice-'))
  try{
    const clip=join(temp,'step.wav')
    await run('/usr/bin/say',['-v','Tingting','-r','190','-o',clip,'--file-format=WAVE','--data-format=LEI16@22050','--',words],{timeout:25000,signal})
    return await readFile(clip)
  }finally{await rm(temp,{force:true,recursive:true})}
}

// Only a constant command is executed. The teacher's text is plain UTF-8 on
// stdin, never PowerShell source, command-line arguments or SSML.
const windowsSpeech=String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Speech
$s=New-Object System.Speech.Synthesis.SpeechSynthesizer
$audio=New-Object System.IO.MemoryStream
try {
  $voice=$s.GetInstalledVoices() | Where-Object { $_.Enabled -and $_.VoiceInfo.Culture.Name -eq 'zh-CN' } | Select-Object -First 1
  if (!$voice) { exit 2 }
  $s.SelectVoice($voice.VoiceInfo.Name)
  $s.SetOutputToWaveStream($audio)
  $reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.Encoding]::UTF8)
  $s.Speak($reader.ReadToEnd())
  $s.SetOutputToNull()
  $audio.WriteTo([Console]::OpenStandardOutput())
} finally { $s.Dispose(); $audio.Dispose() }`

async function windows(words,signal){
  const task=run('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',windowsSpeech],
    {encoding:'buffer',windowsHide:true,timeout:25000,maxBuffer:64*1024*1024,signal})
  task.child.stdin.on('error',()=>{})
  task.child.stdin.end(words,'utf8')
  return (await task).stdout
}

export async function nativeSpeech(raw,signal){
  if(!nativeVoice||typeof raw!=='string'||!raw.trim()||raw.length>5000)throw Error('请检查本机讲稿。')
  try{
    signal?.throwIfAborted()
    const data=await (process.platform==='darwin'?say:windows)(raw.replaceAll('\x00',''),signal)
    if(!validWave(data))throw Error()
    return data
  }catch{
    signal?.throwIfAborted()
    throw new ServiceError('native','本机合成未完成，请检查系统普通话语音包或使用浏览器朗读。',503)
  }
}
