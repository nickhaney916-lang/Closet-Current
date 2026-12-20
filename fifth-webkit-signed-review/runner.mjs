// One normal UI journey. Only the disposable test account and public CA arrive on stdin.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createDisposableTransport} from './fixed-backend.mjs';
import {allowedFifthRoute,login as loginPath,refresh as refreshPath} from './route-policy.mjs';
import {readFile,realpath,lstat,readdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {networkInterfaces} from 'node:os';
import {webkit} from 'playwright';
import {verifyCase} from './witness.mjs';

const origin='http://127.0.0.1:3000';
const socketPath='/run/closet-backend/qualification.sock', cap=65536;
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript',
 '.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.json':'application/json',
 '.woff2':'font/woff2','.wasm':'application/wasm','.bin':'application/octet-stream'};
let stage='INPUT';
const mark=label=>{stage=label;};
async function inputs(){
 let body='';
 process.stdin.setEncoding('utf8');
 for await(const piece of process.stdin){body+=piece;assert(body.length<16384);}
 const {account,ca}=JSON.parse(body);
 assert.deepEqual(Object.keys(account).sort(),['credentials','owner','width']);
 assert([320,390,430].includes(account.width));
 assert.match(account.owner,/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
 assert.deepEqual(Object.keys(account.credentials).sort(),['email','password']);
 assert.match(account.credentials.email,/^closet-[a-f0-9]{24}@example\.test$/);
 assert.match(account.credentials.password,/^[A-Za-z0-9_-]{48}$/);
 assert.match(ca,/^-----BEGIN CERTIFICATE-----\n[A-Za-z0-9+/=\n]+\n-----END CERTIFICATE-----\n$/);
 return {...account,ca};
}
async function main(){
 assert.equal(process.version,'v22.23.1');assert(process.getuid()>0);
 const status=await readFile('/proc/self/status','utf8');
 assert.match(status,/^NoNewPrivs:\s+1$/m);assert.match(status,/^CapEff:\s+0+$/m);
 const interfaces=networkInterfaces();
 assert.deepEqual(Object.keys(interfaces),['lo']);
 assert(interfaces.lo.some(x=>x.address==='127.0.0.1'));
 assert(interfaces.lo.every(x=>x.internal&&['127.0.0.1','::1'].includes(x.address)));
 assert.deepEqual(await readdir('/run/closet-backend'),['qualification.sock']);
 const mount=(await readFile('/proc/self/mountinfo','utf8')).split('\n').map(x=>x.split(' ')).filter(x=>x[4]==='/run/closet-backend');
 assert.equal(mount.length,1);assert(mount[0][5].split(',').includes('ro'));
 const sock=await lstat(socketPath);
 assert(sock.isSocket()&&sock.uid===process.getuid()&&(sock.mode&0o777)===0o600);
 const {width,owner,credentials,ca}=await inputs();
 assert.equal(process.env.M181_ENGINE,'webkit');assert.equal(process.env.M181_WIDTH,String(width));
 const revisionPath='/rest/v1/closet_backups?select=revision&owner_id=eq.'+owner;
 const transfer=createDisposableTransport({socketPath,ca:Buffer.from(ca),origin});
 mark('TLS_PREFLIGHT');
 assert.equal((await transfer('/jpeg-probe-denied','GET')).status,403);
 const root=await realpath('dist');
 const auth=await readFile(resolve(root,'auth.js'),'utf8');
 const backup=await readFile(resolve(root,'cloud-backup.js'),'utf8');
 const cloud=auth.match(/const URL='(https:\/\/[a-z0-9]+\.supabase\.co)'/)[1];
 const publicKey=auth.match(/const KEY='(sb_publishable_[A-Za-z0-9_-]+)'/)[1];
 assert(backup.includes("BASE='"+cloud+"'")&&backup.includes("KEY='"+publicKey+"'"));
 let faults=0,signIns=0,refreshes=0,revisions=0,downloads=0,dialogs=0,rendered=false,credential,issuedRefresh;
 const appText=await readFile(resolve(root,'app.js'),'utf8');
 assert.match(appText.split('\n')[2600],/^\s*await mission3ReloadOwnerCloudView\(importLease,\{queueUnreviewed:false\}\);$/);
 const site=createServer(async(req,res)=>{
  try{
   assert(req.method==='GET'&&req.headers.host==='127.0.0.1:3000'&&req.url.startsWith('/'));
   const u=new URL(req.url,origin);assert.equal(u.origin,origin);
   const path=resolve(root,'.'+decodeURIComponent(u.pathname));
   assert(path.startsWith(root+sep)&&await realpath(path)===path&&(await lstat(path)).isFile());
   const bytes=await readFile(path);
   res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream',
    'Content-Length':bytes.length,'Cache-Control':'no-store'});res.end(bytes);
  }catch{faults++;res.writeHead(404).end();}
 });
 mark('LOOPBACK');
 await new Promise((done,fail)=>site.once('error',fail).listen(3000,'127.0.0.1',done));
 let browser,result;
 try{
  const probe=await fetch(origin+'/index.html',{redirect:'error',signal:AbortSignal.timeout(4000)});
  assert.equal(probe.status,200);await probe.arrayBuffer();
  mark('BROWSER_START');
  browser=await webkit.launch({headless:true});
  assert.equal(browser.browserType().name(),'webkit');assert.equal(browser.version(),'26.0');
  const context=await browser.newContext({viewport:{width,height:920},isMobile:true,hasTouch:true,
    serviceWorkers:'block',acceptDownloads:false,ignoreHTTPSErrors:false});
  try{
   await context.routeWebSocket('**/*',ws=>{faults++;return ws.close();});
   await context.route('**/*',async route=>{
    try{
     const req=route.request(),u=new URL(req.url()),method=req.method(),path=u.pathname+u.search;
     assert(!u.username&&!u.password&&!u.hash);
     if(['data:','blob:'].includes(u.protocol))return await route.continue();
     if(u.origin===origin&&method==='GET')return await route.continue();
     if(u.origin==='https://fonts.googleapis.com'&&u.pathname==='/css2'&&method==='GET')
       return await route.abort();
     if(method==='GET'&&u.origin==='https://raw.githubusercontent.com'&&
       u.pathname==='/nickhaney916-lang/Closet-Current/main/public/trend-data.json')return await route.abort();
     assert.equal(u.origin,cloud);
     const allowed=(path===loginPath||path===refreshPath)?'POST':path===revisionPath?'GET':null;
     assert(allowed&&(method===allowed||method==='OPTIONS'));
     const h=await req.allHeaders(),payload=req.postDataBuffer(),headers={};
     if(method==='OPTIONS'){
      assert.equal(h.origin,origin);assert.equal(h['access-control-request-method'],allowed);
      headers['access-control-request-method']=allowed;
      if(h['access-control-request-headers'])headers['access-control-request-headers']=h['access-control-request-headers'];
     }else{
      assert.equal(h.apikey,publicKey);headers.apikey='closet-qualification-client';
      if(method==='POST'){
       assert(payload&&payload.length<=4096);
       const body=JSON.parse(payload);
       if(path===loginPath){assert.equal(signIns,0);assert.deepEqual(body,credentials);}
       else {assert.equal(signIns,1);assert.equal(refreshes,0);assert(issuedRefresh);assert.deepEqual(body,{refresh_token:issuedRefresh});}
       assert.equal(h['content-type'],'application/json');
       assert(!h.authorization);headers['content-type']=h['content-type'];headers['content-length']=payload.length;
      }else{
       assert.equal(signIns,1);assert.equal(h.authorization,'Bearer '+credential);assert(!payload);
       headers.authorization=h.authorization;
      }
     }
     assert(allowedFifthRoute(method,path,owner,headers));
     const r=await transfer(path,method,headers,payload);
     assert(r.body.length<=cap);
     assert.equal(r.status,method==='OPTIONS'?204:200);
     assert.equal(r.headers['access-control-allow-origin'],origin);
     if(method==='POST'){
      const session=JSON.parse(r.body);
      assert.equal(session.user.id,owner);assert(session.access_token&&session.refresh_token);
      credential=session.access_token;issuedRefresh=session.refresh_token;if(path===loginPath)signIns++;else refreshes++;
     }else if(method==='GET'){assert.deepEqual(JSON.parse(r.body),[]);revisions++;}
     const forwarded={};
     for(const name of ['content-type','access-control-allow-origin','access-control-allow-methods','access-control-allow-headers','cache-control'])
      if(r.headers[name])forwarded[name]=r.headers[name];
     await route.fulfill({status:r.status,headers:forwarded,body:r.body});
    }catch{faults++;await route.abort().catch(()=>{});}
   });
   const page=await context.newPage();
   page.on('pageerror',()=>faults++);page.on('crash',()=>faults++);page.on('popup',()=>faults++);
   page.on('download',()=>downloads++);page.on('dialog',()=>dialogs++);
   const assertActualRenderer=async()=>{
    assert(browser.isConnected());assert.equal(page.url(),origin+'/index.html');assert.equal(page.viewportSize().width,width);assert.equal(await page.evaluate(()=>window.innerWidth),width);
    assert.equal(await page.evaluate(()=>isSecureContext&&!!crypto.subtle&&!!window.indexedDB&&
     /AppleWebKit/.test(navigator.userAgent)&&!/Chrom(e|ium)/.test(navigator.userAgent)),true);
    rendered=true;
   };
   mark('EXACT_FIFTH_WITNESS');
   result=await verifyCase({page,width,origin,owner,credentials,assertActualRenderer,importPoint:'/app.js:2601:',
     images:[new URL('top.jpg',import.meta.url),new URL('bottom.jpg',import.meta.url)]});
   await page.evaluate(async()=>{await writes;});
   assert.equal(context.pages().length,1);
  }finally{await context.close();}
 }finally{
  try{if(browser)await browser.close();}finally{await new Promise(done=>site.close(done));}
 }
 mark('RECEIPT');
 assert(rendered&&signIns===1&&refreshes===1&&revisions>=1&&faults===0&&dialogs===1&&downloads===0);
 assert.deepEqual(result,{width,commits:1,refreshFaults:1,closedHandle:true,lockedWriteAttempts:0,originalJpegs:2,
   signedOwnerReload:true,organizationMatch:true});
 const receipt=JSON.stringify({app:'4d6707271af689941169cb9baa9a6867eefdab5c',engine:'webkit',version:'26.0',
   build:2215,signedDisposable:true,otherPathDenied:true,login:1,refreshes:1,unexpected:0,dialogs:1,downloads:0,...result});
 console.log('FIFTH_WEBKIT_RESULT '+receipt);
 console.log('FIFTH_WEBKIT_SHA256 '+createHash('sha256').update(receipt).digest('hex'));
}
main().catch(()=>{console.log('FIFTH_WEBKIT_HOLD '+stage);process.exitCode=78;});
