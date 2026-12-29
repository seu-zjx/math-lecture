import {tmpdir} from 'node:os';
import {mkdtemp} from 'node:fs/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {join,extname} from 'node:path';
import {readFile,writeFile,mkdir,rename,rm,stat} from 'node:fs/promises';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {handleApi} from './api.mjs';

const root=fileURLToPath(new URL('./',import.meta.url));
const dir=join(root,'.local'), keyFile=join(dir,'deepseek');
await mkdir(dir,{recursive:true,mode:0o700});
async function readToken(){
  try{return (await readFile(keyFile,'utf8')).trim()}catch{return ''}
}
let token=process.env.DEEPSEEK_API_KEY?.trim()||await readToken();
let health=token?'unverified':'empty';
const port=Number(process.env.MATH_PORT||43821);
const host='127.0.0.1:'+port;
const origin='http://'+host;
const mime={'.html':'text/html;charset=utf-8','.css':'text/css;charset=utf-8','.js':'text/javascript;charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain;charset=utf-8'};
const send=(res,data,status=200,type='application/json')=>{
  if(res.destroyed)return;
  res.writeHead(status,{'Content-Type':type});
  res.end(Buffer.isBuffer(data)?data:JSON.stringify(data));
};
async function verify(key){
  if(!key||!/^[!-~]{8,256}$/.test(key))throw Error('请填写完整的 DeepSeek API Key。');
  let result;
  try{result=await fetch('https://api.deepseek.com/models',{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(13000)})}
  catch{throw Error('暂时无法连接 DeepSeek。请检查网络，或使用本地试讲。')}
  await result.body?.cancel().catch(()=>{});
  if(result.status===401)throw Error('DeepSeek 身份验证失败，请核对官方 API Key。');
  if(!result.ok)throw Error('DeepSeek 验证未完成（'+result.status+'），请稍后重试。');
}
async function saveKey(key){
  const tmp=keyFile+'.'+crypto.randomUUID();
  try{
    if(!key)await rm(keyFile,{force:true});
    else{await writeFile(tmp,key,{mode:0o600,flag:'wx'});await rename(tmp,keyFile)}
    token=key;health=key?'ready':'empty';
  }finally{await rm(tmp,{force:true})}
}
let ocrJob;
const run=promisify(execFile);
const apple=process.platform==='darwin';
const binary=join(dir,'read-math');
async function localRead(image){
  if(!apple||!/^data:image\/(png|jpeg);base64,/.test(image))throw Error('本地图片识别需要 Mac 系统和清晰的 JPG 或 PNG。请手动输入题干。');
  if(!ocrJob)ocrJob=(async()=>{
    const source=join(root,'local-ocr.swift');
    if(!(await stat(binary).catch(()=>null))||(await stat(source)).mtimeMs>(await stat(binary)).mtimeMs)
      await run('/usr/bin/swiftc',[source,'-module-cache-path',join(dir,'swift-cache'),'-o',binary],{timeout:90000})
  })().catch(()=>{ocrJob=null;throw Error('本机暂时无法编译识图工具，请对照原图输入题干。')});
  await ocrJob;
  const body=Buffer.from(image.split(',')[1],'base64');
  return await new Promise((resolve,reject)=>{
    const child=execFile(binary,[],{timeout:30000,maxBuffer:90000},(err,t)=>{
      if(err||!t.trim())return reject(Error('没能识别这张题图。你可以保留图片，手动填写题目。'))
      resolve({text:t.trim().slice(0,9900),uncertain:'本机识别，请核对负号、幂次、分数和图中点名，补齐图片中的条件。',local:true});
    });
    child.stdin.on('error',()=>{});child.stdin.end(body);
  })
}
// Generate one classroom step using the Mac system voice, then discard the file.
let reading=false;
async function nativeSpeech(raw){
  if(!apple||typeof raw!=='string'||!raw.trim()||raw.length>5000)throw Error('请检查本机讲稿。');
  if(reading)throw Error('语音正在准备中。');
  reading=true;
  let temp;
  try{
    temp=await mkdtemp(join(tmpdir(),'math-voice-'));
    const clip=join(temp,'step.wav');
    const words=raw.replaceAll('\x00','');
    await run('/usr/bin/say',['-v','Tingting','-r','190','-o',clip,'--file-format=WAVE','--data-format=LEI16@22050','--',words],{timeout:25000});
    const wav=await readFile(clip);
    if(wav.length<46||wav.toString('ascii',0,4)!=='RIFF')throw Error();
    return wav;
  }catch{throw Error('系统合成未完成，请使用浏览器朗读。')}
  finally{reading=false;if(temp)await rm(temp,{force:true,recursive:true})}
}
const server=createServer(async(req,res)=>{
  const path=req.url.split('?')[0];
  res.setHeader('Cache-Control',path.startsWith('/lib/')?'private,max-age=86400':'no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; media-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
  if(req.headers.host!==host||req.headers.origin&&req.headers.origin!==origin)return send(res,{},403);
  if(req.method==='GET'){
    if(path==='/api/status')return send(res,{health,apple,app:'math-lecture'});
    const src=path==='/'?'/index.html':path;
    if(!/^\/(?:lib\/(?:fonts\/)?)?[A-Za-z0-9_-]+(?:\.min)?\.(?:html|css|js|woff2|svg|txt)$/.test(src))return send(res,{},404);
    try{return send(res,await readFile(join(root,'public',src)),200,mime[extname(src)])}catch{return send(res,{},404)}
  }
  if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json'||req.headers['x-math-class']!=='teacher')return send(res,{},403);
  let data;
  try{
    const chunks=[];let size=0;
    for await(const chunk of req){size+=chunk.length;if(size>13*1024*1024)return send(res,{error:'图片太大，请截取一道题。'},413);chunks.push(chunk)}
    data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(!data||typeof data!=='object')throw Error()
  }catch{return send(res,{error:'请重新提交题目。'},400)}
  try{
    if(path==='/api/key'){
      const incoming=data.clear?'':String(data.key||'').trim();
      if(!data.clear)await verify(incoming);
      await saveKey(incoming);return send(res,{health});
    }
    if(path==='/api/check'){
      try{await verify(token);health='ready'}catch(e){if(e.message.includes('身份验证失败'))health='invalid';throw e}
      return send(res,{health});
    }
    if(path==='/api/native-speech')return send(res,await nativeSpeech(data.text),200,'audio/wav');
    if(path==='/api/local-read')return send(res,await localRead(data.image));
    if(!['/api/read','/api/solve','/api/voice'].includes(path))return send(res,{},404);
    if(!token||health==='invalid')throw Error('请在设置中验证 DeepSeek 密钥，或使用本机试讲。');
    const activeKey=token;
    const reply=await handleApi(path,data,activeKey);
    if(activeKey===token)health='ready';
    return send(res,reply.data,reply.status,reply.type);
  }catch(err){
    const invalid=err.message.includes('身份验证失败');
    if(invalid&&path!=='/api/key')health='invalid';
    const safe=/^(?:DeepSeek|请|没有|题图|这段|讲解|语音|无法|解题|本机|识别|没能|未读|返回|服务|当前|不能|操作|账户|请求|内容|上传|格式|不是|这张|这道|题干|图中|不支持|输入|请选择)/.test(err.message)&&!err.message.includes(token||'__MATH__');
    return send(res,{error:safe?err.message.slice(0,360):'本次处理失败，请检查题目或重试。',health},invalid?401:422);
  }
});
server.on('error',async err=>{
  if(err.code==='EADDRINUSE'){
    try{const other=await fetch(origin+'/api/status',{redirect:'error',signal:AbortSignal.timeout(1500)});if((await other.json()).app==='math-lecture'){if(process.argv.includes('--open'))spawn('/usr/bin/open',[origin]);console.log('工作台已在运行。');return}}catch{}
  }
  console.error('本机端口不可用，可改用 MATH_PORT=43822 重新启动。');process.exitCode=1
});
server.listen(port,'127.0.0.1',()=>{
  console.log('数境数学工作台  '+origin+'  ·  关闭此窗口或按 Control+C 停止服务');
  if(process.argv.includes('--open')&&apple)spawn('/usr/bin/open',[origin]);
});
