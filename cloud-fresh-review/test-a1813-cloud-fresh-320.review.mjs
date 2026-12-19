// Review-only #1813 test: one Chromium 320px ordinary-cloud fresh-profile restore.
// Derived from #1813 comment 7258447113. No extra replay cases or hosted endpoint access.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
assert.equal(process.version,'v22.23.1','Unqualified Node version');
for(const [operation, expected] of [['HEAD','4d6707271af689941169cb9baa9a6867eefdab5c'],['HEAD^{tree}','f8a78d0953e0f22aa7cb1f9ced79248c822c1b71']])
 assert.equal(execFileSync('git',['rev-parse',operation],{encoding:'utf8'}).trim(),expected);
assert.equal(execFileSync('git',['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim(),'','Tracked adopted checkout differs');
const engine='chromium', width=320;

const loadOriginal=async name=>{
 const bytes=await readFile('benchmark/fixtures/'+name+'.jpg');
 assert.equal(bytes[0],255);assert.equal(bytes[1],216);
 return {name,bytes,sha:createHash('sha256').update(bytes).digest('hex'),
  url:'data:image/jpeg;base64,'+bytes.toString('base64')};
};
const originals=await Promise.all(['commons-0003','commons-0023'].map(loadOriginal));
assert.notEqual(originals[0].sha,originals[1].sha);
const title=label=>label;
const shirtName=title('P99 Black Shirt'),jeansName=title('P99 Blue Jeans'),outfitName=title('P99 Unflagged Saved Outfit');

const locked=JSON.parse(await readFile('benchmark/locked-photo-sources.json','utf8'));
for(const source of originals)
 assert.equal(locked.find(x=>x.id===source.name)?.sha256,source.sha);
const out=resolve(process.env.CC_1813_OUTPUT||'/tmp/closet-1813-chromium320-review');
await mkdir(out,{recursive:true});
const root=resolve('dist');
const docs=new Map(), photos=new Map(), events=[];

const U='11111111-1111-4111-8111-111111111111';
const send=(res,status,value,type='application/json')=>{res.writeHead(status,{'content-type':type,'cache-control':'no-store','connection':'close'});res.end(type==='application/json'?JSON.stringify(value):value);};
const requestBody=async req=>{const chunks=[];for await(const c of req)chunks.push(c);return Buffer.concat(chunks);};
const snapshot=page=>page.evaluate(()=>new Promise((resolve,reject)=>{
 const tx=db.transaction(['items','state'],'readonly'),a=tx.objectStore('items').getAll(),b=tx.objectStore('state').getAll();
 tx.oncomplete=()=>resolve({items:a.result,state:b.result});tx.onabort=()=>reject(tx.error);
}));
const marker=s=>s.state.find(x=>x.id==='cloud-sync');
const row=(s,id)=>s.state.find(x=>x.id===id);
const sha=x=>createHash('sha256').update(x).digest('hex');
const digest=x=>sha(JSON.stringify(x));
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript',
 '.css':'text/css','.json':'application/json','.jpg':'image/jpeg',
 '.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const authOrigin='https://hlkgymugtfbirlpunsra.supabase.co';
let browser,page;
const errors=[];
const integrity=bytes=>'sha384-'+createHash('sha384').update(bytes).digest('base64');
const fixtures=new Map();
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost'),path=url.pathname;
  if(path.startsWith('/auth/v1/')){
   if(path.endsWith('/logout'))return send(res,204,'','text/plain');
   const input=JSON.parse((await requestBody(req)).toString()||'{}');
   const id=input.email==='p99-A@example.test'||input.refresh_token===U?U:null;
   if(!id)return send(res,401,{});
   return send(res,200,{user:{id,email:id+'@example.test'},access_token:id,refresh_token:id,expires_in:3600});
  }
  if(/^\/(rest|storage)\/v1\//.test(path)){
   const owner=req.headers.authorization?.slice(7);
   if(owner!==U)return send(res,401,{});
   events.push({owner,method:req.method,path,select:url.searchParams.get('select')});
   if(path==='/rest/v1/closet_backups'){
    if(url.searchParams.get('owner_id')!=='eq.'+owner)return send(res,403,{});
    const doc=docs.get(owner);if(!doc)return send(res,200,[]);
    if(url.searchParams.get('select')==='revision')return send(res,200,[{revision:doc.revision}]);
    return send(res,200,[doc]);
   }
   if(path==='/rest/v1/rpc/save_closet_backup'){
    const body=JSON.parse(await requestBody(req));const revision=docs.get(owner)?.revision??0;
    if(body.p_expected_revision!==revision)return send(res,200,null);
    docs.set(owner,{revision:revision+1,document:body.p_document});
    return send(res,200,revision+1);
   }
   const key=path.split('/closet-private/')[1];
   if(!key?.startsWith(owner+'/'))return send(res,403,{});
   if(req.method==='POST'){
    const bytes=await requestBody(req);
    if(photos.has(key))return send(res,409,{});
    assert.equal(sha(bytes),key.split('/')[1].replace('.jpg',''));
    photos.set(key,bytes);return send(res,200,{});
   }
   return photos.has(key)?send(res,200,photos.get(key),'image/jpeg'):send(res,404,{});
  }
  if(path==='/maintenance/trends')return send(res,404,{});
  const pathname=path==='/'?'/index.html':path;
  const file=resolve(root,'.'+pathname);
  if(req.method!=='GET'||!file.startsWith(root+'/'))return send(res,404,{});
  let bytes=await readFile(file);
  if(fixtures.has(pathname))bytes=fixtures.get(pathname).bytes;
  if(pathname==='/index.html'){
   let html=bytes.toString();
   for(const fixture of fixtures.values())html=html.replaceAll(fixture.before,fixture.after);
   bytes=Buffer.from(html);
  }
  return send(res,200,bytes,mime[extname(file)]||'application/octet-stream');
 }catch(error){errors.push(String(error));return send(res,500,{});}
});
const rootFiles=['auth.js','cloud-backup.js'];
const html=await readFile(join(root,'index.html'));
const fileHashes={servedIndexSource:sha(html)};
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
const origin='http://127.0.0.1:'+server.address().port;
async function main(){
try {
 for(const file of rootFiles){
  const original=await readFile(join(root,file));
  assert.equal(original.toString().split(authOrigin).length,2,'Expected exactly one endpoint');
  assert(html.toString().includes(integrity(original)),'Built index does not pin '+file);
  fileHashes[file]=sha(original);
  const bytes=Buffer.from(original.toString().replace(authOrigin,origin));
  fixtures.set('/'+file,{bytes,before:integrity(original),after:integrity(bytes)});
 }
 return await run();
} finally {
 await browser?.close();
 await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
}
}
function advance(stage){console.log(stage);}
const rowCount=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
 const r=db.transaction('items','readonly').objectStore('items').count();
 r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
}));
async function signIn(owner){
 await page.locator('#authEmail').fill(owner+'@example.test');
 await page.locator('#authPassword').fill('synthetic fixture only');
 await page.locator('#authSubmit').click();
 await page.waitForFunction(id=>window.closetAuth?.user?.id===id&&
  db?.name==='closet-current-user-'+id&&
  document.querySelector('#appShell')?.hidden===false,U,{timeout:30000});
}
async function addFromNormalChooser(source,name,category,subtype,color){
 advance('home-add-gallery-'+category);
 await page.locator('nav.main-nav button.tab[data-view="home"]').click();
 await page.locator('#home button.home-action[data-go-view="scan"]').click();
 assert.equal(await page.locator('#scan').isVisible(),true);
 await page.locator('details.saved-imports summary').click();
 assert.equal(await rowCount(),category==='Tops'?0:1,'no model auto-save before explicit review');
 await page.locator('#clothingPhotos').setInputFiles({
  name:source.name+'.jpg',mimeType:'image/jpeg',buffer:source.bytes
 });
 await page.locator('#reviewGrid .photo-result button:has-text("Adjust")').first()
  .waitFor({state:'visible',timeout:35000});
 const before=await rowCount();
 assert.equal(before,category==='Tops'?0:1,'unreviewed model output silently saved');
 advance('explicit-owner-review-'+category);
  // Verify the selected current photo and capture actual trusted click evidence.
  const adjust=page.locator('#reviewGrid .photo-result button:has-text("Adjust")').first();
  await page.waitForFunction(sha=>{
   const item=batch[0],card=document.querySelector('#reviewGrid .photo-result');
   return item?.sourceSHA256===sha&&card?.querySelector('img')?.getAttribute('src')===item.image;
  },source.sha);
  await adjust.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
  await page.evaluate(sha=>{
   window.__p99AdjustReceipt={trusted:false,matched:false,sourceMatched:false,pending:null};
   document.addEventListener('click',event=>{
    const target=event.target?.closest?.('#reviewGrid .photo-result button');
    const card=target?.closest('.photo-result'),item=batch[0];
    window.__p99AdjustReceipt={
     trusted:event.isTrusted,matched:target?.textContent==='Adjust',
     sourceMatched:item?.sourceSHA256===sha&&card?.querySelector('img')?.getAttribute('src')===item.image,
     pending:item?localPending.has(item.id):null
    };
   },{capture:true,once:true});
  },source.sha);
  const editor=page.locator('dialog.photo-adjust');
  try{
   await adjust.click();
   await editor.waitFor({state:'visible'});
   const click=await page.evaluate(()=>window.__p99AdjustReceipt);
   assert.equal(click.trusted,true,'owner review requires a trusted click');
   assert.equal(click.matched,true,'owner review must target Adjust');
   assert.equal(click.sourceMatched,true,'owner review must target the exact original');
  }catch(error){
   const receipt=await page.evaluate(sha=>({
    click:window.__p99AdjustReceipt,ownerReady:!!window.closetAuth?.user?.id,
    firstSourceMatches:batch[0]?.sourceSHA256===sha,
    pending:batch[0]?localPending.has(batch[0].id):null,
    reviewCards:document.querySelectorAll('#reviewGrid .photo-result').length,
    openDialogs:document.querySelectorAll('dialog[open]').length
   }),source.sha).catch(()=>({unavailable:true}));
   console.log('MAIN1054_REVIEW_DIAGNOSTIC',JSON.stringify({engine,width,category,...receipt}));
   throw error;
  }
 await editor.getByLabel('Item name').fill(name);

 await editor.getByLabel('Main category').selectOption(category);
 await editor.getByLabel('Item type').selectOption(subtype);
 await editor.getByLabel('Color',{exact:true}).fill(color);
 await editor.getByLabel('I verified the category, clothing type and color').check();
 await editor.getByLabel('I confirmed this photo shows one garment').check();
 await editor.getByRole('button',{name:'Save changes'}).click();
 await page.waitForFunction(n=>document.querySelector('#closetCount')?.textContent===String(n),
  before+1,{timeout:30000});
 await editor.waitFor({state:'hidden',timeout:15000});
 assert.equal(await rowCount(),before+1);
}
const status=page=>page.locator('#cloudStatus').textContent();
const awaitStatus=(page,re)=>page.waitForFunction(({source,flags})=>new RegExp(source,flags).test(document.querySelector('#cloudStatus')?.textContent||''),{source:re.source,flags:re.flags},{timeout:15000});
const sync=page=>page.evaluate(()=>closetCloud.sync({retryPaused:true}));
const open=async(owner)=>{
 const context=await browser.newContext({viewport:{width,height:900},isMobile:true,hasTouch:true,serviceWorkers:'block'});
 await context.route('**/*',route=>route.request().url().startsWith(origin+'/')||/^(blob|data):/.test(route.request().url())?route.continue():route.abort());
 await context.addInitScript(()=>{
  class ReviewWorker{
   constructor(){this.onmessage=null;}
   postMessage(m){setTimeout(()=>this.onmessage?.({data:{id:m.id,type:m.type==='load'?'ready':'result',strong:false,categoryConfirmed:false,choices:[],details:{}}}),0);}
   terminate(){this.onmessage=null;}
  }
  Object.defineProperty(window,'Worker',{configurable:true,value:ReviewWorker});
 });
 page=await context.newPage();
 page.on('pageerror',error=>errors.push(String(error)));
 await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
 await signIn(owner);
 return {context,page};
};
const board=async page=>{
 if(!await page.locator('#moreMenu').evaluate(e=>e.open))await page.locator('#moreMenu summary').click();
 await page.locator('#moreMenu button.tab[data-view="builder"]').click();
};
const reviewSnapshot=s=>s.items.map(x=>({id:x.id,owner:x.ownerId,name:x.name,hash:x.sourceSHA256,
 bytes:sha(Buffer.from(x.originalPhoto.image.split(',')[1],'base64')),category:x.category,color:x.color}));
