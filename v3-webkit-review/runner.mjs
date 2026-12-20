// Review only: historical normal-UI v3 export -> exact adopted normal-UI import.
// Disposable synthetic identity, no service-worker handover or hosted evidence.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,realpath,lstat,readdir,mkdtemp,rm} from 'node:fs/promises';
import {resolve,join,extname,sep} from 'node:path';
import {createHash} from 'node:crypto';
import {webkit} from 'playwright';
const OLD='c2b1ae41603d476358af39eba99008914fac8046';
const APP='4d6707271af689941169cb9baa9a6867eefdab5c';
const OLD_DIST='ba3b98e9e44f38c3c848ec21c5f115ad5c4927d9c63e7ff6f108c6977c7af214';
const APP_DIST='29c6589a9e97e1a017c8de9453ce03bec7042af1b392baa58614c89318709ccd';
const width=320;
const trace=phase=>console.log("A1812_V3_WEBKIT_320_TRACE phase="+phase);
trace("runtime-invariants");
assert.equal(process.version,'v22.23.1');
assert(process.getuid()>0);
assert.match(await readFile('/proc/self/status','utf8'),/^NoNewPrivs:\s+1$/m);
assert.deepEqual((await readFile('/proc/net/dev','utf8')).trim().split('\n').slice(2).map(x=>x.split(':')[0].trim()),['lo']);
const sha=(v,alg='sha256')=>createHash(alg).update(v).digest('hex');
async function hashDistribution(root,expected,count){
 const rows=[];
 async function walk(dir,prefix){
  for(const e of await readdir(dir,{withFileTypes:true})){
   const path=join(dir,e.name), name=prefix+'/'+e.name;
   assert(/^[A-Za-z0-9._/-]+$/.test(name));
   if(e.isDirectory())await walk(path,name);
   else {assert(e.isFile());rows.push([name,sha(await readFile(path))]);}
  }
 }
 await walk(root,'.');rows.sort((a,b)=>Buffer.compare(Buffer.from(a[0]),Buffer.from(b[0])));
 if(count!==undefined)assert.equal(rows.length,count);
 assert.equal(sha(rows.map(([n,h])=>h+'  '+n+'\n').join('')),expected);
}
const [oldArg,appArg,fixturesArg]=process.argv.slice(2);
assert.equal(process.argv.length,5);
const [older,newer,fixtures]=await Promise.all([oldArg,appArg,fixturesArg].map(x=>realpath(x)));
assert.notEqual(older,newer);
trace("predecessor-manifest");
await hashDistribution(older,OLD_DIST,80);
trace("adopted-manifest");
await hashDistribution(newer,APP_DIST,95);
trace("fixture-digests");
const fixturePins=[
 ['commons-0003','cb909d7ad9c3940bfa4db0cc50b2ea7025faebe3dcec8fe80067f900760bba64'],
 ['commons-0023','5be4cb0d7017987d8625caf53ac979f0c78245617dc5828aec5f77ae8f4ea8ef']
];
const originals=await Promise.all(fixturePins.map(async ([name,pin])=>{
 const bytes=await readFile(join(fixtures,name+'.jpg'));assert.equal(sha(bytes),pin);
 return {name,bytes,sha:pin,url:'data:image/jpeg;base64,'+bytes.toString('base64')};
}));
const owner='p99-A',email=owner+'@example.test',pass='synthetic fixture only';
const shirtName='P99 Black Shirt',jeansName='P99 Blue Jeans',outfitName='P99 Unflagged Saved Outfit';
const authOrigin='https://hlkgymugtfbirlpunsra.supabase.co';
const cloudStub='window.closetCloud={start:async()=>{},changed:()=>{},beforeWrite:async()=>{},sync:async()=>{}};';
const integrity=b=>'sha384-'+createHash('sha384').update(b).digest('base64');
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.wasm':'application/wasm'};
const overlays=new Map();
let root=older,origin,page,browser,context,stage='setup',unexpected=0,errors=0;
const advance=value=>{stage=value;trace(value);};
const server=createServer(async(req,res)=>{
 try{
  if(req.headers.host!==new URL(origin).host||!req.url.startsWith('/'))throw Error();
  const u=new URL(req.url,origin);
  if(u.origin!==origin)throw Error();
  if(u.pathname==='/auth/v1/token'){
   if(req.method!=='POST'||u.searchParams.size!==1)throw Error();
   let data='';for await(const c of req){ data+=c;if(data.length>4096)throw Error();}
   const form=JSON.parse(data),grant=u.searchParams.get('grant_type');
   if(!(grant==='password'&&form.email===email&&form.password===pass&&Object.keys(form).length===2||
       grant==='refresh_token'&&form.refresh_token==='a1812-refresh'&&Object.keys(form).length===1))throw Error();
   const answer=JSON.stringify({user:{id:owner,email},access_token:'a1812-local-token',refresh_token:'a1812-refresh',expires_in:3600});
   res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end(answer);return;
  }
  if(req.method!=='GET')throw Error();
  const path=decodeURIComponent(u.pathname==='/'?'/index.html':u.pathname), f=resolve(root,'.'+path);
  if(!f.startsWith(root+sep)||await realpath(f)!==f||!(await lstat(f)).isFile())throw Error();
  const swap=overlays.get(root);let bytes=swap.get(path)?.bytes??await readFile(f);
  if(path==='/index.html'){
   let txt=bytes.toString();
   for(const {before,after} of swap.values())txt=txt.replaceAll(before,after);
   bytes=Buffer.from(txt);
  }
  res.writeHead(200,{'content-type':mime[extname(f)]||'application/octet-stream','cache-control':'no-store','connection':'close'}).end(bytes);
 }catch{
  if(req.url?.startsWith('/auth/'))unexpected++;
  res.writeHead(404).end();
 }
});
trace('loopback-listener');
await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
origin='http://127.0.0.1:'+server.address().port;
async function stageOverlay(base){
 const map=new Map();
 for(const [file,replace] of [['auth.js',s=>{assert(s.includes(authOrigin));return s.replace(authOrigin,origin);}],['cloud-backup.js',()=>cloudStub]]){
  const bytes0=await readFile(join(base,file)),bytes=Buffer.from(replace(bytes0.toString()));
  map.set('/'+file,{bytes,before:integrity(bytes0),after:integrity(bytes)});
 }
 overlays.set(base,map);
}
async function open(target,reuse=false){
 root=target;
 if(!reuse){
  context=await browser.newContext({viewport:{width,height:920},isMobile:true,hasTouch:true,serviceWorkers:'block',acceptDownloads:true,ignoreHTTPSErrors:false});
  await context.routeWebSocket('**/*',w=>{unexpected++;w.close();});
  await context.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin===origin||['blob:','data:'].includes(u.protocol))return route.continue();
   if(!['fonts.googleapis.com','fonts.gstatic.com','raw.githubusercontent.com','cdn.jsdelivr.net'].includes(u.hostname))unexpected++;
   return route.abort();
  });
  if(target===older)await context.addInitScript(()=>{
   class ReviewOnlyWorker{
    constructor(){this.onmessage=null;this.terminated=false;}
    postMessage(m){const v=m.type==='load'?{type:'ready'}:{type:'result',strong:false,categoryConfirmed:false,choices:[],details:{}};setTimeout(()=>{if(!this.terminated)this.onmessage?.({data:{id:m.id,...v}});},0);}
    terminate(){this.terminated=true;}
   }
   Object.defineProperty(window,'Worker',{configurable:true,value:ReviewOnlyWorker});
  });
  page=await context.newPage();
  page.on('pageerror',()=>errors++);page.on('crash',()=>errors++);
 }
 await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
 assert.equal(new URL(page.url()).search,'');
 assert.equal(page.viewportSize()?.width,width);
}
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
  document.querySelector('#appShell')?.hidden===false,owner,{timeout:30000});
}
async function addFromNormalChooser(source,name,category,subtype,color,secondOwner=false){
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
  }catch{throw Error('PREDECESSOR_OWNER_REVIEW');}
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
async function chooseOutfit(){
 await page.locator('#moreMenu summary').click();
 await page.locator('#moreMenu button.tab[data-view="builder"]').click();
 for(const [slot,name] of [['top',shirtName],['bottom',jeansName]]){
  await page.locator('#boardSlots .board-slot-'+slot).click();
  await page.locator('#boardPicker').waitFor({state:'visible'});
  await page.locator('#boardPickerItems button.board-pick').filter({hasText:name}).click();
 }
 await page.locator('#boardName').fill(outfitName);
 await page.locator('#boardOccasion').selectOption('Dinner');
 await page.locator('#saveBoard').click();
 await page.waitForFunction(name=>document.querySelector('#savedBoards')?.textContent?.includes(name),outfitName,{timeout:25000});
}
async function restored(){
 return page.evaluate(async()=>{
  const rows=await new Promise((resolve,reject)=>{
   const r=db.transaction('items','readonly').objectStore('items').getAll();
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
  return {owner:window.closetAuth.user.id,rows:rows.map(x=>({id:x.id,name:x.name,category:x.category,itemType:x.itemType,color:x.color,owner:x.ownerId,jpeg:x.originalPhoto?.image})),
   outfits:savedOutfitBoards.map(x=>({name:x.name,slots:x.slots,id:x.savedOutfitId??null}))};
 });
}
let temp, receipt, confirmation="not-seen";
function expectedConfirmation(looks){
 assert(Number.isSafeInteger(looks)&&looks>=0);
 return 'Import 2 clothes, '+looks+' inspiration looks and 1 outfits in one private transaction? '+
  'Matching IDs update only if their original photos match. '+
  'Cancel or any conflict leaves your current wardrobe unchanged.';
}
try{
 advance('temporary-input');
 temp=await mkdtemp('/tmp/a1812-v3-');
 const fixturePath=join(temp,'historical-v3.json');
 advance("predecessor-overlay");
 await stageOverlay(older);
 advance("adopted-overlay");
 await stageOverlay(newer);
 advance("browser-launch");
 browser=await webkit.launch({headless:true});
 advance('browser-version');
 assert.equal(browser.version(),'26.0');
 advance('predecessor-ui');
 await open(older);await signIn(owner);assert.equal(await rowCount(),0);
 await addFromNormalChooser(originals[0],shirtName,'Tops','T-shirt','Black');
 await addFromNormalChooser(originals[1],jeansName,'Bottoms','Jeans','Blue');
 await chooseOutfit();
 advance('predecessor-v3-download');
 await page.locator('nav.main-nav button.tab[data-view="closet"]').click();
 await page.locator('details.closet-backup summary').click();
 await page.evaluate(()=>writes);
 const [download]=await Promise.all([page.waitForEvent('download',{timeout:20000}),page.locator('#export').click()]);
 assert.equal(await download.failure(),null);
 await download.saveAs(fixturePath);
 const bytes=await readFile(fixturePath);assert(bytes.length>0&&bytes.length<=12*1024*1024);
 const oldBackup=JSON.parse(bytes);
 assert.equal(oldBackup.version,3);
 assert.equal(oldBackup.items.length,2);assert(Array.isArray(oldBackup.looks));
 const oldOutfits=oldBackup.outfitBoard.saved.filter(x=>x.name===outfitName);
 assert.equal(oldOutfits.length,1);
 assert.equal(Object.hasOwn(oldOutfits[0],'savedOutfitId'),false,'the predecessor v3 export must remain unorganized');
 for(const [i,name] of [shirtName,jeansName].entries()){
  const row=oldBackup.items.find(x=>x.name===name);
  assert(row);assert.equal(row.originalPhoto.image,originals[i].url);
 }
 await context.close(); context=null;
 advance('adopted-open');
 await open(newer);
 advance('adopted-sign-in');
 await signIn(owner);
 advance('adopted-empty');
 assert.equal(await rowCount(),0);
 let dialogs=0,unexpectedDialogs=0;
 const expected=expectedConfirmation(oldBackup.looks.length);
 page.on('dialog',async d=>{
  dialogs++;
  try{
   if(dialogs!==1||d.type()!=='confirm'||d.message()!==expected){confirmation='rejected';unexpectedDialogs++;await d.dismiss();}
   else {await d.accept();confirmation='accepted';}
  }catch{confirmation='handler-error';unexpectedDialogs++;}
 });
 advance('adopted-chooser');
 await page.locator('nav.main-nav button.tab[data-view="closet"]').click();
 await page.locator('details.closet-backup summary').click();
 advance('adopted-submit');
 await page.locator('#import').setInputFiles({name:'historical-v3.json',mimeType:'application/json',buffer:bytes});
 advance('adopted-commit-message');
 await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.trim()==='Backup imported atomically. All original photos and outfits were preserved.',null,{timeout:30000});
 advance('adopted-view-refresh');
 await page.waitForFunction(()=>savedOutfitBoards.length===1&&document.querySelector('#closetCount')?.textContent==='2',null,{timeout:25000});
 advance('adopted-readback');
 const result=await restored();assert.equal(result.owner,owner);
 assert.equal(result.rows.length,2);
 advance('adopted-jpeg-and-fields');
 for(const [i,name] of [shirtName,jeansName].entries()){
  const row=result.rows.find(x=>x.name===name);
  const prior=oldBackup.items.find(x=>x.name===name);
  assert(row);assert.equal(row.owner,owner);assert.equal(row.jpeg,originals[i].url);
  for(const key of ['id','category','itemType','color'])assert.equal(row[key],prior[key]);
 }
 advance('adopted-outfit-and-id');
 assert.equal(result.outfits.length,1);
 assert.equal(result.outfits[0].name,outfitName);
 assert.deepEqual(result.outfits[0].slots,oldOutfits[0].slots);
 // A normal legacy v3 restore retains the name and garment slots, not a v5 organization ID.
 assert.equal(result.outfits[0].id,null,'ordinary v3 restore must not initialize v5 outfit organization');
 advance('adopted-reopen');
 await open(newer,true);
 await page.waitForFunction(()=>window.closetAuth?.user?.id==='p99-A'&&savedOutfitBoards.length===1&&document.querySelector('#closetCount')?.textContent==='2',null,{timeout:30000});
 assert.deepEqual(await restored(),result);
 assert.equal(errors,0);assert.equal(unexpected,0);assert.equal(dialogs,1);assert.equal(unexpectedDialogs,0);
 await context.close();context=null;
 receipt={older:OLD,adopted:APP,olderManifest:OLD_DIST,adoptedManifest:APP_DIST,engine:'webkit',width,backupVersion:3,
   backupSha256:sha(bytes),originals:originals.map(x=>x.sha),restoredItems:2,restoredOutfits:1,reopen:true,
   syntheticOwnerMatch:true,unexpected:0,dialogs,syntheticAuth:true,syntheticRecognition:true,cloudStub:true,serviceWorkers:false,sameProfileUpgrade:false,signedBackend:false,familyAlpha:'HOLD'};
}catch{
 console.error('A1812_V3_WEBKIT_320_HOLD phase='+stage);
 if(stage.startsWith('adopted-')){
  console.error('A1812_V3_WEBKIT_320_IMPORT_CONFIRMATION state='+confirmation);
  if(page&&!page.isClosed()){
   try{
    const value=(await page.locator('#message').textContent({timeout:1200}))?.trim()||'';
    const known=[
     ['Backup imported atomically. All original photos and outfits were preserved.','committed'],
     ['Import canceled. Your original closet was preserved.','canceled'],
     ['This backup has an original photo without a verification checksum.','missing-original-checksum'],
     ['This backup has conflicting verification checksums','conflicting-original-checksum'],
     ['This backup repeats an original photo','duplicate-original'],
     ['Unsupported outfit organization backup version.','organization-version'],
     ['Restore a version 5 backup to replace organized outfits.','organized-wardrobe'],
     ['Finish saving your photos and outfit changes','busy-cover'],
     ['LEGACY_ATOMIC_OUTFIT_CATEGORY_REVIEW_REQUIRED','outfit-category-review'],
     ['LEGACY_ATOMIC_MISSING_ORIGINAL','missing-original'],
     ['Private wardrobe is locked;','wardrobe-locked']
    ];
    const kind=known.find(([prefix])=>value.startsWith(prefix))?.[1]||(value?'other':'empty');
    console.error('A1812_V3_WEBKIT_320_IMPORT_STATUS state='+kind);
   }catch{console.error('A1812_V3_WEBKIT_320_IMPORT_STATUS state=unavailable');}
  }
 }
 process.exitCode=78;
}finally{
 const outcome=await Promise.allSettled([context?.close(),new Promise((ok,fail)=>server.close(e=>e?fail(e):ok()))]);
 try{await browser?.close();}catch{outcome.push({status:'rejected'});}
 try{
  if(temp){await rm(temp,{recursive:true,force:true});await assert.rejects(lstat(temp),e=>e.code==='ENOENT');}
 }catch{outcome.push({status:'rejected'});}
 if(outcome.some(v=>v.status==='rejected')){
  console.error('A1812_V3_WEBKIT_320_HOLD phase=cleanup');process.exitCode=78;
 }
 if(receipt&&!process.exitCode){
  const result=JSON.stringify({...receipt,cleanup:true});
  console.log('A1812_V3_WEBKIT_320_RESULT '+result);
  console.log('A1812_V3_WEBKIT_320_SHA256 '+sha(result));
 }
}
