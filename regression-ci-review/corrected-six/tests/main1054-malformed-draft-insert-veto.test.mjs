import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
const start=app.indexOf('function persistDraft('),end=app.indexOf('\nfunction ',start+10);
assert.ok(start>=0&&end>start,'Native persistDraft source missing');
const source=app.slice(start,end);
const cases=[
 {name:'absent draft',ok:true},
 {name:'empty draft',state:{id:'draft',batch:[]},ok:true},
 {name:'pending peer',state:{id:'draft',batch:[{id:'peer',image:'different'}]},ok:true},
 ...[null,false,0,'',{}].map(batch=>({name:'invalid batch '+JSON.stringify(batch),state:{id:'draft',batch},error:'CLOSET_CAPTURE_INVALID_PERSISTED_DRAFT'})),
 {name:'missing batch',state:{id:'draft'},error:'CLOSET_CAPTURE_INVALID_PERSISTED_DRAFT'},
 {name:'saved collision',saved:{id:'fresh'},error:'CLOSET_CAPTURE_SAVED_ID_COLLISION'},
 {name:'duplicate source',state:{id:'draft',batch:[{id:'peer',image:'fake-jpeg'}]},error:'CLOSET_CAPTURE_DUPLICATE_SOURCE_IN_OTHER_TAB'}
];
const fresh={id:'fresh',ownerId:'synthetic-owner',image:'fake-jpeg'};
const check=(c,result)=>{
 if(c.ok){
  assert.equal(result.ok,true);
  assert.deepEqual(result.after,{id:'draft',batch:[...(c.state?.batch||[]),fresh]});
 }else{
  assert.equal(result.ok,false);
  assert.equal(result.reason,c.error);
  assert.deepEqual(result.after,c.state,'Refusal must preserve the entire stored record');
 }
 assert.deepEqual(result.saved,c.saved,'Saved wardrobe is immutable');
};
async function mock(c){
 let stored=structuredClone(c.state),saved=structuredClone(c.saved);
 const auth={user:{id:'synthetic-owner'},assertCurrent(){}};
 const db={name:'closet-current-user-synthetic-owner',transaction(){
  let aborted=false,pending;
  const draft={result:structuredClone(stored)},item={result:structuredClone(saved)};
  const tx={objectStore(name){return name==='state'?{get(){return draft},put(v){pending=structuredClone(v);}}:{get(){return item;}}},abort(){aborted=true;tx.onabort?.();}};
  queueMicrotask(()=>{item.onsuccess();draft.onsuccess();if(!aborted){if(pending)stored=pending;tx.oncomplete?.();}});
  return tx;
 }};
 const fn=new Function('window','db','captureOperationEpoch','queued','normalizeClothing','message','failedDraftCaptures','structuredClone',source+'\nreturn persistDraft;')({closetAuth:auth},db,1,cb=>cb(),x=>x,()=>{},new Set(),structuredClone);
 let ok=false,reason;
 try{ok=await fn({required:true,mode:'insert',record:fresh});}catch(e){reason=e.cause?.message||e.message;}
 return {ok,reason,after:stored,saved};
}
for(const c of cases)test('source mock: '+c.name,async()=>check(c,await mock(c)));

