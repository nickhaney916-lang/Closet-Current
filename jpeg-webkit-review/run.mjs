// Exact adopted normal PWA, synthetic read-only HTTP boundary, no hosted endpoint.
// Existing signed Chromium caller is reused unchanged for the four local JPEG checks.
// This does not constitute signed auth, hosted RLS, cloud write or real-user acceptance.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,realpath,lstat,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {webkit} from 'playwright';
import {verifyJpegRejections} from './jpeg-caller.mjs';
import {owner,email,password,token,refresh,decision} from './policy.mjs';
assert.equal(process.version,'v22.23.1');
assert.equal(process.getuid(),1000);
assert.equal(process.env.M181_ENGINE,'webkit'); assert.equal(process.env.M181_WIDTH,'320');
assert.equal(process.env.JPEG_WEBKIT_320,'1');
assert.match(await readFile('/proc/self/status','utf8'),/^NoNewPrivs:\s+1$/m);
const root=await realpath(resolve('dist'));
const auth=await readFile(resolve(root,'auth.js'),'utf8');
const backup=await readFile(resolve(root,'cloud-backup.js'),'utf8');
const cloud=auth.match(/const URL='(https:\/\/[a-z0-9]+\.supabase\.co)'/)[1];
const key=auth.match(/const KEY='(sb_publishable_[A-Za-z0-9_-]+)'/)[1];
assert(backup.includes("BASE='"+cloud+"'")&&backup.includes("KEY='"+key+"'"));
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript',
 '.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.json':'application/json',
 '.woff2':'font/woff2','.wasm':'application/wasm','.bin':'application/octet-stream'};
let origin,stage='WEBKIT_320_SETUP',browser,context;
let unexpected=0,staticBlocked=0,login=0,revision=0,pageErrors=0;
const site=createServer(async(req,res)=>{
 try{
  if(req.method!=='GET'||!req.url.startsWith('/')||req.headers.host!==new URL(origin).host)throw Error();
  const u=new URL(req.url,origin);
  const path=decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname);
  const file=resolve(root,'.'+path);
  if(u.origin!==origin||!file.startsWith(root+sep)||await realpath(file)!==file||!(await lstat(file)).isFile())throw Error();
  const bytes=await readFile(file);
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Content-Length':bytes.length,'Cache-Control':'no-store'});
  res.end(bytes);
 }catch{res.writeHead(404).end();}
});
await new Promise((done,fail)=>site.once('error',fail).listen(0,'127.0.0.1',done));
origin='http://127.0.0.1:'+site.address().port;
try{
 browser=await webkit.launch({headless:true});
 assert.equal(browser.browserType().name(),'webkit');
 assert.ok(browser.version());
 context=await browser.newContext({viewport:{width:320,height:920},isMobile:true,hasTouch:true,
  serviceWorkers:'block',acceptDownloads:true,ignoreHTTPSErrors:false});
 await context.routeWebSocket('**/*',w=>{unexpected++;w.close();});
 await context.route('**/*',async route=>{
  try{
   const req=route.request();
   const d=decision({url:req.url(),method:req.method(),headers:await req.allHeaders(),body:req.postData()}, {origin,cloud,key});
   if(d.kind==='local')return await route.continue();
   if(d.kind==='static-block'){staticBlocked++;return await route.abort();}
   if(d.kind==='deny'){unexpected++;return await route.abort();}
   const headers={'access-control-allow-origin':origin,'access-control-allow-methods':'GET, POST, OPTIONS',
    'access-control-allow-headers':'apikey, authorization, content-type','cache-control':'no-store'};
   if(d.kind==='preflight')return await route.fulfill({status:204,headers,body:''});
   if(d.kind==='revision'){revision++;return await route.fulfill({status:200,headers,contentType:'application/json',body:'[]'});}
   if(d.kind==='login')login++;
   assert(['login','refresh'].includes(d.kind));
   return await route.fulfill({status:200,headers,contentType:'application/json',
    body:JSON.stringify({user:{id:owner,email},access_token:token,refresh_token:refresh,expires_in:3600})});
  }catch{unexpected++;await route.abort().catch(()=>{});}
 });
 const page=await context.newPage();
 page.on('pageerror',()=>{pageErrors++;});
 page.on('crash',()=>{pageErrors++;});
 const result=await verifyJpegRejections({page,width:320,origin,owner,credentials:{email,password},
  // Chromium CDP proof is not claimed here. The outer container independently
  // verifies loopback-only, non-root, no-new-privileges; this checks actual WebKit.
  assertActualRenderer:async()=>{assert.equal(browser.browserType().name(),'webkit');assert.equal(page.viewportSize().width,320);},
  mark:label=>{stage='WEBKIT_320_'+label;}});
 stage='WEBKIT_320_FINAL';
 assert.equal(new URL(page.url()).search,'');
 assert.deepEqual(result,{width:320,cases:{'truncated-entropy':true,'forged-eoi':true,'import-unchanged':true,'export-rejected':true},downloads:0,fixtureRestored:true});
 assert.equal(login,1); assert.ok(revision>=1);
 assert.equal(unexpected,0);assert.equal(pageErrors,0);
 await context.close(); context=null;
 assert.equal(unexpected,0);
 const receipt={engine:'webkit',width:320,stage:'PASS',browser:browser.version(),node:process.version,
  ...result,actualNormalAppDOMAndIDB:true,syntheticAuth:true,syntheticReadOnlyCloud:true,
  signedBackend:false,hostedRLS:false,unapprovedOutboundRequests:unexpected,staticBlocked,
  login,revision,pageErrors,familyAlpha:'HOLD'};
 await writeFile('/tmp/jpeg-webkit-320-receipt.json',JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
 console.log('JPEG_WEBKIT_LOCAL_320_BEHAVIOR_OK');
}catch{
 console.error('JPEG_WEBKIT_LOCAL_320_HOLD phase='+stage);
 process.exitCode=1;
}finally{
 await context?.close();await browser?.close();
 await new Promise((done,fail)=>site.close(e=>e?fail(e):done()));
}
