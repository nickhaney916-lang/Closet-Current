// Test-only harness for ordinary damaged files on a disposable signed account.
// No modified application assets or simulated app-level Auth/Cloud modules.
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const cases=['truncated-entropy','forged-eoi'];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const ownerPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function fixtureRow(owner,bytes,id='jpeg-fixture-control'){
 assert.match(owner,ownerPattern);
 const source=Buffer.from(bytes);
 assert(source[0]===255&&source[1]===216);
 const image='data:image/jpeg;base64,'+source.toString('base64');
 const sha256=hash(source);
 return {id,ownerId:owner,name:'Synthetic JPEG fixture',category:'Tops',itemType:'T-shirt',color:'Blue',notes:'',
  image,sourceHashVerified:true,sourceSHA256:sha256,originalPhoto:{ownerId:owner,image,sha256}};
}
export const asBackup=(owner,row)=>({format:'closet-current',version:3,ownerId:owner,items:[row],looks:[]});

async function stores(){
 if(!db||window.closetAuth?.user?.id===undefined)throw Error('fixture owner not ready');
 const names=Array.from(db.objectStoreNames);
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(names,'readonly');
  const reads=names.map(name=>tx.objectStore(name).getAll());
  tx.oncomplete=()=>resolve(Object.fromEntries(names.map((name,index)=>[name,reads[index].result])));
  tx.onabort=()=>reject(Error('fixture state read aborted'));
 });
}
// Report only fixed categories. Never emit private rows, values, or store names.
export function stateDifferences(before,after,dialogs,downloads){
 const flags=[];
 if(!isDeepStrictEqual(Object.keys(before),Object.keys(after)))flags.push('STORE_LIST');
 for(const key of ['items','state']){
  if(!isDeepStrictEqual(before[key],after[key]))flags.push(key.toUpperCase());
 }
 const known=new Set(['items','state']);
 if([...new Set([...Object.keys(before),...Object.keys(after)])].some(key=>!known.has(key)&&
  !isDeepStrictEqual(before[key],after[key])))flags.push('OTHER_STORE');
 if(dialogs!==0)flags.push('DIALOG');
 if(downloads!==0)flags.push('DOWNLOAD');
 return flags;
}

async function expectUnchanged(page,before,{dialogs,downloads},prefix,mark){
 mark(prefix+'_SNAPSHOT_READ');
 const after=await page.evaluate(stores);
 mark(prefix+'_COMPARE');
 const observed=stateDifferences(before,after,dialogs(),downloads());
 if(observed.length){
  mark(prefix+'_CHANGED_'+observed.join('_'));
  throw Error('JPEG witness did not preserve the full expected state');
 }
}

async function fixturePut({row,owner}){
 if(!db||db.name!=='closet-current-user-'+owner||window.closetAuth?.user?.id!==owner)
  throw Error('fixture owner identity mismatch');
 const value=normalizeClothing(row);
 if(value.image!==row.image||value.originalPhoto?.image!==row.originalPhoto.image||
    value.originalPhoto?.sha256!==row.originalPhoto.sha256)
  throw Error('fixture normalizer changed bytes or digest');
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('items','readwrite');
  tx.objectStore('items').put(value);
  tx.oncomplete=()=>resolve();
  tx.onabort=()=>reject(Error('fixture preparation aborted'));
 });
}

// Await the normal app's first backup check before placing any fixture rows.
export async function settledStartup(page,owner,mark){
 mark('STARTUP_SETTLED');
 await page.waitForFunction(id=>{
  const status=document.querySelector('#cloudStatus');
  return window.closetAuth?.user?.id===id&&db?.name==='closet-current-user-'+id&&
   document.querySelector('#appShell')?.hidden===false&&status?.hidden===false&&
   ['Cloud backup up to date','Your closet will back up automatically'].includes(status.textContent?.trim());
 },owner,{timeout:20000});
 // The known status follows the initial private sync check. Drain queued local writes too.
 await page.evaluate(async()=>{await writes;});
 mark('STARTUP_EMPTY');
 const empty=await page.evaluate(stores);
 assert.deepEqual(empty.items,[]);
}

export async function noImportControl(page,before,events,mark){
 // Observe a bounded comparison interval with no file selection or app actions.
 await expectUnchanged(page,before,events,'CONTROL',mark);
 await new Promise(resolve=>setTimeout(resolve,750));
 await expectUnchanged(page,before,events,'CONTROL',mark);
}

