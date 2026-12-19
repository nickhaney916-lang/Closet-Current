/** App-specific, fifth-case-only witness. No provisioner or auth shim. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const ownerPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const outfitId='de71dc8e-d84a-47a8-9232-126857edc35c';
const collectionId='a7d66918-15a9-439c-afe8-c540d98e1709';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

export function makeFixture(owner, originals){
 assert.match(owner,ownerPattern);
 assert.equal(originals.length,2);
 const items=originals.map((b,index)=>{
  assert(b instanceof Uint8Array);
  const bytes=Buffer.from(b);
  assert(bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217);
  const id='fifth-fixture-'+(index===0?'top':'bottom');
  const image='data:image/jpeg;base64,'+bytes.toString('base64');
  return {id,ownerId:owner,category:index===0?'Tops':'Bottoms',itemType:index===0?'T-shirt':'Jeans',
   name:'Synthetic rollback garment '+(index+1),color:index===0?'Blue':'Gray',notes:'',
   image,sourceSHA256:sha(bytes),sourceHashVerified:true,originalPhoto:{image,sha256:sha(bytes),ownerId:owner}};
 });
 assert.notEqual(items[0].sourceSHA256,items[1].sourceSHA256);
 const slots={top:items[0].id,bottom:items[1].id};
 const current={name:'Synthetic rollback outfit',slots};
 return {format:'closet-current',version:5,ownerId:owner,items,looks:[],
  outfitBoard:{current,saved:[{...current,savedOutfitId:outfitId,savedOutfitOwnerId:owner}],
   organization:{version:1,favoriteGarmentIds:[items[0].id],favoriteOutfitIds:[outfitId],
    collections:[{id:collectionId,name:'Synthetic rollback collection',garmentIds:items.map(x=>x.id),outfitIds:[outfitId]}]}}};
}

// Runs in the application's page with the real native DB and exact signed owner.
// It observes native writes; the only intentional failure is the selected view refresh.
export function armWitness({owner, ids, outfitId, probe}){
 const handle=db;
 if(!handle||handle.name!=='closet-current-user-'+owner||window.closetAuth?.user?.id!==owner||
    typeof mission3ReloadOwnerCloudView!=='function')throw Error('fixture owner not ready');
 if(window.__ccFifthWitness)throw Error('fixture witness already installed');
 const witness={matchingCommits:0, matchingAborts:0, faults:0, commitsAtFault:0, locked:false,
  oldCloseCalls:0, postLockWrites:0, successTextSeen:false, preconditionInvalid:false};
 const nativeTx=IDBDatabase.prototype.transaction,nativePut=IDBObjectStore.prototype.put,
  nativeClose=IDBDatabase.prototype.close,refresh=mission3ReloadOwnerCloudView;
 const tracked=new WeakMap();
 window.addEventListener('closet:session-locked',()=>{witness.locked=true;},{capture:true,once:true});
 const status=document.querySelector('#message');
 if(!status)throw Error('import status unavailable');
 const inspect=text=>{if(/backup imported atomically/i.test(text||''))witness.successTextSeen=true;};
 const statusObserver=new MutationObserver(records=>{
  for(const record of records){
   inspect(record.oldValue);
   for(const node of [...record.addedNodes,...record.removedNodes])inspect(node.textContent);
  }
  inspect(status.textContent);
 });
 statusObserver.observe(status,{childList:true,subtree:true,characterData:true,characterDataOldValue:true});
 const matches=record=>record.board&&ids.every(id=>record.garments.has(id))&&record.garments.size===ids.length;
 IDBDatabase.prototype.transaction=function(stores,mode,...args){
  if(this===handle&&witness.locked&&(mode==='readwrite'||mode==='versionchange'))witness.postLockWrites++;
  const tx=nativeTx.call(this,stores,mode,...args);
  if(this===handle&&mode==='readwrite'&&Array.isArray(stores)&&stores.length===2&&stores.includes('items')&&stores.includes('state')){
   const record={board:false,garments:new Set()};
   tracked.set(tx,record);
   tx.addEventListener('complete',()=>{if(matches(record))witness.matchingCommits++;},{once:true});
   tx.addEventListener('abort',()=>{if(matches(record))witness.matchingAborts++;},{once:true});
  }
  return tx;
 };
 IDBObjectStore.prototype.put=function(value,...args){
  const request=nativePut.call(this,value,...args);
  const record=tracked.get(this.transaction);
  if(record){
   if(this.name==='items'&&ids.includes(value?.id))record.garments.add(value.id);
   if(this.name==='state'&&value?.id==='outfit-board'&&value.saved?.some(x=>x.savedOutfitId===outfitId))
    record.board=true;
  }
  return request;
 };
 IDBDatabase.prototype.close=function(...args){
  if(this===handle)witness.oldCloseCalls++;
  return nativeClose.apply(this,args);
 };
 mission3ReloadOwnerCloudView=async function(lease, opts){
  // Other app/cloud refreshes still delegate to the real helper. The selected
  // invocation must have the private restore lease, disabled draft queuing,
  // and an independently observed matching native commit.
  if(lease?.ownerDB===handle&&opts?.queueUnreviewed===false&&witness.matchingCommits===1&&!witness.faults){
   const stack=new Error().stack||'';
   if(!stack.replace(/(\/app\.js)\?[^\s:)]+:/g,'$1:').includes(probe)){
    witness.preconditionInvalid=true;
    return refresh.call(this,lease,opts);
   }
   witness.commitsAtFault=witness.matchingCommits;
   witness.faults++;
   throw Error('Synthetic selected postcommit view refresh failure');
  }
  return refresh.call(this,lease,opts);
 };
 window.__ccFifthWitness=()=>{
  let oldHandleRejectsReads=false;
  try{const tx=nativeTx.call(handle,'items','readonly');tx.abort();}
  catch(e){oldHandleRejectsReads=e?.name==='InvalidStateError';}
  return {...witness,oldHandleRejectsReads,dbCleared:db===null,
   principalCleared:window.closetAuth?.user===null, shellHidden:document.querySelector('#appShell')?.hidden===true,
   recoveryVisible:document.querySelector('#authGate')?.hidden===false,
   recoveryMessage:document.querySelector('#authStatus')?.textContent?.includes('A backup committed on this device but requires verification.')===true};
 };
}

export async function snapshot(){
 if(!db)throw Error('private wardrobe unavailable');
 const {items,board}=await new Promise((resolve,reject)=>{
  const tx=db.transaction(['items','state'],'readonly');
  const a=tx.objectStore('items').getAll(), b=tx.objectStore('state').get('outfit-board');
  tx.addEventListener('complete',()=>resolve({items:a.result,board:b.result}),{once:true});
  tx.addEventListener('abort',()=>reject(Error('readback aborted')),{once:true});
 });
 const photo=await Promise.all(items.map(async row=>{
  const raw=row.originalPhoto?.image;
  if(typeof raw!=='string'||!raw.startsWith('data:image/jpeg;base64,'))throw Error('original JPEG missing');
  const bytes=Uint8Array.from(atob(raw.slice('data:image/jpeg;base64,'.length)),c=>c.charCodeAt(0));
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))]
   .map(x=>x.toString(16).padStart(2,'0')).join('');
  return {id:row.id,owner:row.ownerId,originalOwner:row.originalPhoto.ownerId,hash,claimed:row.originalPhoto.sha256};
 }));
 return {owner:window.closetAuth?.user?.id,photos:photo.sort((a,b)=>a.id.localeCompare(b.id)),
  organization:board?.organization??null,
  saved:(board?.saved??[]).map(o=>({id:o.savedOutfitId,owner:o.savedOutfitOwnerId,slots:o.slots,name:o.name}))};
}

export async function verifyCase({page,width,origin,owner,credentials,images,importPoint,assertActualRenderer}){
 assert([320,390,430].includes(width));
 assert.match(owner,ownerPattern);
 assert.match(importPoint,/^\/app\.js:\d+:/);
 await page.goto(origin+'/index.html',{waitUntil:'domcontentloaded'});
 await assertActualRenderer();
 await page.locator('#authEmail').fill(credentials.email);
 await page.locator('#authPassword').fill(credentials.password);
 await page.locator('#authSubmit').click();
 const ready=async()=>page.waitForFunction(id=>window.closetAuth?.user?.id===id&&
  db?.name==='closet-current-user-'+id&&!document.querySelector('#appShell')?.hidden,owner,{timeout:30000});
 await ready();
 const fixture=makeFixture(owner,await Promise.all(images.map(path=>readFile(path))));
 const initial=await page.evaluate(snapshot);
 assert.deepEqual(initial.photos,[]);
 assert.deepEqual(initial.saved,[]);
 assert.equal(initial.organization,null);
 const expected=fixture.items.map(item=>({id:item.id,owner,originalOwner:owner,
  hash:item.sourceSHA256,claimed:item.sourceSHA256})).sort((a,b)=>a.id.localeCompare(b.id));
 const saved=fixture.outfitBoard.saved[0];
 await page.locator('nav.main-nav button.tab[data-view="closet"]').click();
 await page.locator('details.closet-backup summary').click();
 await page.evaluate(armWitness,{owner,ids:fixture.items.map(x=>x.id),outfitId:saved.savedOutfitId,probe:importPoint});
 let confirmations=0,unexpected=0;
 page.on('dialog',async dialog=>{
  if(dialog.type()==='confirm'&&/2 clothes,.*1 outfits/.test(dialog.message())){confirmations++;await dialog.accept();}
  else{unexpected++;await dialog.dismiss();}
 });
 await page.locator('#import').setInputFiles({name:'fifth-synthetic-v5.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
 await page.waitForFunction(()=>document.querySelector('#authStatus')?.textContent?.includes('A backup committed on this device but requires verification.')===true,null,{timeout:25000});
 const receipt=await page.evaluate(()=>window.__ccFifthWitness());
 assert.deepEqual(receipt,{matchingCommits:1,matchingAborts:0,faults:1,commitsAtFault:1,locked:true,
  oldCloseCalls:1,postLockWrites:0,successTextSeen:false,preconditionInvalid:false,oldHandleRejectsReads:true,
  dbCleared:true,principalCleared:true,shellHidden:true,recoveryVisible:true,recoveryMessage:true});
 assert.equal(confirmations,1);
 assert.equal(unexpected,0);
 await page.reload({waitUntil:'domcontentloaded'});
 await assertActualRenderer();
 await ready();
 const reopened=await page.evaluate(snapshot);
 assert.deepEqual(reopened,{owner,photos:expected,organization:fixture.outfitBoard.organization,
  saved:[{id:saved.savedOutfitId,owner,slots:saved.slots,name:saved.name}]});
 return {width,commits:1,refreshFaults:1,closedHandle:true,lockedWriteAttempts:0,originalJpegs:2,
  signedOwnerReload:true,organizationMatch:true};
}
