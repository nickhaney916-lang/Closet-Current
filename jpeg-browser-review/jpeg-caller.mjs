// Test-only harness for ordinary damaged files on a disposable signed account.
// No modified application assets or simulated app-level Auth/Cloud modules.
import assert from 'node:assert/strict';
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

export async function verifyJpegRejections({page,width,origin,owner,credentials,assertActualRenderer}){
 assert([320,390,430].includes(width));
 const baseline=await readFile(new URL('baseline.jpg',import.meta.url));
 const malformed=Object.fromEntries(await Promise.all(cases.map(async name=>[name,await readFile(new URL(name+'.jpg',import.meta.url))])));
 await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
 await assertActualRenderer();
 await page.locator('#authEmail').fill(credentials.email);
 await page.locator('#authPassword').fill(credentials.password);
 await page.locator('#authSubmit').click();
 await page.waitForFunction(id=>window.closetAuth?.user?.id===id&&db?.name==='closet-current-user-'+id&&
  !document.querySelector('#appShell')?.hidden,idArg(owner),{timeout:30000});
 assert.deepEqual((await page.evaluate(stores)).items,[]);
 const control=fixtureRow(owner,baseline);
 await page.evaluate(fixturePut,{row:control,owner});
 await page.locator('nav.main-nav button.tab[data-view="closet"]').click();
 await page.locator('details.closet-backup summary').click();
 let dialogs=0,downloads=0;
 page.on('dialog',async d=>{dialogs++;await d.dismiss();});
 page.on('download',async d=>{downloads++;await d.cancel().catch(()=>{});});
 const before=await page.evaluate(stores);
 assert.equal(before.items.length,1);
 assert.equal(before.items[0].originalPhoto.image,control.originalPhoto.image);
 const evidence={};
 for(const name of cases){
  const incoming=fixtureRow(owner,malformed[name],'jpeg-malformed-import');
  await page.evaluate(()=>{document.querySelector('#message').textContent='';});
  await page.locator('#import').setInputFiles({name:name+'.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(asBackup(owner,incoming)))});
  await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.trim()==='LEGACY_ATOMIC_INVALID_JPEG_BYTES'&&
   !document.querySelector('#import')?.disabled,null,{timeout:18000});
  assert.deepEqual(await page.evaluate(stores),before);
  assert.equal(dialogs,0);
  assert.equal(downloads,0);
  evidence[name]=true;
 }
 // Insert a damaged synthetic original only into this disposable fixture DB
 // so the actual exporter must read and reject it. No product write is patched.
 const broken=fixtureRow(owner,malformed['forged-eoi'],control.id);
 await page.evaluate(fixturePut,{row:broken,owner});
 const beforeExport=await page.evaluate(stores);
 assert.equal(beforeExport.items[0].originalPhoto.sha256,broken.originalPhoto.sha256);
 assert.equal(beforeExport.items[0].originalPhoto.image,broken.originalPhoto.image);
 await page.evaluate(()=>{document.querySelector('#message').textContent='';});
 await page.locator('#export').click();
 await page.waitForFunction(()=>document.querySelector('#message')?.textContent?.includes('M3_EXPORT_INVALID_JPEG_BYTES')===true&&
  !document.querySelector('#export')?.disabled,null,{timeout:18000});
 assert.equal(downloads,0);
 assert.deepEqual(await page.evaluate(stores),beforeExport);
 await page.evaluate(fixturePut,{row:control,owner});
 assert.deepEqual(await page.evaluate(stores),before);
 return {width,cases:{...evidence,'import-unchanged':true,'export-rejected':true},downloads:0,fixtureRestored:true};
}
const idArg=owner=>owner;
