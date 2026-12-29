import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {join,extname} from 'node:path';
import {readFile,writeFile,mkdir,rename,rm,stat} from 'node:fs/promises';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {handleApi,verify,ServiceError} from './api.mjs';
import {nativeVoice,nativeSpeech} from './native-speech.mjs';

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
function openPage(){
  if(!process.argv.includes('--open'))return;
  const program=apple?'/usr/bin/open':process.platform==='win32'?'explorer.exe':'';
  if(program)spawn(program,[origin],{windowsHide:true}).on('error',()=>console.log('请在浏览器访问 '+origin));
}
const server=createServer(async(req,res)=>{
  const path=req.url.split('?')[0];
  res.setHeader('Cache-Control',path.startsWith('/lib/')?'private,max-age=86400':'no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; font-src 'self'; media-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
  if(req.headers.host!==host||req.headers.origin&&req.headers.origin!==origin)return send(res,{},403);
  if(req.method==='GET'){
    if(path==='/api/status')return send(res,{health,apple,nativeVoice,app:'math-lecture'});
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
  const activeKey=token;
  const request=new AbortController();
  res.once('close',()=>{if(!res.writableEnded)request.abort()});
  const {signal}=request;
  try{
    if(path==='/api/key'){
      const incoming=data.clear?'':String(data.key||'').trim();
      if(!data.clear)await verify(incoming,signal);
      await saveKey(incoming);return send(res,{health});
    }
    if(path==='/api/check'){
      const {flash}=await verify(activeKey,signal);
      if(activeKey===token)health='ready';
      return send(res,{health,flash});
    }
    if(path==='/api/native-speech')return send(res,await nativeSpeech(data.text,signal),200,'audio/wav');
    if(path==='/api/local-read')return send(res,await localRead(data.image));
    if(!['/api/read','/api/solve','/api/voice'].includes(path))return send(res,{},404);
    if(!token||health==='invalid')throw new ServiceError(token?'auth':'missing','请在设置中验证 DeepSeek 密钥，或使用本机试讲。',401);
    const reply=await handleApi(path,data,activeKey,signal);
    if(activeKey===token)health='ready';
    return send(res,reply.data,reply.status,reply.type);
  }catch(err){
    if(signal.aborted)return;
    const typed=err instanceof ServiceError;
    if(typed&&err.code==='auth'&&path!=='/api/key'&&activeKey===token)health='invalid';
    const safe=(typed||/^(?:请|题图|无法|本机|没能|服务|内容|题干)/.test(err.message))&&
      ![activeKey,token].some(key=>key&&err.message.includes(key));
    return send(res,{error:safe?err.message.slice(0,360):'本次处理失败，请检查题目或重试。',code:typed?err.code:'input',health},typed?err.status:422);
  }
});
server.on('error',async err=>{
  if(err.code==='EADDRINUSE'){
    try{const other=await fetch(origin+'/api/status',{redirect:'error',signal:AbortSignal.timeout(1500)});if((await other.json()).app==='math-lecture'){openPage();console.log('工作台已在运行。');return}}catch{}
  }
  console.error('本机端口不可用，可改用 MATH_PORT=43822 重新启动。');process.exitCode=1
});
server.listen(port,'127.0.0.1',()=>{
  console.log('数境数学工作台  '+origin+'  ·  关闭此窗口或按 Control+C 停止服务');
  openPage();
});
