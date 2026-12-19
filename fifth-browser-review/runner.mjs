import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {request as https} from 'node:https';
import {readFile,realpath,lstat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import {verifyCase} from './witness.mjs';
import {verifyFlags,verifyKernel} from './runner-preflight.mjs';

const ownOrigin='http://127.0.0.1:3000';
const backendName='qualification.example.test';
const maxBytes=32*1024*1024;
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript',
 '.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.json':'application/json',
 '.woff2':'font/woff2','.wasm':'application/wasm','.bin':'application/octet-stream'};
let stage='INPUT';
async function main(){
 assert.equal(process.version,'v22.23.1');
 assert(process.getuid()>0);
 assert.match(await readFile('/proc/self/status','utf8'),/^NoNewPrivs:\s+1$/m);
 const [inputPath,distPath,certificate,portValue]=process.argv.slice(2);
 const port=Number(portValue);
 assert(Number.isInteger(port)&&port>1023&&port<65536);
 const ca=await readFile(certificate);
 const roster=JSON.parse(await readFile(inputPath));
 assert.deepEqual(roster.map(row=>row.width),[320,390,430]);
 assert.equal(new Set(roster.map(row=>row.owner)).size,3);
 for(const row of roster)assert.match(row.credentials.email,/^closet-[a-f0-9]{24}@example\.test$/);
 const root=await realpath(distPath);
 const auth=await readFile(resolve(root,'auth.js'),'utf8');
 const backup=await readFile(resolve(root,'cloud-backup.js'),'utf8');
 const {origin:appCloud}=new URL(auth.match(/const URL='(https:\/\/[a-z0-9]+\.supabase\.co)'/)[1]);
 const publicKey=auth.match(/const KEY='(sb_publishable_[A-Za-z0-9_-]+)'/)[1];
 assert(backup.includes("BASE='"+appCloud+"'")&&backup.includes("KEY='"+publicKey+"'"));
 const code=await readFile(resolve(root,'app.js'),'utf8');
 assert.match(code.split('\n')[2600],/^\s*await mission3ReloadOwnerCloudView\(importLease,\{queueUnreviewed:false\}\);$/);

 const site=createServer(async(req,res)=>{
  try{
   if(req.method!=='GET'||req.headers.host!=='127.0.0.1:3000'||!req.url.startsWith('/'))throw Error();
   const url=new URL(req.url,ownOrigin);
   if(url.origin!==ownOrigin)throw Error();
   const path=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
   const file=resolve(root,'.'+path);
   if(!file.startsWith(root+sep)||await realpath(file)!==file||!(await lstat(file)).isFile())throw Error();
   const body=await readFile(file);
   res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Content-Length':body.length,'Cache-Control':'no-store'});
   res.end(body);
  }catch{res.writeHead(404).end();}
 });
 await new Promise((done,fail)=>site.once('error',fail).listen(3000,'127.0.0.1',done));
 let browser;
 const evidence=[];
 try{
  stage='BROWSER_START';
  browser=await chromium.launch({headless:true,chromiumSandbox:true,args:[
   '--disable-background-networking','--proxy-server=http://127.0.0.1:9',
   '--proxy-bypass-list=127.0.0.1;localhost','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
  assert.equal(browser.version(),'141.0.7390.37');
  const cdp=await browser.newBrowserCDPSession();
  verifyFlags((await cdp.send('Browser.getBrowserCommandLine')).arguments);
  const assertActualRenderer=async()=>{
   const {processInfo}=await cdp.send('SystemInfo.getProcessInfo');
   const parent=processInfo.filter(x=>x.type==='browser');
   const renderers=processInfo.filter(x=>x.type==='renderer');
   assert.equal(parent.length,1);assert(renderers.length>0&&renderers.length<=20);
   const status=x=>{assert(Number.isSafeInteger(x.id)&&x.id>=2);return readFile('/proc/'+x.id+'/status','utf8');};
   verifyKernel(await status(parent[0]),await Promise.all(renderers.map(status)));
  };

  for(const {width,owner,credentials} of roster){
   stage='CHROMIUM_'+width;
   const context=await browser.newContext({viewport:{width,height:920},isMobile:true,hasTouch:true,
     serviceWorkers:'block',acceptDownloads:false,ignoreHTTPSErrors:false});
   let login=0,refresh=0,failedRoutes=0,backendError=0;
   const transfer=(path,method,headers,payload)=>new Promise((resolveResponse,reject)=>{
    const r=https({host:'127.0.0.1',port,servername:backendName,ca,rejectUnauthorized:true,
      method,path,headers:{Host:backendName,Origin:ownOrigin,Connection:'close',...headers},timeout:9000,agent:false},res=>{
      if(res.headers.location||(res.statusCode>=300&&res.statusCode<400)){res.destroy();reject(Error('redirect refused'));return;}
      let size=0;const pieces=[];
      res.on('data',b=>{size+=b.length;if(size>maxBytes){r.destroy(Error('transport cap'));return;}pieces.push(b);});
      res.on('error',reject);
      res.on('end',()=>resolveResponse({status:res.statusCode,body:Buffer.concat(pieces),headers:res.headers}));
    });
    r.on('timeout',()=>r.destroy(Error('transport timeout')));
    r.on('error',reject);
    r.end(payload??undefined);
   });
   try{
    await context.routeWebSocket('**/*',w=>w.close());
    await context.route('**/*',async route=>{
     const req=route.request(),url=new URL(req.url());
     if(url.origin===ownOrigin||['data:','blob:'].includes(url.protocol))return route.continue();
     if(url.origin!==appCloud)return route.abort();
     try{
      assert(!url.username&&!url.password&&!url.hash);
      const h=await req.allHeaders(),method=req.method();
      assert(['GET','POST','OPTIONS'].includes(method));
      const payload=req.postDataBuffer(),headers={};
      if(method==='OPTIONS'){
       assert.equal(h.origin,ownOrigin);
       for(const key of ['access-control-request-method','access-control-request-headers'])if(h[key])headers[key]=h[key];
      } else {
       assert.equal(h.apikey,publicKey);
       headers.apikey='closet-qualification-client';
       for(const key of ['authorization','content-type'])if(h[key])headers[key]=h[key];
       if(payload){assert(payload.length<=maxBytes);headers['content-length']=payload.length;}
      }
      const path=url.pathname+url.search;
      const result=await transfer(path,method,headers,payload);
      if(result.status>=400&&!(method==='GET'&&url.pathname.startsWith('/storage/v1/object/closet-private/')&&result.status===404))backendError++;
      const forwarded={};
      for(const key of ['content-type','access-control-allow-origin','access-control-allow-methods','access-control-allow-headers','cache-control'])
       if(result.headers[key])forwarded[key]=result.headers[key];
      if(method==='POST'&&result.status===200&&/^\/auth\/v1\/token\?grant_type=(password|refresh_token)$/.test(path)){
       const data=JSON.parse(result.body);
       assert.equal(data.user.id,owner);assert(data.access_token&&data.refresh_token);
       if(path.endsWith('password'))login++;else refresh++;
      }
      await route.fulfill({status:result.status,headers:forwarded,body:result.body});
     }catch{failedRoutes++;await route.abort().catch(()=>{});}
    });
    const page=await context.newPage();
    const result=await verifyCase({page,width,origin:ownOrigin,owner,credentials,images:[
      new URL('top.jpg',import.meta.url),new URL('bottom.jpg',import.meta.url)],importPoint:'/app.js:2601:',assertActualRenderer});
    assert.equal(failedRoutes,0);
    assert.equal(backendError,0);
    assert.equal(login,1);
    assert(refresh>=1);
    evidence.push(result);
   }finally{await context.close();}
  }
  stage='ALL_THREE_WIDTHS';
  assert.deepEqual(evidence.map(x=>x.width),[320,390,430]);
 }finally{
  if(browser)await browser.close();
  await new Promise((done,fail)=>site.close(e=>e?fail(e):done()));
 }
 for(const x of evidence)console.log('FIFTH_CHROMIUM_WIDTH_OK',JSON.stringify(x));
}
main().catch(()=>{console.log('FIFTH_CHROMIUM_HOLD '+stage);process.exitCode=78;});