export async function verifyJpegRejections({page,width,origin,owner,credentials,assertActualRenderer,mark}){
 assert([320,390,430].includes(width));
 const baseline=await readFile(new URL('baseline.jpg',import.meta.url));
 const malformed=Object.fromEntries(await Promise.all(cases.map(async name=>[name,await readFile(new URL(name+'.jpg',import.meta.url))])));
 mark('PAGE_LOAD');
 await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
 mark('SANDBOX');
 await assertActualRenderer();
 mark('SIGNED_LOGIN');
 await page.locator('#authEmail').fill(credentials.email);
 await page.locator('#authPassword').fill(credentials.password);
 await page.locator('#authSubmit').click();
 await page.waitForFunction(id=>window.closetAuth?.user?.id===id&&db?.name==='closet-current-user-'+id&&
  !document.querySelector('#appShell')?.hidden,idArg(owner),{timeout:30000});
 mark('FRESH_OWNER');
 assert.deepEqual((await page.evaluate(stores)).items,[]);
 await settledStartup(page,owner,mark);
 const control=fixtureRow(owner,baseline);
 mark('CONTROL_FIXTURE');
 await page.evaluate(fixturePut,{row:control,owner});
 mark('BACKUP_CONTROLS');
 await page.locator('nav.main-nav button.tab[data-view="closet"]').click();
 await page.locator('details.closet-backup summary').click();
 let dialogs=0,downloads=0;
 page.on('dialog',async d=>{dialogs++;await d.dismiss();});
 page.on('download',async d=>{downloads++;await d.cancel().catch(()=>{});});
 mark('CONTROL_SNAPSHOT');
 const before=await page.evaluate(stores);
 assert.equal(before.items.length,1);
 assert.equal(before.items[0].originalPhoto.image,control.originalPhoto.image);
 const evidence={};
 const observedEvents={dialogs:()=>dialogs,downloads:()=>downloads};
 await noImportControl(page,before,observedEvents,mark);
 for(const name of cases){
  const prefix=name==='truncated-entropy'?'TRUNCATED':'EARLY_END';
  mark(prefix+'_SELECT');
  const incoming=fixtureRow(owner,malformed[name],'jpeg-malformed-import');
  await page.evaluate(()=>{document.querySelector('#message').textContent='';});
  await page.locator('#import').setInputFiles({name:name+'.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(asBackup(owner,incoming)))});
  mark(prefix+'_REJECTION');
  await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.trim()&&
   !document.querySelector('#import')?.disabled,null,{timeout:18000});
  const importMessage=(await page.locator('#message').textContent())?.trim();
  if(importMessage!=='LEGACY_ATOMIC_INVALID_JPEG_BYTES'){
   if(importMessage?.match(/^LEGACY_ATOMIC_[A-Z_]+$/)){
    const publicLabels={
     LEGACY_ATOMIC_INVALID_JPEG:'BAD_ENCODING',LEGACY_ATOMIC_JPEG_SHA_MISMATCH:'WRONG_HASH',
     LEGACY_ATOMIC_INVALID_BACKUP:'BACKUP_SHAPE',LEGACY_ATOMIC_INVALID_GARMENT:'GARMENT_SHAPE',
     LEGACY_ATOMIC_SIGNED_OWNER_REQUIRED:'OWNER_REQUIRED'
    };
    mark(prefix+'_'+(publicLabels[importMessage]||'OTHER'));
   }else if(dialogs)mark(prefix+'_UNEXPECTED_CONFIRM');
   else mark(prefix+'_OTHER');
   throw Error('import did not report canonical JPEG rejection');
  }
  await expectUnchanged(page,before,observedEvents,prefix,mark);
  evidence[name]=true;
 }
 // Insert a damaged synthetic original only into this disposable fixture DB
 // so the actual exporter must read and reject it. No product write is patched.
 mark('EXPORT_ORIGINAL_FIXTURE');
 const damaged=fixtureRow(owner,malformed['forged-eoi'],control.id);
 // Keep the display JPEG valid so the original-file check is isolated.
 const broken={...control,sourceSHA256:damaged.sourceSHA256,originalPhoto:damaged.originalPhoto};
 await page.evaluate(fixturePut,{row:broken,owner});
 const beforeExport=await page.evaluate(stores);
 assert.equal(beforeExport.items[0].originalPhoto.sha256,broken.originalPhoto.sha256);
 assert.equal(beforeExport.items[0].originalPhoto.image,broken.originalPhoto.image);
 await page.evaluate(()=>{document.querySelector('#message').textContent='';});
 mark('EXPORT_INVOKE');
 await page.locator('#export').click();
 mark('EXPORT_REJECTION');
 await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.trim()&&
  !document.querySelector('#export')?.disabled,null,{timeout:18000});
 const exportMessage=(await page.locator('#message').textContent())?.trim()||'';
 if(!exportMessage.includes('M3_EXPORT_INVALID_JPEG_BYTES')){
  mark(downloads?'EXPORT_UNEXPECTED_DOWNLOAD':exportMessage.includes('M3_EXPORT_PHOTO_SHA_MISMATCH')?
   'EXPORT_WRONG_HASH':exportMessage.includes('Wardrobe recovery required')?'EXPORT_WARDROBE_GUARD':'EXPORT_OTHER');
  throw Error('export did not report canonical JPEG rejection');
 }
 await expectUnchanged(page,beforeExport,observedEvents,'EXPORT',mark);
 mark('FIXTURE_RESTORATION');
 await page.evaluate(fixturePut,{row:control,owner});
 await expectUnchanged(page,before,observedEvents,'RESTORED',mark);
 return {width,cases:{...evidence,'import-unchanged':true,'export-rejected':true},downloads:0,fixtureRestored:true};
}
const idArg=owner=>owner;