if(process.env.NATIVE_DRAFT_BROWSER==='1'){
 const {chromium,webkit}=await import('playwright');
 for(const [name,engine] of Object.entries({chromium,webkit}))test('actual '+name+' IndexedDB malformed-draft refusal',async()=>{
  const browser=await engine.launch({headless:true});
  const page=await browser.newPage();
  await page.route('https://draft-fixture.invalid/**',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Synthetic draft test</title>'}));
  await page.goto('https://draft-fixture.invalid/');
  try{
   for(const c of cases){
    const result=await page.evaluate(async ({c,source,fresh})=>{
     const name='closet-current-user-synthetic-owner';
     const req=indexedDB.open(name,1);
     req.onupgradeneeded=()=>{for(const store of ['state','items'])req.result.createObjectStore(store,{keyPath:'id'});};
     const db=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
     const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);});
     const read=(store,key)=>new Promise((resolve,reject)=>{const r=db.transaction(store).objectStore(store).get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
     const setup=db.transaction(['state','items'],'readwrite'),finished=done(setup);
     setup.objectStore('state').clear();setup.objectStore('items').clear();
     if(c.state!==undefined)setup.objectStore('state').put(c.state);
     if(c.saved!==undefined)setup.objectStore('items').put(c.saved);
     await finished;
     const auth={user:{id:'synthetic-owner'},assertCurrent(){}};
     const fn=new Function('window','db','captureOperationEpoch','queued','normalizeClothing','message','failedDraftCaptures','structuredClone',source+'\nreturn persistDraft;')({closetAuth:auth},db,1,cb=>cb(),x=>x,()=>{},new Set(),structuredClone);
     let ok=false,reason;
     try{ok=await fn({required:true,mode:'insert',record:fresh});}catch(e){reason=e.cause?.message||e.message;}
     const after=await read('state','draft'),saved=await read('items','fresh');
     db.close();
     return {ok,reason,after,saved};
    },{c,source,fresh});
    check(c,result);
   }
   console.log('NATIVE_MALFORMED_DRAFT_INSERT_VETO '+name+' '+cases.length+'/'+cases.length+' PASS');
  }finally{await browser.close();}
 });
}

const readStart=app.indexOf('function readDraftFrom('),readEnd=app.indexOf('\n\n',readStart);
assert.ok(readStart>=0&&readEnd>readStart);
const readSource=app.slice(readStart,readEnd);
const readCases=cases.filter(c=>c.ok||c.error==='CLOSET_CAPTURE_INVALID_PERSISTED_DRAFT');
for(const c of readCases)test('source read: '+c.name,async()=>{
 const req={result:structuredClone(c.state)};
 const db={transaction:()=>({objectStore:()=>({get:()=>{queueMicrotask(()=>req.onsuccess());return req;}})})};
 const read=new Function(readSource+'\nreturn readDraftFrom;')();
 if(c.ok)assert.deepEqual(await read(db),c.state?.batch??[]);
 else await assert.rejects(read(db),/CLOSET_CAPTURE_INVALID_PERSISTED_DRAFT/);
});
if(process.env.NATIVE_DRAFT_BROWSER==='1'){
 const {chromium,webkit}=await import('playwright');
 for(const [name,engine] of Object.entries({chromium,webkit}))test('actual '+name+' IndexedDB malformed-draft read refusal',async()=>{
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage();
   await page.route('https://draft-read-fixture.invalid/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Draft read test</title>'}));
   await page.goto('https://draft-read-fixture.invalid/');
   for(const c of readCases){
    const result=await page.evaluate(async ({c,readSource})=>{
     const req=indexedDB.open('synthetic-draft-read',1);
     req.onupgradeneeded=()=>req.result.createObjectStore('state',{keyPath:'id'});
     const db=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
     const tx=db.transaction('state','readwrite'),store=tx.objectStore('state');
     const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);});
     store.clear();if(c.state!==undefined)store.put(c.state);await done;
     let rows,error;
     try{rows=await new Function(readSource+'\nreturn readDraftFrom;')()(db);}catch(e){error=e.message;}
     const after=await new Promise((resolve,reject)=>{const r=db.transaction('state').objectStore('state').get('draft');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
     db.close();return {rows,error,after};
    },{c,readSource});
    assert.deepEqual(result.after,c.state);
    if(c.ok){assert.equal(result.error,undefined);assert.deepEqual(result.rows,c.state?.batch??[]);}
    else{assert.equal(result.error,'CLOSET_CAPTURE_INVALID_PERSISTED_DRAFT');assert.equal(result.rows,undefined);}
   }
   console.log('NATIVE_MALFORMED_DRAFT_READ_VETO '+name+' '+readCases.length+'/'+readCases.length+' PASS');
  }finally{await browser.close();}
 });
}

