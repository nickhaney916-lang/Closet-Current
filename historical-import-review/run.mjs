import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {readFile,lstat,realpath} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import {verifyFlags,verifyKernel} from './runner-preflight.mjs';

const origin='http://127.0.0.1:3000';
const owner='closet-historical-import-synthetic';
const hash=b=>createHash('sha256').update(b).digest('hex');
const content={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.jpg':'image/jpeg','.svg':'image/svg+xml','.json':'application/json','.wasm':'application/wasm','.woff2':'font/woff2'};
let phase='BOUNDARY';
async function snapshot({owner,seed}){
 return new Promise((done,fail)=>{
  const r=seed?indexedDB.open('closet-current-user-'+owner,2):indexedDB.open('closet-current-user-'+owner);
  r.onupgradeneeded=()=>{if(!seed){r.transaction.abort();return;}for(const n of ['items','state'])r.result.createObjectStore(n,{keyPath:'id'});};
  r.onerror=()=>fail(Error('DB open'));
  r.onsuccess=()=>{
   const d=r.result,tx=d.transaction(['items','state'],seed?'readwrite':'readonly'),it=tx.objectStore('items'),st=tx.objectStore('state');
   if(seed){it.put(seed.row);st.put(seed.board);st.put(seed.history);}
   const a=it.getAll(),b=st.getAll();
   tx.oncomplete=()=>{const version=d.version;d.close();done({version,items:a.result,state:b.result});};
   tx.onabort=()=>{d.close();fail(Error('DB snapshot'));};
  };
 });
}
async function choose(page,payload){
 await page.locator('nav.main-nav button.tab[data-view="closet"]').click();
 await page.locator('details.closet-backup > summary').click();
 const label=page.locator('details.closet-backup label.file-label').filter({hasText:'Import backup'});
 assert(await label.isVisible());
 assert(await label.locator('#import').isEnabled());
 const [chooser]=await Promise.all([page.waitForEvent('filechooser',{timeout:5000}),label.click()]);
 await chooser.setFiles(payload);
}
async function main(){
 assert.equal(process.version,'v22.23.1');assert(process.getuid()>0);
 assert.match(await readFile('/proc/self/status','utf8'),/^NoNewPrivs:\s+1$/m);
 assert.deepEqual((await readFile('/proc/net/dev','utf8')).split('\n').slice(2).filter(Boolean).map(x=>x.split(':')[0].trim()),['lo']);
 const [older,adopted,img]=process.argv.slice(2);
 const roots={older:await realpath(older),adopted:await realpath(adopted)};
 const bytes=await readFile(img);
 assert.equal(hash(bytes),'d8cb5d73e633051c1b7f5b1a7fe268d7bd322ab85a483039443fdb7ea6dea9fc');
 const image='data:image/jpeg;base64,'+bytes.toString('base64');
 const row={id:'top-1',ownerId:owner,name:'Synthetic blue shirt',category:'Tops',itemType:'T-shirt',color:'Blue',image,sourceSHA256:hash(bytes),originalPhoto:{image,sha256:hash(bytes),ownerId:owner},userAdjusted:true};
 const outfit='9dc74d37-7120-44c0-8e41-1e9c817aaa01',slots={top:row.id};
 const board={id:'outfit-board',current:{name:'Synthetic outfit',slots},saved:[{name:'Synthetic outfit',slots,savedOutfitId:outfit,savedOutfitOwnerId:owner}],organization:{version:1,favoriteGarmentIds:[row.id],favoriteOutfitIds:[outfit],collections:[{id:'8048fae0-cad2-4f1b-9306-70dd461f0973',name:'Synthetic collection',garmentIds:[row.id],outfitIds:[outfit]}]}};
 const history={id:'outfit-wear-history-v1',owner,events:[{id:'wear-1',name:'Synthetic outfit',day:'2026-02-07',at:1770465600000,slots}]};
 const payload={name:'synthetic-owner-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'closet-current',version:3,ownerId:owner,items:[row],looks:[]}))};
 const token={access_token:'synthetic-test-access',refresh_token:'synthetic-test-refresh',expires_in:3600,user:{id:owner,email:'fixture@example.invalid'}};
 const auth={...token,epoch:'synthetic-test-epoch',expires_at:Math.floor(Date.now()/1000)+3600};delete auth.user;delete auth.expires_in;
 const endpoints=[];
 for(const root of Object.values(roots)){
  const src=await readFile(resolve(root,'auth.js'),'utf8');
  endpoints.push(new URL(src.match(/const URL='(https:\/\/[a-z0-9]+\.supabase\.co)'/)[1]).origin);
 }
 let view='older';
 const site=createServer(async(req,res)=>{
  try{
   assert.equal(req.method,'GET');assert.equal(req.headers.host,'127.0.0.1:3000');
   const path=decodeURIComponent(new URL(req.url,origin).pathname);
   if(path==='/__fixture_seed__'){res.writeHead(200,{'Content-Type':'text/html'}).end('<title>Disposable test fixture</title>');return;}
   const root=roots[view],f=resolve(root,'.'+(path==='/'?'/index.html':path));
   assert(f.startsWith(root+sep)&&await realpath(f)===f&&(await lstat(f)).isFile());
   res.writeHead(200,{'Content-Type':content[extname(f)]||'application/octet-stream','Cache-Control':'no-store'}).end(await readFile(f));
  }catch{res.writeHead(404).end();}
 });
 await new Promise((done,fail)=>site.once('error',fail).listen(3000,'127.0.0.1',done));
 let br;
 try{
  phase='SANDBOX';
  br=await chromium.launch({headless:true,chromiumSandbox:true,args:['--disable-background-networking','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=127.0.0.1;localhost','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
  assert.equal(br.version(),'141.0.7390.37');
  const cdp=await br.newBrowserCDPSession();
  verifyFlags((await cdp.send('Browser.getBrowserCommandLine')).arguments);
  const ctx=await br.newContext({viewport:{width:320,height:844},locale:'en-US',timezoneId:'America/Los_Angeles',isMobile:true,hasTouch:true,serviceWorkers:'block'});
  ctx.setDefaultTimeout(10000);
  await ctx.routeWebSocket('**/*',ws=>ws.close());
  await ctx.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin===origin||['blob:','data:'].includes(url.protocol))return route.continue();
   if(endpoints.includes(url.origin)&&url.pathname==='/auth/v1/token'&&req.method()==='POST'){
    return route.fulfill({json:token,headers:{'access-control-allow-origin':origin}});
   }
   return route.abort();
  });
  await ctx.addInitScript(({origin,auth})=>{if(location.origin===origin&&!localStorage.getItem('closet-current-auth-v1'))localStorage.setItem('closet-current-auth-v1',JSON.stringify(auth));},{origin,auth});
  const ready=async p=>{
   await p.goto(origin,{waitUntil:'domcontentloaded'});
   return p.evaluate(()=>Promise.all([closetReady,outfitBoardReady]).then(()=>({message:document.querySelector('#message').textContent,connection:!!db})));
  };
  phase='FIXTURE';
  const seedTab=await ctx.newPage();await seedTab.goto(origin+'/__fixture_seed__');
  const {processInfo}=await cdp.send('SystemInfo.getProcessInfo');
  const parent=processInfo.filter(x=>x.type==='browser'),renderers=processInfo.filter(x=>x.type==='renderer');
  assert.equal(parent.length,1);assert(renderers.length>0&&renderers.length<=20);
  const stat=p=>{assert(Number.isSafeInteger(p.id)&&p.id>=2);return readFile('/proc/'+p.id+'/status','utf8');};
  verifyKernel(await stat(parent[0]),await Promise.all(renderers.map(stat)));
  const seeded=await seedTab.evaluate(snapshot,{owner,seed:{row,board,history}});
  assert.equal(seeded.version,2);assert.deepEqual(seeded.items,[row]);
  await seedTab.close();
  phase='POSITIVE_CONTROL';
  const warm=await ctx.newPage();assert((await ready(warm)).connection);
  const positive=[];
  warm.on('dialog',async d=>{positive.push(d.type()==='confirm'&&d.message().startsWith('Import 1 clothes'));await d.dismiss();});
  await choose(warm,payload);
  await warm.waitForFunction(()=>document.querySelector('#message').textContent.includes('Import canceled.'));
  assert.deepEqual(positive,[true]);assert.deepEqual(await warm.evaluate(snapshot,{owner}),seeded);await warm.close();
  phase='ADOPTED_UPGRADE';
  view='adopted';
  const current=await ctx.newPage();assert((await ready(current)).connection);
  const before=await current.evaluate(snapshot,{owner});
  assert.equal(before.version,3);assert.deepEqual(before.items,seeded.items);assert.deepEqual(before.state,seeded.state);await current.close();
  phase='HISTORICAL_REFUSAL';
  view='older';
  const old=await ctx.newPage();const initial=await ready(old);
  assert.equal(initial.connection,false);assert.equal(initial.message,'Browser storage is unavailable. Use a regular browser to save your closet.');
  assert.deepEqual(await old.evaluate(snapshot,{owner}),before);
  const dialogs=[],downloads=[];
  old.on('dialog',async d=>{dialogs.push(true);await d.dismiss();});
  old.on('download',async d=>{downloads.push(true);await d.cancel().catch(()=>{});});
  phase='HISTORICAL_NORMAL_IMPORT';
  await choose(old,payload);
  await old.waitForFunction(()=>document.querySelector('#message').textContent==='Browser storage is unavailable.');
  assert.equal(dialogs.length+downloads.length,0);
  phase='HISTORICAL_UNCHANGED';
  assert.deepEqual(await old.evaluate(snapshot,{owner}),before);await old.close();
  phase='ADOPTED_REOPEN';
  view='adopted';
  const reopen=await ctx.newPage();assert((await ready(reopen)).connection);
  assert.deepEqual(await reopen.evaluate(snapshot,{owner}),before);
  await ctx.close();
 }finally{
  try{await br?.close();}finally{await new Promise((done,fail)=>site.close(e=>e?fail(e):done()));}
 }
 console.log('HISTORICAL_IMPORT_OK chromium=320 builds=1 historical_import_refused=true organized_state_unchanged=true synthetic_auth=true');
}
main().catch(()=>{console.log('HISTORICAL_IMPORT_HOLD '+phase);process.exitCode=78;});