async function run(){
 browser=await chromium.launch({headless:true,chromiumSandbox:true});
 assert.equal(browser.version(),'141.0.7390.37','Unqualified Chromium version');
 const A=await open('p99-A');
 await addFromNormalChooser(originals[0],shirtName,'Tops','T-shirt','Black');
 await addFromNormalChooser(originals[1],jeansName,'Bottoms','Jeans','Blue');
 await board(A.page);
 console.log('BUILDER_READY');
 for(const [slot,name] of [['top',shirtName],['bottom',jeansName]]){
  await A.page.locator('#boardSlots .board-slot-'+slot).click();
  await A.page.locator('#boardPickerItems button.board-pick').filter({hasText:name}).click();
 }
 await A.page.locator('#boardName').fill(outfitName);
 await A.page.locator('#boardOccasion').selectOption('Dinner');
 await A.page.locator('#saveBoard').click();
 await A.page.waitForFunction(()=>savedOutfitBoards.length===1);
 await A.page.locator('#boardOccasion').selectOption('Casual');
 await A.page.locator('#saveBoard').click();
 await A.page.waitForFunction(()=>savedOutfitBoards.length===2,null,{timeout:12000});
 await A.page.waitForFunction(()=>!automaticRunning&&!localPending.size&&!boardHasUnsavedDraft());
 await sync(A.page);
 await awaitStatus(A.page,/Cloud backup up to date/);
 const baseline=await snapshot(A.page);
 const remoteBefore=structuredClone(docs.get(U));
 assert.equal(remoteBefore.document.items.length,2);
 assert.equal(remoteBefore.document.state['outfit-board'].saved.length,2);
 for(const photo of reviewSnapshot(baseline))assert.equal(photo.hash,photo.bytes);
 assert.deepEqual(reviewSnapshot(baseline).map(x=>x.hash).sort(),originals.map(x=>x.sha).sort());
 console.log('ORDINARY_BACKUP',marker(baseline).baseVersion,await status(A.page));
 await A.context.close();
 const freshStart=events.length;
 const B=await open('p99-A');
 await awaitStatus(B.page,/Cloud backup up to date/);
 const fresh=await snapshot(B.page);
 assert.deepEqual(reviewSnapshot(fresh),reviewSnapshot(baseline));
 assert.deepEqual(row(fresh,'outfit-board').saved,row(baseline,'outfit-board').saved);
 assert.equal(row(fresh,'outfit-wear-history-v1'),undefined);
 const freshReads=events.slice(freshStart).filter(x=>x.owner===U&&x.method==='GET');
 assert(freshReads.some(x=>x.path==='/rest/v1/closet_backups'&&x.select?.includes('document')),'Fresh profile did not fetch a backup document');
 const jpegReads=freshReads.filter(x=>x.path.startsWith('/storage/v1/'));
 for(const photo of originals)assert(jpegReads.some(x=>x.path.endsWith('/'+photo.sha+'.jpg')),'Fresh profile missing original JPEG read');
 assert.deepEqual(docs.get(U),remoteBefore,'Restore unexpectedly changed remote document');
 assert.deepEqual(errors,[]);
 assert.equal(B.page.viewportSize().width,320);
 await B.context.close();
 const receipt={status:'PASS',engine,width,browser:browser.version(),node:process.version,revision:remoteBefore.revision,originalHashes:originals.map(x=>x.sha),snapshot: digest(reviewSnapshot(fresh)),savedOutfitCount:row(fresh,'outfit-board').saved.length,fileHashes,scope:'Native IndexedDB; synthetic same-owner HTTP; no hosted or cross-account acceptance'};
 return receipt;
}

const receipt=await main();
await writeFile(join(out,'cloud-fresh-320.json'),JSON.stringify(receipt,null,2)+'\n');
console.log('A1813_FRESH_320_PASS',JSON.stringify(receipt));