const taxonomy=await readFile(new URL('../public/taxonomy.js',import.meta.url),'utf8');
const bootStart=app.indexOf('const closetReady=(async()=>{'),bootEnd=app.indexOf('\n})();',bootStart)+6;
const snapshotStart=app.indexOf('function readStartupWardrobeSnapshot(');
const recoveryStart=snapshotStart>=0?snapshotStart:app.indexOf('function partitionStartupWardrobe(');
assert.ok(bootStart>=0&&bootEnd>bootStart);
const bootSource=(recoveryStart>=0?app.slice(recoveryStart,bootStart):'')+app.slice(bootStart,bootEnd);
const photo='data:image/jpeg;base64,AA==';
const good=(id,extra={})=>({id,name:id,ownerId:'synthetic-owner',image:photo,category:'Tops',itemType:'T-shirt',...extra});
const validSaved=good('saved-valid'),validDraft=good('draft-valid');
const startupCases=[
 ...[null,false,0,'',{}].map(drafts=>({name:'malformed draft container '+JSON.stringify(drafts),saved:[validSaved],drafts,expectedDraft:[],invalid:1})),
 {name:'missing batch in existing draft container',saved:[validSaved],expectedDraft:[],invalid:1},
 {name:'healthy roster',saved:[validSaved],drafts:[validDraft],expectedSaved:['saved-valid'],expectedDraft:['draft-valid'],invalid:0},
 {name:'legacy name and owner absent',saved:[{id:'legacy',image:photo}],drafts:[],expectedSaved:['legacy'],expectedDraft:[],invalid:0},
 {name:'null draft',saved:[validSaved],drafts:[null,validDraft],invalid:1},
 {name:'primitive draft',saved:[validSaved],drafts:[17,validDraft],invalid:1},
 {name:'blank ID draft',saved:[validSaved],drafts:[good(' '),validDraft],invalid:1},
 {name:'invalid image saved',saved:[validSaved,good('damaged',{image:5})],drafts:[validDraft],invalid:1},
 {name:'invalid name saved',saved:[validSaved,good('damaged',{name:{}})],drafts:[validDraft],invalid:1},
 {name:'different owner saved',saved:[validSaved,good('foreign',{ownerId:'other-owner'})],drafts:[validDraft],invalid:1},
 {name:'conflicting ID within drafts',saved:[validSaved],drafts:[validDraft,good('duplicate'),good('duplicate')],invalid:2},
 {name:'conflicting ID across stores',saved:[validSaved,good('duplicate')],drafts:[validDraft,good('duplicate')],invalid:2},
 {name:'all invalid',saved:[good('foreign',{ownerId:'other-owner'})],drafts:[null],expectedSaved:[],expectedDraft:[],invalid:2},
];
const verifyStartup=(c,r)=>{
 assert.deepEqual(r.items.map(x=>x.id),c.expectedSaved??['saved-valid']);
 assert.deepEqual(r.batch.map(x=>x.id),c.expectedDraft??['draft-valid']);
 assert.equal(r.recovery,c.invalid);
 assert.equal(r.open,c.invalid===0);
 assert.equal(r.renders,1);
 assert.equal(r.queued.length,c.invalid?0:r.batch.length);
};
const startupFactory=taxonomy+'\n'+bootSource+'\nreturn closetReady.then(()=>({items,batch,recovery:startupWardrobeRecoveryCount,open:db===connection,renders,queued}));';
async function runStartup(c,connection,readAllFrom,readDraftFrom){
 const code='const invalidDBHandles=new WeakSet();let db,items=[],batch=[],startupWardrobeRecoveryCount=0,renders=0,queued=[];const render=()=>renders++;const queueAutomatic=item=>queued.push(item.id);'+startupFactory;
 const auth={user:{id:'synthetic-owner'},ready:Promise.resolve(),assertCurrent(){}};
 const fn=new Function('window','captureOperationEpoch','connection','openDB','readAllFrom','readDraftFrom','message',code);
 return fn({closetAuth:auth},0,connection,async()=>connection,readAllFrom,readDraftFrom,()=>{});
}
for(const c of startupCases)test('startup roster: '+c.name,async()=>{
 let closes=0;const connection={close(){closes++;},transaction(stores,mode){
  assert.deepEqual(stores,['items','state']);assert.equal(mode,'readonly');
  const tx={objectStore:name=>name==='items'?{getAll:()=>({result:structuredClone(c.saved)})}:{get:()=>({result:structuredClone({id:'draft',batch:c.drafts})})}};
  queueMicrotask(()=>tx.oncomplete());return tx;
 }};
 const readDraft=new Function(readSource+'\nreturn readDraftFrom;')();
 const result=await runStartup(c,connection,async()=>structuredClone(c.saved),()=>{
  const req={result:structuredClone({id:'draft',batch:c.drafts})};
  const db={transaction:()=>({objectStore:()=>({get:()=>{queueMicrotask(()=>req.onsuccess());return req;}})})};
  return readDraft(db);
 });
 verifyStartup(c,result);assert.equal(closes,c.invalid?1:0);
});
if(process.env.NATIVE_DRAFT_BROWSER==='1'){
 const {chromium,webkit}=await import('playwright');
 for(const [name,engine] of Object.entries({chromium,webkit}))test('actual '+name+' startup mixed-roster recovery',async()=>{
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage();
   await page.route('https://startup-recovery.invalid/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Startup recovery fixture</title>'}));
   await page.goto('https://startup-recovery.invalid/');
   for(const c of startupCases){
    const result=await page.evaluate(async ({c,taxonomy,bootSource,readSource})=>{
     const req=indexedDB.open('closet-current-user-synthetic-owner',1);
     req.onupgradeneeded=()=>{req.result.createObjectStore('items',{keyPath:'id'});req.result.createObjectStore('state',{keyPath:'id'});};
     const connection=await new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
     const setup=connection.transaction(['items','state'],'readwrite');
     const done=new Promise((resolve,reject)=>{setup.oncomplete=resolve;setup.onabort=setup.onerror=()=>reject(setup.error);});
     setup.objectStore('items').clear();setup.objectStore('state').clear();
     for(const row of c.saved)setup.objectStore('items').put(row);
     setup.objectStore('state').put({id:'draft',batch:c.drafts});await done;
     const read=(db,store,key)=>new Promise((resolve,reject)=>{const s=db.transaction(store).objectStore(store),r=key?s.get(key):s.getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
     const all=db=>read(db,'items'),rawDraft=db=>read(db,'state','draft');
     const draft=new Function(readSource+'\nreturn readDraftFrom;')();
     const before={items:await all(connection),draft:await rawDraft(connection)};
     const auth={user:{id:'synthetic-owner'},ready:Promise.resolve(),assertCurrent(){}};
     const code='const invalidDBHandles=new WeakSet();let db,items=[],batch=[],startupWardrobeRecoveryCount=0,renders=0,queued=[];const render=()=>renders++;const queueAutomatic=item=>queued.push(item.id);'+taxonomy+'\n'+bootSource+'\nreturn closetReady.then(()=>({items,batch,recovery:startupWardrobeRecoveryCount,open:db===connection,renders,queued}));';
     const result=await new Function('window','captureOperationEpoch','connection','openDB','readAllFrom','readDraftFrom','message',code)({closetAuth:auth},0,connection,async()=>connection,all,draft,()=>{});
     connection.close();
     const again=indexedDB.open('closet-current-user-synthetic-owner',1);
     const inspect=await new Promise((resolve,reject)=>{again.onsuccess=()=>resolve(again.result);again.onerror=()=>reject(again.error);});
     const after={items:await all(inspect),draft:await rawDraft(inspect)};inspect.close();
     return {result,before,after};
    },{c,taxonomy,bootSource,readSource});
    verifyStartup(c,result.result);assert.deepEqual(result.after,result.before);
   }
   console.log('NATIVE_STARTUP_WARDROBE_RECOVERY '+name+' '+startupCases.length+'/'+startupCases.length+' PASS');
  }finally{await browser.close();}
 });
}

test('startup atomic snapshot: concurrent draft-to-saved transfer never vanishes',async()=>{
 const c={saved:[],drafts:[validDraft],expectedSaved:[],expectedDraft:['draft-valid'],invalid:0};
 let snapshotCount=0;
 const connection={close(){},transaction(stores,mode){
  assert.deepEqual(stores,['items','state']);assert.equal(mode,'readonly');snapshotCount++;
  const tx={objectStore:name=>name==='items'?{getAll:()=>({result:[]})}:{get:()=>({result:{id:'draft',batch:[structuredClone(validDraft)]}})}};
  queueMicrotask(()=>tx.oncomplete());return tx;
 }};
 // Simulate the other tab committing between the two old independent reads.
 const result=await runStartup(c,connection,async()=>[],async()=>[]);
 verifyStartup(c,result);assert.equal(snapshotCount,1);
});
if(process.env.NATIVE_DRAFT_BROWSER==='1'){
 const {chromium,webkit}=await import('playwright');
 for(const [name,engine] of Object.entries({chromium,webkit}))test('actual '+name+' atomic startup snapshot during cross-tab save',async()=>{
  const browser=await engine.launch({headless:true});
  try{
   const page=await browser.newPage();
   await page.route('https://startup-atomic.invalid/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Atomic startup fixture</title>'}));
   await page.goto('https://startup-atomic.invalid/');
   const result=await page.evaluate(async ({taxonomy,bootSource,validDraft})=>{
    const dbName='closet-current-user-synthetic-owner';
    const connect=()=>new Promise((resolve,reject)=>{
     const r=indexedDB.open(dbName,1);
     r.onupgradeneeded=()=>{r.result.createObjectStore('items',{keyPath:'id'});r.result.createObjectStore('state',{keyPath:'id'});};
     r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
    });
    const connection=await connect(),writer=await connect();
    const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);});
    const setup=writer.transaction(['items','state'],'readwrite'),setupDone=done(setup);
    setup.objectStore('state').put({id:'draft',batch:[validDraft]});await setupDone;
    const read=(db,store,key)=>new Promise((resolve,reject)=>{const s=db.transaction(store).objectStore(store),r=key?s.get(key):s.getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    let transfer,atomicReads=0;
    const commit=()=>{if(!transfer){
     const tx=writer.transaction(['items','state'],'readwrite');transfer=done(tx);
     tx.objectStore('items').put(validDraft);tx.objectStore('state').put({id:'draft',batch:[]});
    }return transfer;};
    const wrapper={close:()=>connection.close(),transaction(stores,mode){
     const tx=connection.transaction(stores,mode);atomicReads++;commit();return tx;
    }};
    const oldRead=async()=>{const rows=await read(connection,'items');await commit();return rows;};
    const oldDraft=async()=>(await read(connection,'state','draft')).batch;
    const auth={user:{id:'synthetic-owner'},ready:Promise.resolve(),assertCurrent(){}};
    const code='const invalidDBHandles=new WeakSet();let db,items=[],batch=[],startupWardrobeRecoveryCount=0,renders=0,queued=[];const render=()=>renders++;const queueAutomatic=item=>queued.push(item.id);'+taxonomy+'\n'+bootSource+'\nreturn closetReady.then(()=>({items,batch,recovery:startupWardrobeRecoveryCount,open:db===connection,renders,queued}));';
    const result=await new Function('window','captureOperationEpoch','connection','openDB','readAllFrom','readDraftFrom','message',code)({closetAuth:auth},0,wrapper,async()=>wrapper,oldRead,oldDraft,()=>{});
    await commit();
    const durable={items:await read(writer,'items'),batch:(await read(writer,'state','draft')).batch};
    connection.close();writer.close();return {result,durable,atomicReads};
   },{taxonomy,bootSource,validDraft});
   verifyStartup({expectedSaved:[],expectedDraft:['draft-valid'],invalid:0},result.result);
   assert.equal(result.atomicReads,1);assert.deepEqual(result.durable,{items:[validDraft],batch:[]});
   console.log('NATIVE_STARTUP_ATOMIC_SNAPSHOT '+name+' PASS');
  }finally{await browser.close();}
 });
}
