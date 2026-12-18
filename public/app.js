'use strict';
const $=id=>document.getElementById(id), categories=['Uncategorized','Tops','Bottoms','Dresses','Outerwear','Shoes','Accessories'];
const recognitionAssetVersion=new URL(document.currentScript?.src||location.href).searchParams.get('v')||'';
// P167 INTEGRATION BRANCH ONLY, unmerged and undeployed: exercise normal app
// camera + gallery source fidelity with no query flags on this isolated build.
// Release HOLD #255 remains absolute, no production or staging writes.
const nativeCanonical167Active=true;
// MAIN1054: research-only and never auto-run/save FashionCLIP or FashionSigLIP.
const mission4Dual82Active=new URLSearchParams(location.search).get('mission4Dual82')==='research';
const captureProof01Active=nativeCanonical167Active||
 new URLSearchParams(location.search).get('captureProof01')==='after';
const mobileCameraToCloset75Active=new URLSearchParams(location.search).get('cameraCloset75')==='after';
// Research only: loaded dynamically from full repository host, outside production dist.
const captureProof01Module=()=>nativeCanonical167Active
 ?import('./native-canonical-photo-source-167.mjs')
 :import('../research/capture-proof-01/source-proof.mjs');
function captureProofOwner(){
 const owner=window.closetAuth?.user?.id;
 return typeof owner==='string'&&db?.name==='closet-current-user-'+owner?owner:null;
}
async function captureProofFromJPEG(image,dimensions,owner){
 if(!owner||captureProofOwner()!==owner)throw Error('Camera session owner changed');
 const mod=await captureProof01Module();
 const proof=await mod.captureCanonicalJPEG(image,dimensions);
 if(!await mod.verifyStoredCanonical(proof)||captureProofOwner()!==owner)
  throw Error('Original JPEG verification or account check failed');
 return proof;
}
async function captureProofFromFile(file,owner,shouldContinue){
 if(!owner||captureProofOwner()!==owner)throw Error('Import account changed');
 const mod=await captureProof01Module();
 const proof=await mod.importCanonicalPhoto(file,{shouldContinue});
 if(!await mod.verifyStoredCanonical(proof)||captureProofOwner()!==owner)
  throw Error('Imported original JPEG verification or account check failed');
 return proof;
}
// INDEX-04 research-only: absent by default; no deploy or ordinary scanner change.
const index04ResearchActive=new URLSearchParams(location.search).get('index04')==='after';
// PHOTO120: deliberate, multi-flag opt-in, only on an isolated research host.
// Original JPEG capture and the safety-first INDEX04 review gate are mandatory.
// No change to the normal application's Adjust / save flow without ALL flags.
const reviewedSave120Active=nativeCanonical167Active||
 (new URLSearchParams(location.search).get('reviewedSave120')==='research'&&
 captureProof01Active&&index04ResearchActive);
// PHOTO122: newly human-confirmed camera originals → existing owner Style tab.
// No new outfit generator, photo store, 3D claims, or non-research behavior.
const reviewedStyle122Active=reviewedSave120Active&&
 new URLSearchParams(location.search).get('reviewedStyle122')==='research'&&
 new URLSearchParams(location.search).get('styleOwned03')==='research'&&
 new URLSearchParams(location.search).get('nativeLossless04')==='research'&&
 new URLSearchParams(location.search).get('nativeIndex07')==='research';
// PHOTO123: explicit additional gate for a reviewed original reopened from
// My Closet after a browser reload. No session-capture ID needed after reload;
// a fresh owner-bound persisted source + category/color integrity check is.
const reviewedCloset123Active=reviewedStyle122Active&&
 new URLSearchParams(location.search).get('reviewedCloset123')==='research';
// PHOTO124: separately proven SHA-256 of P119 owner-reviewed cutout bytes,
// only for source-honest, photo-only styling of one human-confirmed instance.
const reviewedCutout124Active=reviewedCloset123Active&&
 new URLSearchParams(location.search).get('reviewedCutout124')==='research';
let saving=false;const sessionCapturedIds=new Set(),failedDraftCaptures=new Set();
let localWorker,localReady=false,localBatch=false,localLoadPromise=null,recognitionUnavailable=false;const automaticQueue=[];let automaticRunning=false;const localJobs=new Map(),localPending=new Set();
const recognitionState={phase:'idle',percent:null,activeId:null};
let writes=Promise.resolve();
function queued(work){
 // Queue ownership is established at ENQUEUE time, not after awaiting an
 // earlier operation or cloud revision. An old signed owner may never dirty
 // the next owner's cloud marker or refresh their wardrobe index.
 const auth=window.closetAuth,owner=auth?.user?.id,ownerDB=db,epoch=captureOperationEpoch;
 const current=()=>!!owner&&window.closetAuth===auth&&auth.user?.id===owner&&
  db===ownerDB&&ownerDB?.name==='closet-current-user-'+owner&&
  epoch===captureOperationEpoch&&!invalidDBHandles.has(ownerDB);
 const assertQueueLease=()=>{
  auth?.assertCurrent?.();
  if(!current())throw Error('Private wardrobe write cancelled: account session changed');
 };
 const result=writes.then(async()=>{
  assertQueueLease();
  await window.closetCloud?.beforeWrite(ownerDB);
  assertQueueLease();
  const value=await work();
  assertQueueLease();
  return value;
 });
 writes=result.catch(()=>{});
 // Rejected writes and delayed successful finalizers must NOT update a
 // different owner's warning, cloud dirty indicator, or local outfit index.
 result.catch(error=>{
  if(current()&&(error?.name==='QuotaExceededError'||error?.cause?.name==='QuotaExceededError'))
   message('Browser storage is full. Your existing closet and saved outfits remain in place. Free space and try again.');
 });
 result.then(()=>{if(current())window.closetCloud?.changed();}).catch(()=>{});
 result.then(()=>{if(current())window.closetIndex02?.refresh();}).catch(()=>{});
 return result;
}
let startupWardrobeRecoveryCount=0;
let db,items=[],batch=[],stream,timer,busy=false,lastPixels=null,lastSaved=null,stable=0,lastCapture=0,session=0,audio,cadence;
// STORAGE136: all saved records remain available to search, outfits and
// backup; only the visible closet-card window is bounded. This changes DOM
// and image decoding work, never persisted records or protected JPEG bytes.
const closetPageSize136=48;
let closetRendered136=closetPageSize136,closetQueryKey136='';
let cameraMode=null,cameraOpening=false,cameraRequest=0,captureProofTaking=false;
// A logout invalidates every pre-existing asynchronous capture operation,
// even if the same owner later signs back in with an identical user ID.
let captureOperationEpoch=0;
// A rapid background/foreground transition invalidates pending media work.
let mediaLifecycleEpoch=0,videoImportSerial=0,videoImportActive=false,
 photoImportSerial=0,photoImportActive=false;
const intakePhotoLimit=10;
let galleryIntake=null;
const video=$('video'),canvas=document.createElement('canvas'),tiny=document.createElement('canvas');tiny.width=32;tiny.height=32;
window.addEventListener('closet:session-locked',()=>{
 ++captureOperationEpoch;
 // Revoke the former session's pending write tail immediately. A new signed
 // owner must not wait on an abandoned cloud request or blocked old device.
 writes=Promise.resolve();
 ++videoImportSerial;videoImportActive=false;
 ++photoImportSerial;photoImportActive=false;
 // AUTH36: immediately revoke all owner-visible local photo state. Supabase
 // signed RLS remains authoritative server-side; this protects stale tabs.
 stopCamera();
 // Capture/video imports may still be awaiting a video seek or device write.
 // Their stale finalizers are now fenced by captureOperationEpoch; release
 // the controls and memory for the next owner immediately at session lock.
 busy=false;captureProofTaking=false;controls(false);
 const staleVideoSource=video.getAttribute('src');
 if(staleVideoSource?.startsWith('blob:')){
  video.removeAttribute('src');video.load();URL.revokeObjectURL(staleVideoSource);
 }
 for(const job of localJobs.values()){
  clearTimeout(job.timer);job.reject(Error('Authenticated account session ended'));
 }
 localJobs.clear();
 localWorker?.terminate();localWorker=null;
 // Invalidate pending recognition after sign-out; old async finalizers are
 // separately fenced from the next owner's scanner state.
 automaticQueue.length=0;localPending.clear();automaticRunning=false;
 localBatch=false;localLoadPromise=null;localReady=false;recognitionUnavailable=false;
 recognitionState.phase='idle';recognitionState.percent=null;recognitionState.activeId=null;
 sessionCapturedIds.clear();
 // Cancel the former owner's scheduled weekly model refresh immediately;
 // its already-running async continuation uses an epoch/DB owner lease.
 if(memoryReviewTimer!==null){clearTimeout(memoryReviewTimer);memoryReviewTimer=null;}
 memoryReviewRunning=false;memoryReviewTask=null;
 if(typeof renderGalleryIntake==='function'){
  if(galleryIntake)for(const row of galleryIntake.rows)row.file=null;
  galleryIntake=null;delete window.__lastPhotoImportResult;renderGalleryIntake();
 }
 try{db?.close();}catch{}
 db=null;items=[];batch=[];startupWardrobeRecoveryCount=0;failedDraftCaptures.clear();
 for(const control of document.querySelectorAll('#discard, #refreshReview, #applyCategory, #export, #import'))control.disabled=false;
 for(const image of document.querySelectorAll('#appShell img, dialog img')){
  const source=image.getAttribute('src');
  if(source?.startsWith('blob:'))URL.revokeObjectURL(source);
  if(source?.startsWith('blob:')||source?.startsWith('data:'))image.removeAttribute('src');
 }
 for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
});

function message(t){$('message').textContent=t;}
document.addEventListener('error',event=>{
 const photo=event.target;
 if(!(photo instanceof HTMLImageElement)||!photo.closest('#appShell, dialog')||photo.dataset.missingPhoto)return;
 photo.dataset.missingPhoto='true';photo.hidden=true;
 const notice=node('span','Photo unavailable · clothing details kept','missing-photo');notice.setAttribute('role','img');notice.setAttribute('aria-label','Clothing photo unavailable');photo.after(notice);
},true);
function switchView(view){
 if(!document.getElementById(view)?.classList.contains('view'))return;
 if((stream||cameraOpening)&&view!=='scan')stopCamera();
 document.querySelectorAll('.view').forEach(x=>x.hidden=x.id!==view);
 document.querySelectorAll('.tab').forEach(x=>{const active=x.dataset.view===view;x.classList.toggle('active',active);if(active)x.setAttribute('aria-current','page');else x.removeAttribute('aria-current');});
 const more=$('moreMenu');if(more){more.open=false;more.classList.toggle('has-active',['builder','trends','review','devicecheck'].includes(view));}
 render();
 // Normal saved-item mutations need not activate the research-only index
 // bridge. Rebuild the pinned selector from the current signed wardrobe
 // when entering Stylist, including after save, edit, delete or restore.
 if(view==='stylist'&&!startupWardrobeRecoveryCount&&
    $('authGate')?.hidden===true&&$('appShell')?.hidden===false&&
    typeof refreshStylistFocusItems==='function'){
  let currentOwner=false;
  try{ownerWardrobeMutationLease().assertLease();currentOwner=true;}catch{}
  if(currentOwner)refreshStylistFocusItems();
 }
 const section=document.getElementById(view);section.scrollIntoView?.({block:'start',behavior:'instant'});
 const heading=section.querySelector?.('h1,h2');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
}
document.querySelectorAll('.tab').forEach(b=>b.onclick=()=>switchView(b.dataset.view));
const invalidDBHandles=new WeakSet();
function openDB(){return new Promise((resolve,reject)=>{
 const r=indexedDB.open('closet-current-user-'+window.closetAuth.user.id,3);
 let blocked=false;
 r.onblocked=()=>{blocked=true;reject(Object.assign(Error('Close other Closet Current tabs before reopening storage.'),{code:'STORAGE_REOPEN_REQUIRED'}));};
 r.onupgradeneeded=()=>{if(blocked){r.transaction.abort();return;}if(!r.result.objectStoreNames.contains('items'))r.result.createObjectStore('items',{keyPath:'id'});if(!r.result.objectStoreNames.contains('state'))r.result.createObjectStore('state',{keyPath:'id'});};
 r.onsuccess=()=>{const connection=r.result;if(blocked){connection.close();return;}connection.onversionchange=()=>{invalidDBHandles.add(connection);connection.close();if(db===connection)window.closetAuth.lockForStorageReopen();};resolve(connection);};
 r.onerror=()=>reject(r.error);
});}
function readAll(){return readAllFrom(db);}
function readAllFrom(ownerDB){return new Promise((resolve,reject)=>{const r=ownerDB.transaction('items').objectStore('items').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
// NATIVE-INDEX-07 opt-in only: refresh the original native outfit controller
// after a committed saved-item mutation, not on every draft/photo write.
// Owner/session/CAS attestation is performed by the controller itself.
async function nativeIndex07Refresh(){
 if(new URLSearchParams(location.search).get('nativeIndex07')!=='research')return;
 // A wardrobe index is a secondary UI after a *committed* owner-private save.
 // It must never report a previous owner's error, refresh the next owner's
 // style panel, or dispatch a stale inventory event after a session change.
 const auth=window.closetAuth,owner=auth?.user?.id,ownerDB=db,
  epoch=captureOperationEpoch;
 const current=()=>!!owner&&window.closetAuth===auth&&
  auth.user?.id===owner&&db===ownerDB&&
  ownerDB?.name==='closet-current-user-'+owner&&
  epoch===captureOperationEpoch;
 if(!current())return;
 const bridge=window.nativeLossless04Bridge;
 if(!bridge?.refreshWardrobe)return;
 try{
   await bridge.refreshWardrobe();
   if(!current())return;
   if(new URLSearchParams(location.search).get('styleOwned03')==='research'){
    // The same signed owner must still own the live style controller after
    // EVERY awaited native index operation. A new login must start its own
    // index refresh, not inherit the old completed promise.
    const stylePanel=window.styleOwnedLive03Bridge;
    if(!current())return;
    if(stylePanel?.refresh){
     await stylePanel.refresh({quiet:true});
     if(!current())return;
    }else if(current())window.dispatchEvent(new Event('closet:style-owned-inventory-committed'));
   }
 }catch{
   if(!current())return;
   // Never print an asynchronous bridge exception into a newly signed
   // account's interface or include potentially private exception details.
   const status=$('boardSaveStatus');
   if(status)status.textContent='New clothing saved; outfit builder needs a safe reload.';
 }
}
// A saved-card Style click and its async result belong to one signed owner.
// Capture the real auth/session/DB/epoch and exact displayed wardrobe object.
// A previous login may never print errors or alter the new login's controls.
function ownerStyleCardActionLease(item){
 const auth=window.closetAuth,owner=auth?.user?.id,ownerDB=db,
  epoch=captureOperationEpoch;
 const current=()=>{
  if(typeof owner!=='string'||!owner||
     window.closetAuth!==auth||auth.user?.id!==owner||
     db!==ownerDB||ownerDB?.name!=='closet-current-user-'+owner||
     captureOperationEpoch!==epoch||!items.includes(item)||
     $('authGate')?.hidden!==true||$('appShell')?.hidden!==false)return false;
  try{auth.assertCurrent?.();return true;}catch{return false;}
 };
 const assert=()=>{if(!current())throw Error('Previous signed-owner style request cancelled');};
 assert();
 return {current,assert};
}
// Both Photo results and saved My Closet Style use one private completion gate.
// Never print untrusted original-photo or controller exception text.
async function withOwnerStyleCardAction(item,button,work){
 let lease;
 try{lease=ownerStyleCardActionLease(item);}catch{return;}
 if(!button.isConnected)return;
 // Photo Results and My Closet can render separate controls for styling.
 // A current owner already preparing an outfit must finish before another starts.
 const previous=withOwnerStyleCardAction.pending;
 if(previous?.lease.current())return message('Wait for the current outfit request to finish before styling another piece.');
 const flight={lease};withOwnerStyleCardAction.pending=flight;
 button.disabled=true;
 try{
  lease.assert();
  await work(lease.assert);
  lease.assert();
 }catch{
  if(lease.current()&&button.isConnected)
   message('Could not safely style this saved piece. Reopen My Closet and try again. Your saved clothing and outfits are unchanged.');
 }finally{
  if(withOwnerStyleCardAction.pending===flight)withOwnerStyleCardAction.pending=null;
  if(lease.current()&&button.isConnected)button.disabled=false;
 }
}
// The general "Get three outfit ideas" card predates the reviewed-photo
// shortcuts. It must not select a different signed owner's matching item ID
// from a stale My Closet button or surface raw owner-private style errors.
function focusSavedClosetCardOwnerSafe(item,button){
 let lease;
 try{lease=ownerStyleCardActionLease(item);}catch{return;}
 if(!button?.isConnected)return;
 try{
  lease.assert();
  if(typeof refreshStylistFocusItems!=='function')
   throw Error('Owner-private outfit selection unavailable');
  refreshStylistFocusItems();
  lease.assert();
  if(!button.isConnected)return;
  const select=$('stylistFocusItem'),form=$('styleCollectionForm');
  if(!select||!form||typeof form.requestSubmit!=='function'||
     ![...select.options].some(option=>option.value===item.id))
   throw Error('Saved clothing not eligible for outfit styling');
  lease.assert();
  // switchView('stylist') calls render(), which intentionally REPLACES the
  // original My Closet card and disconnects its button. This is normal, not
  // an account change. Fence the exact owner and garment after rendering;
  // do not incorrectly require that now-hidden prior card to remain attached.
  switchView('stylist');
  lease.assert();
  select.value=item.id;
  lease.assert();
  form.requestSubmit();
 }catch{
  if(lease.current())
   message('Could not safely style this saved piece. Reopen My Closet and review its garment details. Your saved clothing and outfits are unchanged.');
 }
}
function ownerWardrobeMutationLease(){
 const auth=window.closetAuth,owner=auth?.user?.id,ownerDB=db,epoch=captureOperationEpoch;
 const assertLease=()=>{
  auth?.assertCurrent?.();
  if(!owner||window.closetAuth!==auth||auth.user?.id!==owner||
     epoch!==captureOperationEpoch||db!==ownerDB||
     ownerDB?.name!=='closet-current-user-'+owner||invalidDBHandles.has(ownerDB))
   throw Error('Private wardrobe changed accounts; reopen My Closet');
 };
 assertLease();
 return {ownerDB,assertLease};
}
function writeAll(values){
 const {ownerDB,assertLease}=ownerWardrobeMutationLease();
 return queued(()=>new Promise((resolve,reject)=>{
  try{
   assertLease();
   const tx=ownerDB.transaction('items','readwrite');
   for(const value of values)tx.objectStore('items').put(value);
   tx.oncomplete=()=>{try{assertLease();resolve();}catch(error){reject(error);}};
   tx.onerror=()=>reject(tx.error);
   tx.onabort=()=>reject(tx.error||Error('Private wardrobe update interrupted'));
  }catch(error){reject(error);}
 })).then(async value=>{assertLease();await nativeIndex07Refresh();assertLease();return value;});
}
// Compare the persisted garment inside the same transaction that saves it.
// A stale editor must not resurrect a deleted piece or overwrite another tab.
function saveEditedGarment(updated,expected){
 return commitSavedGarmentEdit(updated,expected,normalizeClothing);
}
function commitSavedGarmentEdit(updated,expected,comparable){
 const {ownerDB,assertLease}=ownerWardrobeMutationLease();
 const assertOwner=()=>{assertLease();};
 return queued(()=>new Promise((resolve,reject)=>{
  assertOwner();const tx=ownerDB.transaction('items','readwrite'),store=tx.objectStore('items');
  let failure;const request=store.get(expected.id);
  request.onsuccess=()=>{try{
   assertOwner();
   if(!request.result||JSON.stringify(comparable(request.result))!==JSON.stringify(comparable(expected)))throw Error('CORRECTION10_STALE_SAVED_GARMENT_REOPEN_EDITOR');
   store.put(updated);
  }catch(error){failure=error;tx.abort();}};
  tx.oncomplete=()=>{try{assertOwner();resolve();}catch(error){reject(error);}};
  tx.onabort=()=>reject(failure||tx.error||new DOMException('Garment edit transaction interrupted','AbortError'));
 })).then(async value=>{assertOwner();await nativeIndex07Refresh();assertOwner();return value;});
}
// A deliberate deletion can remove this exact ID from named outfits and the
// current draft, but must never "repair" an unrelated damaged wardrobe.
function unlinkDeletedGarmentFromOutfits(board,id){
 if(board===undefined)return undefined;
 const unlink=outfit=>{
  if(!Object.values(outfit.slots).includes(id))return outfit;
  return {...outfit,slots:Object.fromEntries(Object.entries(outfit.slots).filter(([,value])=>value!==id))};
 };
 return {...board,current:unlink(board.current),saved:board.saved.map(unlink)};
}
function removeItem(id,expected){
 const {ownerDB,assertLease}=ownerWardrobeMutationLease();
 // A delete is destructive: the owner must have reviewed the exact saved
 // row. Never delete merely by ID if another tab changed the garment.
 const reviewed=expected?structuredClone(expected):null;
 if(!reviewed||reviewed.id!==id)
  return Promise.reject(Error('CLOSET_STALE_DELETE_REOPEN_EDITOR'));
 return queued(()=>new Promise((resolve,reject)=>{
  try{
   assertLease();
   const tx=ownerDB.transaction(['items','state'],'readwrite'),store=tx.objectStore('items'),state=tx.objectStore('state');
   let failure,remaining=2;
   const rows=store.getAll(),states=state.getAll();
   const commit=()=>{
    try{
     assertLease();
     if(--remaining!==0)return;
     const stored=rows.result.find(row=>row.id===id);
     if(!stored||JSON.stringify(normalizeClothing(stored))!==JSON.stringify(normalizeClothing(reviewed)))
      throw Error('CLOSET_STALE_DELETE_REOPEN_EDITOR');
     // Validate the complete pre-delete durable state; unrelated corruption
     // remains fail-closed. Hold both stores until unlink and delete commit.
     assertCompleteWardrobe(rows.result,states.result,window.closetAuth.user.id);
     const board=states.result.find(row=>row.id==='outfit-board');
     const next=unlinkDeletedGarmentFromOutfits(board,id);
     if(next?.organization){
      const organization=next.organization;
      next.organization={...organization,
       favoriteGarmentIds:organization.favoriteGarmentIds.filter(value=>value!==id),
       collections:organization.collections.map(row=>({...row,garmentIds:row.garmentIds.filter(value=>value!==id)}))};
     }
     const nextState=states.result.map(row=>row===board?next:row);
     assertCompleteWardrobe(rows.result.filter(row=>row.id!==id),nextState,window.closetAuth.user.id);
     if(board&&JSON.stringify(board)!==JSON.stringify(next))state.put(next);
     store.delete(id);
    }catch(error){failure=error;try{tx.abort();}catch{}}
   };
   rows.onsuccess=commit;states.onsuccess=commit;
   tx.oncomplete=()=>{try{assertLease();resolve();}catch(error){reject(error);}};
   tx.onerror=tx.onabort=()=>reject(failure||tx.error||
    Error('Private garment removal interrupted'));
  }catch(error){reject(error);}
 })).then(async value=>{assertLease();await nativeIndex07Refresh();assertLease();return value;});
}
async function refreshOutfitsAfterGarmentDeletion(assertLease){
 assertLease();
 // Do not overwrite a newer unsaved draft: the ordinary reload helper
 // already handles durable draft conflicts and protects owner/session.
 if(typeof reloadCloudBoard==='function'&&typeof nativeLossless04Active!=='undefined'&&!nativeLossless04Active){
  try{await reloadCloudBoard({ownerDB:db,assertLease});}
  catch{assertLease();message('Clothing deleted. Reload to refresh saved outfits.');}
 }
 assertLease();
}
// Mutate only owner-reviewed pending photo rows against their actual durable
// versions. Never replace the whole persisted batch with a stale tab snapshot.
// A change is {before, after}; after=null means delete this exact reviewed row.
function commitReviewedDraftCAS(changes,assertCurrent=()=>{}){
 const {ownerDB,assertLease}=ownerWardrobeMutationLease();
 const frozen=changes.map(change=>({
  before:change.before?structuredClone(change.before):null,
  after:change.after?structuredClone(change.after):null
 }));
 if(!frozen.length)return Promise.resolve(0);
 const check=()=>{assertLease();assertCurrent();};
 // Refuse ambiguous IDs before opening a readwrite transaction.
 const requested=new Set();
 for(const change of frozen){
  const before=change.before,after=change.after;
  if(!before||typeof before.id!=='string'||!before.id||requested.has(before.id)||
     (after&&after.id!==before.id)||
     (after&&(after.ownerId!==before.ownerId||
       after.sourceSHA256!==before.sourceSHA256||
       after.originalPhoto?.image!==before.originalPhoto?.image||
       after.originalPhoto?.sha256!==before.originalPhoto?.sha256)))
   return Promise.reject(Error('CLOSET_STALE_DRAFT_RELOAD_PHOTO_RESULTS'));
  requested.add(before.id);
 }
 return queued(()=>new Promise((resolve,reject)=>{
  let failure;
  try{
   check();
   const tx=ownerDB.transaction('state','readwrite'),store=tx.objectStore('state');
   const request=store.get('draft');
   const abort=error=>{failure=error;try{tx.abort();}catch{}};
   request.onsuccess=()=>{
    try{
     check();
     const rows=request.result?.batch;
     if(!Array.isArray(rows))throw Error('CLOSET_STALE_DRAFT_RELOAD_PHOTO_RESULTS');
     const changesById=new Map(frozen.map(change=>[change.before.id,change]));
     const matches=new Map();
     for(const row of rows)if(changesById.has(row.id)){
      matches.set(row.id,(matches.get(row.id)||0)+1);
      const before=changesById.get(row.id).before;
      if(JSON.stringify(normalizeClothing(row))!==JSON.stringify(normalizeClothing(before)))
       throw Error('CLOSET_STALE_DRAFT_RELOAD_PHOTO_RESULTS');
     }
     for(const id of requested)if(matches.get(id)!==1)
      throw Error('CLOSET_STALE_DRAFT_RELOAD_PHOTO_RESULTS');
     // Preserve all other pending original photographs, including records
     // captured in another same-owner tab while this editor was open.
     const next=[];
     for(const row of rows){
      const change=changesById.get(row.id);
      if(!change)next.push(row);
      else if(change.after)next.push(change.after);
     }
     store.put({id:'draft',batch:next});
    }catch(error){abort(error);}
   };
   request.onerror=()=>abort(request.error||Error('Private draft read failed'));
   tx.oncomplete=()=>{try{check();resolve(frozen.length);}catch(error){reject(error);}};
   tx.onerror=tx.onabort=()=>reject(failure||tx.error||Error('Private draft update interrupted'));
  }catch(error){reject(error);}
 }));
}
// Every draft writer has an explicit per-photo operation. This deliberately
// refuses the old no-argument full-batch write; absent an expected row we
// cannot prove that a second tab did not edit/delete the photograph.
function persistDraft({required=false,mode=null,record=null,expected=null,retry=false}={}){
 const owner=window.closetAuth?.user?.id,ownerDB=db,auth=window.closetAuth,
  epoch=typeof captureOperationEpoch==='number'?captureOperationEpoch:null;
 if(!ownerDB){
  if(required)return Promise.reject(Object.assign(Error('Capture storage is unavailable'),{code:'CAPTURE_STORAGE_FAILED'}));
  return Promise.resolve(false);
 }
 const frozen=record?structuredClone(record):null;
 const prior=expected?structuredClone(expected):null;
 const checkOwner=()=>{
  auth?.assertCurrent?.();
  if(window.closetAuth!==auth||db!==ownerDB||!owner||
     window.closetAuth?.user?.id!==owner||
     ownerDB.name!=='closet-current-user-'+owner||
     (epoch!==null&&epoch!==captureOperationEpoch))
   throw Error('Capture draft account or database changed');
 };
 const source=(row)=>({
  id:row?.id,ownerId:row?.ownerId||null,image:row?.image,
  sourceSHA256:row?.sourceSHA256||null,
  originalImage:row?.originalPhoto?.image||null,
  originalSHA256:row?.originalPhoto?.sha256||null
 });
 const equivalent=(a,b)=>JSON.stringify(normalizeClothing(a))===JSON.stringify(normalizeClothing(b));
 const errorWarning=(error)=>{
  if(owner&&db===ownerDB&&window.closetAuth===auth&&
     window.closetAuth?.user?.id===owner&&
     (epoch===null||epoch===captureOperationEpoch))
   message('Your unfinished scan could not be backed up. Keep this page open and save or export your pieces.');
  if(required)throw Object.assign(Error('Capture photo is in review but not saved on this device'),{
   code:'CAPTURE_STORAGE_FAILED',cause:error
  });
  return false;
 };
 try{
  checkOwner();
  if(!['insert','update','remove'].includes(mode)||
     (!frozen&&mode!=='remove')||
     ((mode==='update'||mode==='remove')&&!prior)||
     (frozen&&(!frozen.id||typeof frozen.id!=='string'||frozen.ownerId&&frozen.ownerId!==owner))||
     (prior&&(prior.ownerId&&prior.ownerId!==owner||
       (frozen&&JSON.stringify(source(prior))!==JSON.stringify(source(frozen))))))
   throw Error('CLOSET_DRAFT_EXPLICIT_SOURCE_REQUIRED');
 }catch(error){return Promise.reject(error).catch(errorWarning);}
 if(mode!=='insert'){
  return commitReviewedDraftCAS([{before:prior,after:mode==='remove'?null:frozen}],
   checkOwner).then(()=>true).catch(errorWarning);
 }
 // Insert is ADD-only and never rewrites the stale local batch. Read the
 // persisted current draft and same-ID saved item in ONE owner-private native
 // transaction; a second tab's new originals remain untouched.
 return queued(()=>new Promise((resolve,reject)=>{
  let failure;
  try{
   checkOwner();
   const tx=ownerDB.transaction(['state','items'],'readwrite'),
    draftStore=tx.objectStore('state'),savedStore=tx.objectStore('items');
   const savedRequest=savedStore.get(frozen.id);
   const draftRequest=draftStore.get('draft');
   const abort=error=>{failure=error;try{tx.abort();}catch{}};
   let completed=0;
   const decide=()=>{
    if(++completed!==2)return;
    try{
     checkOwner();
     if(savedRequest.result)throw Error('CLOSET_CAPTURE_SAVED_ID_COLLISION');
     // Only a genuinely absent IndexedDB record is an empty draft.
     // A present malformed record must survive untouched for recovery.
     const rows=draftRequest.result===undefined?[]:draftRequest.result?.batch;
     if(!Array.isArray(rows))throw Error('CLOSET_CAPTURE_INVALID_PERSISTED_DRAFT');
     const matching=rows.filter(row=>row?.id===frozen.id);
     if(matching.length){
      if(!retry||matching.length!==1||!equivalent(matching[0],frozen))
       throw Error('CLOSET_CAPTURE_STALE_OR_DUPLICATE_ID');
      // A fully identical retry may ACK the already durable source, but
      // may never resurrect a different previously reviewed record.
      return;
     }
     if(rows.some(row=>(row?.originalPhoto?.image&&
       row.originalPhoto.image===frozen.originalPhoto?.image)||
       (row?.image&&row.image===frozen.image)))
      throw Error('CLOSET_CAPTURE_DUPLICATE_SOURCE_IN_OTHER_TAB');
     // Failed *required* initial commits can retry this exact photograph.
     // This control is only offered to a verified owner with an in-memory
     // failedDraftCaptures flag and original-source SHA re-verification.
     if(retry&&!failedDraftCaptures.has(frozen.id))
      throw Error('CLOSET_CAPTURE_RETRY_NOT_AUTHORIZED');
     draftStore.put({id:'draft',batch:[...rows,frozen]});
    }catch(error){abort(error);}
   };
   savedRequest.onsuccess=decide;draftRequest.onsuccess=decide;
   savedRequest.onerror=()=>abort(savedRequest.error||Error('Saved ID read failed'));
   draftRequest.onerror=()=>abort(draftRequest.error||Error('Draft read failed'));
   tx.oncomplete=()=>{try{checkOwner();resolve(true);}catch(error){reject(error);}};
   tx.onerror=tx.onabort=()=>reject(failure||tx.error||Error('Capture draft transaction interrupted'));
  }catch(error){reject(error);}
 })).catch(errorWarning);
}
function readDraft(){return readDraftFrom(db);}
function readDraftFrom(ownerDB){return new Promise((resolve,reject)=>{const r=ownerDB.transaction('state').objectStore('state').get('draft');r.onsuccess=()=>{const rows=r.result===undefined?[]:r.result?.batch;if(!Array.isArray(rows))return reject(Error('CLOSET_CAPTURE_INVALID_PERSISTED_DRAFT'));resolve(rows);};r.onerror=()=>reject(r.error);});}

// Read only the owner-private draft store, not every saved full-size JPEG.
// This is a read-only reconciliation of review cards; it never writes remote
// cloud revisions or silently drops an uncommitted original from memory.
async function refreshOwnerDraftFromDevice(){
 const auth=window.closetAuth,owner=auth?.user?.id,ownerDB=db,
  epoch=captureOperationEpoch,pendingWrites=writes;
 const check=()=>{
  auth?.assertCurrent?.();
  if(!owner||window.closetAuth!==auth||auth?.user?.id!==owner||
     db!==ownerDB||ownerDB?.name!=='closet-current-user-'+owner||
     captureOperationEpoch!==epoch)
   throw Error('CLOSET_DRAFT_REFRESH_OWNER_CHANGED');
 };
 const idle=()=>!busy&&!saving&&!captureProofTaking&&!cameraOpening&&
  !photoImportActive&&!videoImportActive&&!automaticRunning&&
  !automaticQueue.length&&!localPending.size&&!failedDraftCaptures.size&&
  !document.querySelector('dialog[open]');
 try{
  check();
  if(!idle())throw Error('CLOSET_DRAFT_REFRESH_HAS_UNSAVED_WORK');
  const snapshot=batch.map(row=>({ref:row,
   serial:JSON.stringify(normalizeClothing(row))}));
  // Do not run a read while this tab has any queued uncommitted write.
  await pendingWrites;
  check();
  if(!idle()||writes!==pendingWrites)throw Error('CLOSET_DRAFT_REFRESH_HAS_UNSAVED_WORK');
  const durable=await readDraftFrom(ownerDB);
  check();
  if(!idle()||writes!==pendingWrites||batch.length!==snapshot.length||
     snapshot.some((x,i)=>batch[i]!==x.ref||
       JSON.stringify(normalizeClothing(x.ref))!==x.serial))
   throw Error('CLOSET_DRAFT_REFRESH_HAS_UNSAVED_WORK');
  if(!Array.isArray(durable))throw Error('CLOSET_DRAFT_REFRESH_INVALID_STATE');
  const byId=new Map(),seen=new Set();
  for(const row of durable){
   if(!row||typeof row.id!=='string'||!row.id||seen.has(row.id)||
      row.ownerId&&row.ownerId!==owner)
    throw Error('CLOSET_DRAFT_REFRESH_INVALID_STATE');
   seen.add(row.id);byId.set(row.id,row);
  }
  // The current tab might hold a photo whose *required* initial write
  // failed, or another tab may have deleted a reviewed source. Never hide
  // a visible local original merely because it is absent from IndexedDB.
  for(const x of snapshot){
   const latest=byId.get(x.ref.id);
   if(!latest)throw Error('CLOSET_DRAFT_REFRESH_LOCAL_PHOTO_MISSING');
   const identity=row=>JSON.stringify([row.ownerId||null,
    row.sourceSHA256||null,row.originalPhoto?.sha256||null,
    row.originalPhoto?.image||null]);
   if(identity(latest)!==identity(x.ref))
    throw Error('CLOSET_DRAFT_REFRESH_ORIGINAL_CHANGED');
  }
  const changed=durable.length!==snapshot.length||
   durable.some((row,i)=>!snapshot[i]||
     JSON.stringify(normalizeClothing(row))!==snapshot[i].serial);
  if(changed){batch=durable.map(normalizeClothing);render();}
  message(changed?'Photo results refreshed from private device storage. Your original photos were preserved.':
   'Photo results are already up to date on this device.');
  return {changed,count:durable.length};
 }catch(error){
  // A delayed read must never display old-owner photo status to new owner.
  try{check();}catch{throw error;}
  const code=error?.message||'';
  if(code==='CLOSET_DRAFT_REFRESH_HAS_UNSAVED_WORK')
   message('Finish the current scan, photo edit or failed photo save before refreshing. Unfinished originals remain visible.');
  else if(code==='CLOSET_DRAFT_REFRESH_LOCAL_PHOTO_MISSING')
   message('An original visible in this tab is missing from private device storage. No photos were hidden. Finish saving it or review the other tab before reloading.');
  else if(code==='CLOSET_DRAFT_REFRESH_ORIGINAL_CHANGED')
   message('Another tab changed an original photograph. No photos were replaced. Keep this tab open and review the other tab before reloading.');
  else message('Could not refresh Photo results. Your visible photos have not been changed.');
  throw error;
 }
}

async function captureProofVerifyBeforeSave(value){
 if(!(typeof captureProof01Active!=='undefined'&&captureProof01Active))return;
 const owner=captureProofOwner();
 if(!owner||value.ownerId&&value.ownerId!==owner)
  throw Error('Owner changed while saving a captured photograph');
 if(value.sourceHashVerified===true){
  const mod=await captureProof01Module();
  const original=value.originalPhoto?.image;
  const proof={image:original,originalPhoto:value.originalPhoto,
   sourceSHA256:value.sourceSHA256,sourceHashVerified:value.sourceHashVerified};
  if(!await mod.verifyStoredCanonical(proof))
   throw Error('Original JPEG no longer matches captured SHA-256');
 }
 if(captureProofOwner()!==owner)
  throw Error('Owner changed during original-photo integrity check');
}
// M139: local-only display for a separately SHA-verified camera original.
// Never classify the thumbnail as a different garment, trusted mask or 3D.
async function prepareReviewedPhoto119Display(image,expectedSHA){
 const {jpegBytes,digestBytes}=await captureProof01Module();
 if(typeof image!=='string'||image.length>11_200_000||
    !/^[0-9a-f]{64}$/.test(expectedSHA||''))
  throw Error('Original is outside the verified photo envelope.');
 const bytes=jpegBytes(image);
 if(bytes.length>8*1024*1024||await digestBytes(bytes)!==expectedSHA)
  throw Error('Original photo SHA changed before preview preparation.');
 const im=new Image();im.src=image;await im.decode();
 const w=im.naturalWidth,h=im.naturalHeight;
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>80_000_000)
  throw Error('Original photo dimensions cannot be safely previewed.');
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 if(!ctx)throw Error('Local preview canvas unavailable.');
 for(const maxEdge of [1024,768,512]){
  const scale=Math.min(1,maxEdge/Math.max(w,h));
  canvas.width=Math.max(1,Math.round(w*scale));
  canvas.height=Math.max(1,Math.round(h*scale));
  ctx.drawImage(im,0,0,canvas.width,canvas.height);
  const data=canvas.toDataURL('image/jpeg',.78);
  if(data.length>3_000_000)continue;
  const previewBytes=jpegBytes(data);
  if(previewBytes.length>2_250_000)continue;
  return Object.freeze({image:data,sha256:await digestBytes(previewBytes)});
 }
 throw Error('Could not prepare a bounded display preview; original preserved.');
}
function nativeCorrection10Active(){
 const query=new URLSearchParams(location.search);
 return query.get('nativeCorrection10')==='research'&&
  query.get('nativeLossless04')==='research'&&query.get('nativeIndex07')==='research';
}
async function commitOwnerCorrection10(value,expectedSavedRow,nextBatch){
 if(!nativeCorrection10Active())throw Error('CORRECTION10 explicit private research gate required');
 // Bind the originating exact owner/database BEFORE dynamic module loading.
 const {ownerDB,assertLease}=ownerWardrobeMutationLease();
 const auth=window.closetAuth,owner=auth?.user?.id;
 const assertOwner=()=>{
  assertLease();
  if(!owner||window.closetAuth!==auth||auth.user?.id!==owner||db!==ownerDB||
     $('authGate')?.hidden!==true||$('appShell')?.hidden!==false)
   throw Error('CORRECTION10 owner changed during saved clothing correction');
 };
 assertOwner();
 const {commitNativeCorrection10}=await import('../research/native-correction-10/owner-correction-cas.mjs');
 assertOwner();
 return commitNativeCorrection10({db:ownerDB,ownerId:owner,before:expectedSavedRow,
  after:value,nextBatch,assertOwner});
}
function savePiece(value,nextBatch,{expectedSavedRow=null,expectedDraftRow=null}={}){
 // Freeze the owner's reviewed saved/draft row before asynchronous photo
 // hashing. A draft insert MUST be bound to an existing persisted original.
 const expected=expectedSavedRow?structuredClone(expectedSavedRow):null;
 const draftExpected=expectedDraftRow?structuredClone(expectedDraftRow):null;
 if(expected&&expected.id!==value.id)
  return Promise.reject(Error('CLOSET_STALE_SAVED_GARMENT_REOPEN_EDITOR'));
 if((expected&&draftExpected)||(!expected&&(!draftExpected||draftExpected.id!==value.id)))
  return Promise.reject(Error('CLOSET_STALE_DRAFT_REOPEN_EDITOR'));
 const auth=window.closetAuth,owner=auth?.user?.id,ownerDB=db,epoch=captureOperationEpoch;
 const current=()=>!!owner&&epoch===captureOperationEpoch&&window.closetAuth===auth&&
  auth.user?.id===owner&&db===ownerDB&&ownerDB?.name==='closet-current-user-'+owner;
 const requireLease=()=>{
  auth?.assertCurrent?.();
  if(!current())throw Error('Saved clothing account session changed; reopen the editor');
 };
 // Bind the submitted review, including nested receipt and photo metadata,
 // before yielding to the write queue. Hash an independent snapshot so an
 // asynchronous check cannot attest a different caller-mutated payload.
 const reviewedValue=structuredClone(value),reviewedRevision=JSON.stringify(reviewedValue);
 const requireReviewedPayload=()=>{
  if(JSON.stringify(value)!==reviewedRevision)
   throw Error('CLOSET_REVIEWED_PAYLOAD_CHANGED');
 };
 return queued(async()=>{
  requireLease();requireReviewedPayload();
  // Source SHA verification can be asynchronous. Never let its old result
  // write to a different owner's current mutable global IndexedDB.
  await captureProofVerifyBeforeSave(reviewedValue);
  requireLease();requireReviewedPayload();
  // CORRECTION10 retains its separate row-level CAS and human review guard.
  if(expected&&new URLSearchParams(location.search).get('nativeCorrection10')==='research'){
   const result=await commitOwnerCorrection10(value,expected,nextBatch);
   requireLease();return result;
  }
  return new Promise((resolve,reject)=>{
   try{requireLease();requireReviewedPayload();}catch(error){reject(error);return;}
   const tx=ownerDB.transaction(['items','state'],'readwrite');
   const store=tx.objectStore('items');
   let failure;
   const request=store.get(value.id);
   request.onsuccess=()=>{
    try{
     requireLease();requireReviewedPayload();
     // Existing rows require an exact, owner-reviewed compare-and-swap.
     // A new photo must not overwrite an existing garment with the same ID.
     if(expected){
      if(!request.result||JSON.stringify(normalizeClothing(request.result))!==
         JSON.stringify(normalizeClothing(expected)))
       throw Error('CLOSET_STALE_SAVED_GARMENT_REOPEN_EDITOR');
     }else if(request.result)
      throw Error('CLOSET_ALREADY_SAVED_RELOAD_WARDROBE');
     if(expected){
      // Editing a saved row never rewrites any pending photographs.
      store.put(value);
     }else{
      const draftStore=tx.objectStore('state');
      const draftRequest=draftStore.get('draft');
      draftRequest.onsuccess=()=>{
       try{
        requireLease();requireReviewedPayload();
        const rows=draftRequest.result?.batch;
        const matching=Array.isArray(rows)?rows.filter(row=>row.id===value.id):[];
        if(matching.length!==1||
           JSON.stringify(normalizeClothing(matching[0]))!==
           JSON.stringify(normalizeClothing(draftExpected)))
         throw Error('CLOSET_STALE_DRAFT_REOPEN_EDITOR');
        // Owner's human-reviewed details may change, but the source
        // photograph and cryptographic source identity may not.
        if(value.image!==draftExpected.image||
           value.sourceSHA256!==draftExpected.sourceSHA256||
           value.originalPhoto?.image!==draftExpected.originalPhoto?.image||
           value.originalPhoto?.sha256!==draftExpected.originalPhoto?.sha256)
         throw Error('CLOSET_STALE_DRAFT_REOPEN_EDITOR');
        // Source row removal and new saved garment insertion commit
        // together, preserving all other-tab pending originals as-is.
        // MAIN1054: never silently create a second saved physical item from
        // the same exact JPEG. The separate P88 owner-attestation UI is not
        // integrated here yet; fail closed rather than infer distinctness.
        // Check the actual persisted owner wardrobe INSIDE this transaction,
        // not an earlier in-memory items snapshot (which another tab can stale).
        const savedRequest=store.getAll();
        savedRequest.onsuccess=()=>{
         try{
          requireLease();requireReviewedPayload();
          // Cropped or resized previews are not new physical garments.
          // Until P88 distinct-item reconciliation is integrated with a
          // source-bound owner approval, matching original bytes OR a valid
          // original SHA is ambiguous even if the visible crop differs.
          // Query the persisted owner wardrobe within this SAME write lock.
          if(savedRequest.result.some(row=>{
           if(row.id===value.id)return false;
           if(row.image===value.image)return true;
           if(typeof row.originalPhoto?.image==='string'&&
              row.originalPhoto.image.length>0&&
              row.originalPhoto.image===value.originalPhoto?.image)return true;
           return [row.sourceSHA256,row.originalPhoto?.sha256].some(hash=>
            typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash)&&
            (hash===value.sourceSHA256||hash===value.originalPhoto?.sha256));
          }))
           throw Error('CLOSET_IDENTICAL_SAVED_PHOTO_REQUIRES_OWNER_REVIEW');
          store.add(value);
          draftStore.put({id:'draft',batch:rows.filter(row=>row.id!==value.id)});
         }catch(error){failure=error;try{tx.abort();}catch{}}
        };
        savedRequest.onerror=()=>{failure=savedRequest.error||Error('Saved photo comparison failed');try{tx.abort();}catch{}};
       }catch(error){failure=error;try{tx.abort();}catch{}}
      };
      draftRequest.onerror=()=>{failure=draftRequest.error||Error('Draft verification failed');try{tx.abort();}catch{}};
     }
    }catch(error){failure=error;try{tx.abort();}catch{}}
   };
   tx.oncomplete=()=>{try{requireLease();resolve();}catch(error){reject(error);}};
   tx.onerror=tx.onabort=()=>reject(failure||tx.error||Error('Garment save interrupted'));
  });
 }).then(async result=>{requireLease();await nativeIndex07Refresh();requireLease();return result;});
}
function node(tag,text,className){const n=document.createElement(tag);if(text)n.textContent=text;if(className)n.className=className;return n;}
function empty(grid,title,subtitle){const n=node('div',null,'empty');n.append(node('h3',title),node('p',subtitle));grid.append(n);return n;}
function field(body,title,value,type='input'){const label=node('label',title),input=node(type);input.setAttribute('aria-label',title);if(type==='select'){for(const c of categories){const o=node('option',c);o.value=c;input.append(o);}}input.value=value||'';if(type==='input')input.maxLength=120;if(type==='textarea')input.maxLength=500;label.append(input);body.append(label);return input;}
function choice(body,title,value,options){const label=node('label',title),select=node('select');select.setAttribute('aria-label',title);for(const option of options)select.append(node('option',option));select.value=options.includes(value)?value:options[0];label.append(select);body.append(label);return select;}
function clothingFields(body,item,onChange=()=>{},{manualOnly=false}={}){
 Object.assign(item,normalizeClothing(item));
 if(item.image){const reference=node('figure',null,'clothing-reference'),photo=node('img'),caption=node('figcaption',item.name||'Garment photo');photo.src=item.image;photo.alt=item.name||'Garment being edited';caption.title=item.name||'Garment photo';reference.append(photo,caption);body.append(reference);}
 const completion=node('p',null,'fine'),fillPhoto=node('button','Fill missing details from photo','secondary');fillPhoto.type='button';
 const refreshCompletion=()=>{const missing=ClothingDetails.missing(item);completion.textContent=(item.colorSource==='photo-estimate'?'Color estimated from photo · confirm '+item.color+'. ':'')+(missing.length?'Details to confirm: '+missing.join(', ')+'.':'Core details complete. Brand, size and fabric can be added from the label.');};refreshCompletion();body.append(completion);
 if(item.image&&!manualOnly){body.append(fillPhoto,node('p','Confirm seasons for how you wear it. Enter brand, size and fabric from the label.','fine'));}
 if(!manualOnly&&typeof ClothingMemory!=='undefined'){const suggestion=ClothingMemory.suggest(item,items)||ClothingMemory.weekly(item);if(suggestion){const memory=node('details',null,'clothing-details');memory.append(node('summary',suggestion.sourceIds?.length?'Suggestions from your confirmed clothes':'Recognition review suggestions'),node('p',(suggestion.sourceIds?.length?'Similar pieces suggest: ':'A fresh recognition check suggests: ')+Object.entries(suggestion.fields).map(([k,v])=>v).join(' · ')+'. Compare with this photo before using them.','fine'));const use=node('button','Use suggested details','secondary');use.type='button';use.onclick=()=>{Object.assign(item,ClothingMemory.apply(item,suggestion));fields.category.value=item.category;fields.itemType.replaceChildren(...['Unknown',...(clothingSchema.types[item.category]||[])].map(x=>node('option',x)));for(const [key,input]of Object.entries(fields))input.value=item[key]||'';refreshCompletion();onChange();use.disabled=true;};memory.append(use);body.append(memory);}}
 const fields={name:field(body,'Item name',item.name),category:field(body,'Main category',item.category,'select')};
 const details=node('details',null,'clothing-details');details.open=true;details.append(node('summary','Clothing details'));body.append(details);
 fields.color=field(details,'Color',item.color);
 fields.itemType=choice(details,'Item type',item.itemType,['Unknown',...(clothingSchema.types[item.category]||[])]);
 fields.sleeveLength=choice(details,'Sleeve length',item.sleeveLength,clothingSchema.sleeve);
 fields.pattern=choice(details,'Pattern',item.pattern,clothingSchema.pattern);
 fields.fit=choice(details,'Fit',item.fit,clothingSchema.fit);
 const seasons=node('fieldset',null,'season-picker');seasons.append(node('legend','Seasons · choose all that apply'));const checks=[];
 for(const season of clothingSchema.seasons){const label=node('label'),input=node('input');input.type='checkbox';input.value=season;input.checked=item.seasons.includes(season);label.append(input,document.createTextNode(season));seasons.append(label);checks.push(input);input.onchange=()=>{if(input.checked){for(const other of checks)if(other!==input&&(season==='All seasons'||other.value==='All seasons'))other.checked=false;}item.seasons=checks.filter(x=>x.checked).map(x=>x.value);refreshCompletion();onChange();};}details.append(seasons);
 const extra=node('details',null,'optional-details');extra.append(node('summary','Brand, size & other details'));details.append(extra);
 for(const [key,title]of [['brand','Brand'],['size','Size'],['material','Material'],['occasion','Occasion']])fields[key]=field(extra,title,item[key]);
 fields.notes=field(extra,'Notes',item.notes,'textarea');
 for(const [key,el]of Object.entries(fields))el.oninput=()=>{item[key]=el.value;if(key==='color')item.colorSource='user';if(key==='category'){const types=['Unknown',...(clothingSchema.types[item.category]||[])];fields.itemType.replaceChildren(...types.map(x=>node('option',x)));item.itemType='Unknown';fields.itemType.value='Unknown';if(['Shoes','Accessories','Bottoms'].includes(item.category)){item.sleeveLength='Not applicable';fields.sleeveLength.value='Not applicable';}else if(item.sleeveLength==='Not applicable'){item.sleeveLength='Unknown';fields.sleeveLength.value='Unknown';}}refreshCompletion();onChange();};
 fillPhoto.onclick=async()=>{fillPhoto.disabled=true;completion.textContent='Checking color, then garment identity…';try{const quality=await checkPhoto(item.image);if(!fillPhoto.isConnected)return;Object.assign(item,ClothingDetails.fillColor(item,quality.colorEstimate));fields.color.value=item.color||'';refreshCompletion();if(!localReady)await enableLocal();const result=await localRequest('classify',item.recognitionPhoto?.image||item.image,null,item.segmentHint),choice=result.choices?.[0];if(!fillPhoto.isConnected)return;if((!result.strong&&!result.categoryConfirmed)||!choice||!segmentationAllows(item,choice)){completion.textContent=(item.color?'Color kept. ':'')+'Garment identity needs confirmation. Optional details can stay blank.';return;}if(item.category!=='Uncategorized'&&item.category!==choice.category){completion.textContent='Photo suggests '+choice.category+' · '+choice.itemType+'. Use Crop photo to review and change the category.';return;}applyLocalChoice(item,choice);Object.assign(item,ClothingDetails.fill(item,choice,result.details));fields.category.value=item.category;fields.itemType.replaceChildren(...['Unknown',...(clothingSchema.types[item.category]||[])].map(x=>node('option',x)));for(const [key,input]of Object.entries(fields))input.value=item[key]||'';refreshCompletion();onChange();}catch{if(fillPhoto.isConnected)completion.textContent=(item.color?'Color kept. ':'')+'Garment recognition is unavailable. Your details are kept; optional fields can stay blank.';}finally{fillPhoto.disabled=false;}};
 if(!manualOnly&&item.image&&(!item.color||item.color==='Unknown'))checkPhoto(item.image).then(quality=>{if(!fields.color.isConnected||item.colorSource==='user')return;const updated=ClothingDetails.fillColor(item,quality.colorEstimate);if(updated!==item){Object.assign(item,updated);fields.color.value=item.color||'';if(!fillPhoto.disabled)refreshCompletion();onChange();}}).catch(()=>{});
 return ()=>normalizeClothing(item);
}
function cropClothingPhoto(item){
 if(localPending.has(item.id)||busy)return;
 // A crop can await JPEG decoding, model inference, color analysis or an
 // IndexedDB queue. Keep every one of those continuations on its originating
 // signed owner, exact DB and session epoch, even after same-ID re-login.
 const {ownerDB,assertLease}=ownerWardrobeMutationLease();
 const assertCrop=()=>{
  assertLease();
  if(!items.includes(item)&&!batch.includes(item))
   throw Error('This clothing photo is no longer in the active private wardrobe');
 };
 assertCrop();
 // A saved crop is an edit of exactly the row the user opened, never a
 // free-standing upsert. Snapshot BEFORE image decoding and model work so
 // another same-owner tab cannot be overwritten by the delayed crop.
 const expectedSavedCropRow=items.includes(item)?structuredClone(item):null;
 const expectedDraftCropRow=!expectedSavedCropRow&&batch.includes(item)?structuredClone(item):null;
 if(stream||cameraOpening)stopCamera();
 openPhotoCrop(item,{
  isCurrent:()=>{
   try{assertCrop();return true;}catch{return false;}
  },
  async analyze(image){
   assertCrop();
   if(!localReady)await enableLocal();
   assertCrop();
   const result=await localRequest('classify',image,null);
   assertCrop();
   return (result.strong||result.categoryConfirmed)&&result.choices?.[0]&&
    segmentationAllows(item,result.choices[0])
    ?{...result.choices[0],details:ClothingDetails.recognizedFields(result.choices[0],result.details)}
    :null;
  },
  async save(photo,choice){
   assertCrop();
   const value={...structuredClone(item),...photo,userAdjusted:true,localAnalyzed:true,scanFailed:false,saveFailed:false,possibleDuplicate:false};
   delete value.recognitionMemory;delete value.confirmedDetails;
   delete value.learningReviewedWeek;delete value.weeklySuggestion;
   delete value.recognitionPhoto;delete value.colorMethod;
   if(value.colorSource==='photo-estimate'){value.color='';delete value.colorSource;}
   const quality=await checkPhoto(photo.image);
   assertCrop();
   Object.assign(value,ClothingDetails.fillColor(value,photo.maskApplied?(photo.maskedColorEstimate||null):quality.colorEstimate));
   if(photo.maskedColorEstimate&&value.colorSource==='photo-estimate')value.colorMethod='garment-mask';
   delete value.maskedColorEstimate;delete value.maskApplied;
   value.visualSignature=quality.signature;value.visualAspect=quality.aspect;
   delete value.localChoices;delete value.indexedAt;
   if(choice){
    applyLocalChoice(value,choice,true);
    Object.assign(value,ClothingDetails.fill(value,choice,choice.details,true));
    value.indexedAt=new Date().toISOString();
   }
   value.localStatus=choice?'Crop checked. Suggested details applied.':'Crop saved. Check recognition or adjust the clothing details.';
   // Saved garments require the same native IndexedDB row CAS as Adjust:
   // another tab may have edited/deleted the row while this crop was open.
   // Unsaved captures remain drafts in their original owner's private DB.
   if(expectedSavedCropRow)await saveEditedGarment(value,expectedSavedCropRow);
   else await commitReviewedDraftCAS([
    {before:expectedDraftCropRow,after:value}
   ],assertCrop);
   // An old transaction completion must never mutate a new owner's visible
   // photo, clear its recognition flags or render the wrong wardrobe.
   assertCrop();
   Object.assign(item,value);
   for(const key of ['visualSignature','visualAspect','localChoices','indexedAt','recognitionPhoto','colorMethod','recognitionMemory','confirmedDetails','learningReviewedWeek','weeklySuggestion'])
    if(!(key in value))delete item[key];
   render();
  }
 }).catch(error=>{
  // A revoked editor cannot display errors on a different signed-in owner.
  try{assertCrop();message(String(error?.message||error).includes(
   'CORRECTION10_STALE_SAVED_GARMENT_REOPEN_EDITOR')
   ?'Another tab changed this saved garment. Your crop was not saved. Reload My Closet, then reopen Crop photo.'
   :String(error?.message||error).includes('CLOSET_STALE_DRAFT_RELOAD_PHOTO_RESULTS')
   ?'Another tab changed this unfinished photograph. Nothing was overwritten. Reload Photo results and reopen Crop photo.'
   :'Could not complete this crop. Your saved photo is kept.');}catch{}
 });
}
function cropButton(item){const button=node('button','Crop photo','secondary');button.type='button';button.disabled=localPending.has(item.id);button.onclick=()=>cropClothingPhoto(item);return button;}
// A photo editor belongs to one exact signed session and IndexedDB handle.
// Reusing the same user ID after logout does NOT grant an old dialog access
// to the newly signed-in UI, wardrobe or success/error notices.
function photoEditorSessionLease(){
 const auth=window.closetAuth,owner=auth?.user?.id,ownerDB=db,
  epoch=captureOperationEpoch;
 const assertCurrent=()=>{
  auth?.assertCurrent?.();
  if(!owner||window.closetAuth!==auth||auth.user?.id!==owner||
     captureOperationEpoch!==epoch||db!==ownerDB||
     ownerDB?.name!=='closet-current-user-'+owner)
   throw Error('CLOSET_PHOTO_EDITOR_SESSION_CHANGED');
  return true;
 };
 return {auth,owner,ownerDB,assertCurrent,current(){
  try{return assertCurrent();}catch{return false;}
 }};
}
// A pending identity suggestion is only a proposal for this exact uncut
// original and row. It is not a reviewed field or permission to save.
function pendingIdentitySuggestion(item){
 const proposal=item.localChoices?.[0];
 if(!item.requiresOwnershipConfirmation||item.scanFailed||item.userAdjusted||
    !proposal||proposal.kind!=='owner-identity-review-v1'||
    !item.id||!item.ownerId||proposal.recordId!==item.id||proposal.ownerId!==item.ownerId||
    !/^[a-f0-9]{64}$/i.test(item.sourceSHA256||'')||
    proposal.sourceSHA256!==item.sourceSHA256||item.originalPhoto?.sha256!==item.sourceSHA256||
    !item.image||item.image!==item.originalPhoto?.image||
    item.outfitSourceId||item.cropBounds||item.segmentHint||item.recognitionPhoto||
    !Object.hasOwn(clothingSchema.types,proposal.category)||
    !(proposal.itemType==='Unknown'||clothingSchema.types[proposal.category].includes(proposal.itemType)))
  return null;
 return {category:proposal.category,itemType:proposal.itemType};
}
function mountPendingIdentitySuggestion(form,item,editorSession,dialog,canApply){
 const proposed=pendingIdentitySuggestion(item),openingImage=item.image;
 if(!proposed)return null;
 const box=node('div',null,'recognition-review-suggestion');
 box.append(node('p','Photo suggests '+proposed.category+
  (proposed.itemType==='Unknown'?' (type not confirmed)':' · '+proposed.itemType)+
  '. Compare with your original photograph. Applying this suggestion does not save it.','fine'));
 const use=node('button','Use suggested identity','secondary');use.type='button';
 use.onclick=()=>{
  if(!editorSession.current()||!dialog.open||!use.isConnected||!canApply()||
     !batch.includes(item)||localPending.has(item.id)||item.image!==openingImage)return;
  // The editor sets a transient userAdjusted flag while open. Recheck the
  // same persisted proposal without treating that flag as approval.
  const now=pendingIdentitySuggestion({...item,userAdjusted:false});
  if(!now||now.category!==proposed.category||now.itemType!==proposed.itemType)return;
  const category=form.querySelector('select[aria-label="Main category"]');
  const type=form.querySelector('select[aria-label="Item type"]');
  if(!category||!type)return;
  if(category.value!==now.category){
   category.value=now.category;
   category.dispatchEvent(new Event('input',{bubbles:true}));
  }
  if(now.itemType!=='Unknown'){
   type.value=now.itemType;
   type.dispatchEvent(new Event('input',{bubbles:true}));
  }
  use.disabled=true;
 };
 box.append(use);form.prepend(box);return use;
}
function adjustPhoto(item){
 if(stream||cameraOpening)stopCamera();
 const dialog=document.createElement('dialog');dialog.className='photo-adjust clothing-editor';
 let dirty=false;
 const markDirty=()=>{dirty=true;};
 const form=node('form'),draft=structuredClone(item),collect=clothingFields(form,draft,markDirty);
 form.addEventListener('input',markDirty);form.addEventListener('change',markDirty);
 const editorSession=photoEditorSessionLease();
 if(batch.includes(item)&&!items.some(x=>x.id===item.id))
  mountPendingIdentitySuggestion(form,item,editorSession,dialog,()=>!save.disabled);
 const evidence=item.recognitionDiagnostics?.outerwearRecovery;
 if(evidence?.outerwearReviewSuggested&&draft.category!=='Outerwear'){
  const suggestion=node('div',null,'recognition-review-suggestion');
  const proposedType=evidence.fullCatalogEvidence?.whole?.top?.[0]?.type;
  const agreedType=proposedType&&proposedType===evidence.fullCatalogEvidence?.confirmation?.top?.[0]?.type?proposedType:null;
  suggestion.append(node('p',agreedType?'Two photo checks suggest Outerwear ('+agreedType+'). Review the picture; the specific type will remain unconfirmed.':'Two photo checks suggest Outerwear. Confirm against the picture before applying.','fine'));
  const use=node('button','Use Outerwear category','secondary');use.type='button';
  use.onclick=()=>{
   draft.category='Outerwear';draft.itemType='Unknown';
   const category=form.querySelector('select[aria-label="Main category"]');
   if(category){category.value='Outerwear';category.dispatchEvent(new Event('input',{bubbles:true}));}
   const type=form.querySelector('select[aria-label="Item type"]');if(type)type.value='Unknown';
   use.disabled=true;
  };
  suggestion.append(use);form.prepend(suggestion);
 }
 const save=node('button','Save changes','primary'),cancel=node('button','Cancel','secondary'),remove=node('button','Remove photo','secondary');
 // Keep feedback outside the inert form so it remains visible and announced
 // throughout the pending operation, including on small scrolling dialogs.
 const operationStatus=node('p',null,'fine photo-operation-status');
 operationStatus.setAttribute('role','status');
 operationStatus.setAttribute('aria-live','polite');
 operationStatus.setAttribute('aria-atomic','true');
 operationStatus.style.cssText='position:sticky;bottom:0;z-index:3;margin:0;background:#fff;overflow-wrap:anywhere';
 const setPhotoOperation=(pending,text='')=>{
  if(pending){save.disabled=true;form.inert=true;}
  else{save.disabled=false;form.inert=false;}
  operationStatus.textContent=text;
 };
 const reportPhotoOperationError=text=>{setPhotoOperation(false,text);message(text);};
 const closePhotoEditor=()=>{
  if(save.disabled)return;
  if(!editorSession.current()||!dirty||confirm('Discard your unsaved clothing changes?'))dialog.close();
 };
 cancel.type=remove.type='button';cancel.onclick=closePhotoEditor;
 dialog.oncancel=event=>{event.preventDefault();closePhotoEditor();};
 // PHOTO120 only for actual *unsaved* camera captures, not a saved-piece edit.
 // Owner must explicitly confirm category/type/color and garment source before
 // the separately SHA-proven atomic research commit. Never auto-check them.
 const reviewedCapture120=reviewedSave120Active&&!items.some(x=>x.id===item.id);
 let reviewConfirmed120=null,garmentConfirmed120=null;
 let previewConfirmed120=null,preparedPreview120=null;
 if(reviewedCapture120){
  const confirmBox=node('div',null,'reviewed-save120-confirmation');
  confirmBox.style.cssText='border:1px solid #a7b5ce;border-radius:10px;padding:12px;margin:12px 0;background:#f5f7fc;min-width:0';
  const help=node('p','Review the original photograph above. Confirm the garment category, type and color before saving privately.','fine');
  confirmBox.append(help);
  const reviewLabel=node('label'),reviewCheck=node('input');
  reviewCheck.type='checkbox';reviewCheck.required=true;
  reviewCheck.setAttribute('aria-label','I verified the category, clothing type and color');
  reviewLabel.append(reviewCheck,document.createTextNode(' I verified the category, clothing type and color'));
  confirmBox.append(reviewLabel);reviewConfirmed120=reviewCheck;
  const sourceLabel=node('label'),sourceCheck=node('input');
  sourceCheck.type='checkbox';sourceCheck.required=true;
  const multi=!!(item.outfitSourceId||item.cropBounds||item.segmentHint);
  sourceCheck.setAttribute('aria-label',multi?'I reviewed this specific separated garment':'I confirmed this photo shows one garment');
  sourceLabel.append(sourceCheck,document.createTextNode(multi?
   ' I reviewed this specific separated garment':' I confirmed this photo shows one garment'));
  confirmBox.append(sourceLabel);garmentConfirmed120=sourceCheck;
  // The full camera original is already visible above. For originals too
  // large to fit in the normal wardrobe display field, offer a derived local
  // preview. It is not a garment cutout or evidence of fitted 3D.
  if(!multi&&item.sourceHashVerified===true&&
     typeof item.originalPhoto?.image==='string'&&
     item.originalPhoto.image.length>3_000_000&&
     item.image===item.originalPhoto.image){
   const prepare=node('button','Prepare smaller display photo','secondary');
   prepare.type='button';
   const img=node('img');img.hidden=true;
   img.style.cssText='max-width:160px;max-height:180px;object-fit:contain;display:block';
   img.alt='Locally generated wardrobe display of your full original photograph';
   const note=node('p','Prepare and inspect the smaller display photo before saving; the full original will be preserved.','fine');
   const label=node('label'),check=node('input');
   check.type='checkbox';check.disabled=true;check.required=true;
   check.setAttribute('aria-label','I verified that the smaller display photo matches this original');
   label.append(check,document.createTextNode(
    ' I verified that this smaller display is the same photograph, not another garment'));
   previewConfirmed120=check;
   prepare.onclick=async()=>{
    if(!editorSession.current()||!batch.includes(item)||!dialog.open)return;
    prepare.disabled=true;check.checked=false;check.disabled=true;
    preparedPreview120=null;
    const source=item.originalPhoto?.image,sourceSHA=item.sourceSHA256;
    try{
     const prepared=await prepareReviewedPhoto119Display(source,sourceSHA);
     editorSession.assertCurrent();
     if(!dialog.open||!batch.includes(item)||item.originalPhoto?.image!==source||
        item.sourceSHA256!==sourceSHA)throw Error('Source changed during preview');
     preparedPreview120=prepared;img.src=prepared.image;img.hidden=false;
     check.disabled=false;
     note.textContent='Inspect this local preview, then check its own confirmation. The full camera original stays unchanged.';
    }catch{
     if(!editorSession.current())return;
     img.hidden=true;
     note.textContent='Display preview unavailable. Original remains in Photo results; retry without saving.';
    }finally{if(editorSession.current()&&prepare.isConnected)prepare.disabled=false;}
   };
   confirmBox.append(prepare,img,note,label);
  }
  form.append(confirmBox);
 }
 // CORRECTION10: opening and canceling Adjust must not mutate the saved
 // garment or turn unconfirmed classification into human review. Snapshot
 // the exact original row BEFORE any dialog work for atomic stale-tab CAS.
 const correction10=new URLSearchParams(location.search).get('nativeCorrection10')==='research'&&
  new URLSearchParams(location.search).get('nativeIndex07')==='research'&&
  new URLSearchParams(location.search).get('nativeLossless04')==='research';
 // Saved photos require the exact opening-row CAS even outside CORRECTION10
 // research mode. Never silently overwrite another tab's edited original.
 const expectedSavedRow=items.some(x=>x.id===item.id)?structuredClone(item):null;
 const expectedDraftRow=!expectedSavedRow&&batch.some(x=>x.id===item.id)?structuredClone(item):null;
 const wasAdjusted=item.userAdjusted,wasScanning=localPending.has(item.id);
 if(!correction10)item.userAdjusted=true;
 remove.onclick=async()=>{if(save.disabled)return;try{
   editorSession.assertCurrent();
   if(expectedSavedRow){
    if(!confirm('Delete this closet piece? It will also be removed from saved outfits and the current outfit draft. Other pieces and outfit names will be kept.'))return;
    editorSession.assertCurrent();setPhotoOperation(true,'Removing photo…');
    await removeItem(item.id,expectedSavedRow);
   }
   else if(expectedDraftRow){
    setPhotoOperation(true,'Removing photo…');
    await persistDraft({required:true,mode:'remove',expected:expectedDraftRow});
   }
   else throw Error('CLOSET_STALE_DRAFT_RELOAD_PHOTO_RESULTS');
   editorSession.assertCurrent();
   items=items.filter(x=>x.id!==item.id);batch=batch.filter(x=>x.id!==item.id);
   sessionCapturedIds.delete(item.id);failedDraftCaptures.delete(item.id);
   if(expectedSavedRow){
    if(typeof invalidateStylistAfterWardrobeEdit==='function')invalidateStylistAfterWardrobeEdit();
    await refreshOutfitsAfterGarmentDeletion(editorSession.assertCurrent);
   }
   editorSession.assertCurrent();dialog.close();render();
  }catch(error){if(!editorSession.current())return;
   reportPhotoOperationError(error?.message==='CLOSET_STALE_DELETE_REOPEN_EDITOR'?
   'This clothing piece changed in another tab. Reload My Closet before removing it.':
   'This pending photo changed or could not be removed. Nothing else was deleted. Reload Photo results and try again.');}};
 form.onsubmit=async event=>{
  event.preventDefault();if(save.disabled)return;
  setPhotoOperation(true,'Saving changes…');
  try{
  editorSession.assertCurrent();
  const value={...collect(),name:(typeof draft.name==='string'?draft.name.trim():'')||
   (draft.itemType&&draft.itemType!=='Unknown'?draft.itemType:'Closet piece'),savedAt:new Date().toISOString(),userAdjusted:true,requiresOwnershipConfirmation:false};
  if(typeof captureProof01Active!=='undefined'&&captureProof01Active&&
     (!captureProofOwner()||item.ownerId&&item.ownerId!==captureProofOwner()))
   throw Error('Owner changed. Sign in again before saving this photo.');
  // Suggestions are pending-review metadata, never saved owner facts.
  delete value.localChoices;
  if(typeof ClothingMemory!=='undefined')Object.assign(value,ClothingMemory.confirm(value));
  // COLOR41: Save does not prove an AI-estimated color was changed by the user.
  // clothingFields itself marks colorSource='user' on explicit color input.
  if(typeof reviewedCapture120!=='undefined'&&reviewedCapture120){
   if(!reviewConfirmed120?.checked||!garmentConfirmed120?.checked)
    throw Error('Confirm the photographed garment and its category, type and color.');
   const {owner,auth,ownerDB}=editorSession;
   if(!owner||!auth||!editorSession.current()||
      $('authGate')?.hidden!==true||$('appShell')?.hidden!==false||
      !batch.includes(item))
    throw Error('The private camera draft or signed-in account changed.');
   const multi=!!(item.outfitSourceId||item.cropBounds||item.segmentHint);
   const review={
    confirmed:true,recordId:item.id,originalSHA256:item.sourceSHA256,
    category:value.category,itemType:value.itemType,color:value.color,
    // The native atomic writer must receive the editor's submitted details,
    // not the original draft's older metadata. No source fields are included.
    ...(nativeCanonical167Active?{wardrobeDetails:{
     sleeveLength:value.sleeveLength,pattern:value.pattern,fit:value.fit,
     seasons:[...value.seasons],brand:value.brand,size:value.size,
     material:value.material,occasion:value.occasion,notes:value.notes||''
    }}:{}),
    name:value.name,singleGarmentConfirmed:!multi&&garmentConfirmed120.checked,
    instanceConfirmed:multi&&garmentConfirmed120.checked,
    ...(multi?{cutoutSHA256:item.segmentHint?.cutoutSHA256}:{}),
   };
   // M139: do not mutate the persisted original-only draft. PHOTO119
   // atomically admits the SHA/owner-confirmed display replacement after
   // comparing the untouched durable original and rechecking the live lease.
   let recordForReview=item;
   if(previewConfirmed120){
    if(!previewConfirmed120.checked||!preparedPreview120)
     throw Error('Inspect and confirm the smaller display photo before saving.');
    review.previewConfirmed=true;
    review.previewSHA256=preparedPreview120.sha256;
    recordForReview={...structuredClone(item),image:preparedPreview120.image,
     displayPreviewReceipt:{schema:'photo119-owner-display-preview/v1',
      ownerId:owner,originalSHA256:item.sourceSHA256,
      previewSHA256:preparedPreview120.sha256,displayOnly:true}};
   }
   // P119 is the only writer for this research-only newly captured piece.
   // It independently re-hashes original JPEG (+ cutout JPEG for multi),
   // rechecks the actual saved owner draft and wardrobe *inside* the IDB
   // transaction, and atomically inserts the reviewed item/removes its draft.
   const liveOwner=()=>editorSession.current()&&
     ownerDB?.name==='closet-current-user-'+owner&&
     $('authGate')?.hidden===true&&$('appShell')?.hidden===false?owner:null;
   const assertLease=()=>{
    auth.assertCurrent?.();
    return liveOwner()===owner&&batch.includes(item)&&
     dialog.isConnected&&dialog.open&&
     reviewConfirmed120.checked&&garmentConfirmed120.checked&&
     (!previewConfirmed120||(previewConfirmed120.checked&&!!preparedPreview120));
   };
   const {commitHumanReviewedPhoto119}=await (nativeCanonical167Active
    ?import('./native-reviewed-private-save-167.mjs')
    :import('../research/manual-reviewed-private-save-119/reviewed-source-commit.mjs'));
   editorSession.assertCurrent();
   const result=await queued(()=>commitHumanReviewedPhoto119({
    db:ownerDB,ownerId:owner,currentOwner:liveOwner,record:recordForReview,review,assertLease
   }));
   editorSession.assertCurrent();
   if(!result.saved)throw Error('Original photograph or garment review could not be verified; nothing was saved.');
   // Do not duplicate or overwrite P119's already-atomic owner draft update.
   // Reload the actual committed wardrobe entry, not local AI proposals.
   const stored=await new Promise((resolve,reject)=>{
    const request=ownerDB.transaction('items','readonly').objectStore('items').get(item.id);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
   });
   editorSession.assertCurrent();
   if(!stored||stored.ownerId!==owner||stored.sourceSHA256!==item.sourceSHA256)
    throw Error('Saved garment needs a safe wardrobe reload.');
   if(!items.some(x=>x.id===item.id))items.push(normalizeClothing(stored));
   batch=batch.filter(x=>x.id!==item.id);
   await nativeIndex07Refresh();
   editorSession.assertCurrent();
   dialog.close();render();scheduleMemoryReview();
   message('Reviewed '+stored.itemType+' · '+stored.color+' saved to your private closet. Original photograph preserved.');
   return;
  }
  await savePiece(value,batch.filter(x=>x.id!==item.id),{expectedSavedRow,expectedDraftRow});
  editorSession.assertCurrent();
  const existing=items.find(x=>x.id===item.id);if(existing)Object.assign(existing,value);else items.push(value);
  // savePiece already atomically removed only the reviewed persisted draft.
  // NEVER follow it with a blind whole-batch persistDraft rewrite.
  batch=batch.filter(x=>x.id!==item.id);dialog.close();render();scheduleMemoryReview();
 }catch(error){
  // This editor cannot report a late old-owner failure to a newly signed
  // account, even if its native transaction committed before revocation.
  if(!editorSession.current())return;
  reportPhotoOperationError(typeof reviewedCapture120!=='undefined'&&reviewedCapture120?'Reviewed garment was not saved. '+String(error.message||error)+
   ' Your original photo remains available for review.':
   correction10?'Saved garment not overwritten. '+String(error.message||error)+
   '. Reopen Adjust to review the latest clothing details.':
   String(error?.message||error).includes('CLOSET_REVIEWED_PAYLOAD_CHANGED')?
    'Clothing details changed during saving. Nothing was overwritten. Reopen Adjust and review the latest details.':
   String(error?.message||error).includes('CLOSET_STALE_DRAFT_REOPEN_EDITOR')?
    'This unfinished photo changed in another tab. Nothing was overwritten. Reload Photo results, then reopen Adjust.':
   String(error?.message||error).includes('CLOSET_STALE_SAVED_GARMENT_REOPEN_EDITOR')?
    'Another tab changed this garment. Your changes were not saved. Reload My Closet, then reopen Adjust details.':
   String(error?.message||error).includes('CLOSET_ALREADY_SAVED_RELOAD_WARDROBE')?
    'This photo was already saved in another tab. Reload My Closet and review the existing piece.':
   String(error?.message||error).includes('CLOSET_IDENTICAL_SAVED_PHOTO_REQUIRES_OWNER_REVIEW')?
    'This original photo is already linked to a saved closet piece. Nothing new was saved and your photo is still in Photo results. Review the existing item in My Closet; separate garments from one photo need owner item review.':
   'Could not save changes. Try again.');
 }};
 dialog.onclose=()=>{if(editorSession.current()&&batch.includes(item)&&!wasAdjusted){item.userAdjusted=false;if(wasScanning&&item.localAnalyzed&&!localPending.has(item.id)){item.localAnalyzed=false;queueAutomatic(item);}}dialog.remove();};
 const actions=node('div',null,'actions');actions.append(save,cancel,remove);form.append(actions);dialog.append(form,operationStatus);document.body.append(dialog);dialog.showModal();
 // An explicit research URL can mount the original M1 comparison policy in
 // the genuine native owner Photo Results editor. Its output only changes
 // UNSAVED select fields. M3 canonical JPEG/owner-review/IDB CAS remains writer.
 if(typeof mission4Dual82Active!=='undefined'&&mission4Dual82Active){
  const status=node('p','Optional two-model comparison is loading. Nothing is automatically saved.','fine');
  form.prepend(status);
  import('./m4-dual-review-1054.mjs').then(({mountMission4DualReview1054})=>
   mountMission4DualReview1054({
    form,dialog,item,draft,editorSession,
    getItems:()=>items,getBatch:()=>batch,
    getDb:()=>db,getEpoch:()=>captureOperationEpoch,
    getAuth:()=>window.closetAuth,getSchema:()=>clothingSchema,
    saving:()=>save.disabled
   })
  ).then(()=>{
   if(dialog.open&&editorSession.current())
    status.textContent='Optional local two-model research. You must still inspect the original photo and explicitly confirm before saving.';
  }).catch(()=>{
   if(dialog.open&&editorSession.current())
    status.textContent='Two-model research unavailable for this private photo. Use the normal manual Adjust fields; nothing was changed or saved.';
  });
 }
}
function renderRecognitionNotice(){
 const notice=$('recognitionNotice');if(!notice)return;
 const loading=recognitionState.phase==='loading',saveFailed=recognitionState.phase==='save-failed',failed=(recognitionState.phase==='failed'||saveFailed)&&batch.some(x=>!x.localAnalyzed),pending=localPending.size;
 notice.hidden=!loading&&!failed&&!pending;
 if(notice.hidden)return;
 $('recognitionLabel').textContent=failed?(saveFailed?'Couldn’t save this piece':'Photo scanner couldn’t start'):loading?(recognitionState.percent===null?'Preparing scanner…':recognitionState.percent>=100?'Finishing setup…':'Downloading scanner · '+recognitionState.percent+'%'):'Checking '+pending+' photo'+(pending===1?'':'s')+'…';
 $('recognitionHint').textContent=failed?(saveFailed?'Keep this page open. Check available device storage, then try again or tap Adjust.':'Your photos are kept. Try again, or tap Adjust on any photo.'):loading?'First use needs a download. Your photos are kept.':'Results appear below automatically.';
 $('retryRecognition').hidden=!failed;
 const progress=$('recognitionProgress');progress.hidden=!loading;
 if(loading){if(recognitionState.percent===null)progress.removeAttribute('value');else progress.value=recognitionState.percent;}
}
/**
 * PHOTO122 user-initiated research-only shortcut from the ACTUAL confirmed
 * original-photo result card to the existing native Style My New Clothes.
 * The style controller independently re-hashes each private wardrobe JPEG.
 * Never guess 3 looks if the owned closet lacks compatible pieces.
 */
async function styleJustReviewedPhoto122(itemId,expectedSHA,{fromCloset123=false,cutout124=false}={}){
 if(!reviewedStyle122Active)throw Error('PHOTO122 explicit opt-in required');
 if(fromCloset123&&!reviewedCloset123Active)
  throw Error('PHOTO123 saved closet styling requires explicit research opt-in');
 if(cutout124&&(!fromCloset123||!reviewedCutout124Active))
  throw Error('PHOTO124 source-bound cutout needs independent research opt-in');
 const auth=window.closetAuth,owner=auth?.user?.id,originalDb=db,epoch=captureOperationEpoch;
 const live=()=>owner&&window.closetAuth===auth&&auth.user?.id===owner&&
  db===originalDb&&db?.name==='closet-current-user-'+owner&&captureOperationEpoch===epoch&&
  $('authGate')?.hidden===true&&$('appShell')?.hidden===false;
 if(!live())throw Error('Private signed-in wardrobe unavailable');
 const tracked=items.find(row=>row.id===itemId&&row.ownerId===owner&&
  row.sourceSHA256===expectedSHA);
 if(!tracked||(!fromCloset123&&(!sessionCapturedIds.has(itemId)||batch.some(x=>x.id===itemId)))||
    (fromCloset123&&batch.some(x=>x.id===itemId)))
  throw Error('Reviewed original is not in your saved closet');
 const persisted=await new Promise((resolve,reject)=>{
  try{
   const q=originalDb.transaction('items','readonly').objectStore('items').get(itemId);
   q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(Error('Private saved garment unavailable'));
  }catch{reject(Error('Private saved garment unavailable'));}
 });
 if(!live()||!persisted||persisted.ownerId!==owner||
    persisted.sourceHashVerified!==true||persisted.ownerReviewed!==true||
    persisted.userAdjusted!==true||
    (fromCloset123&&(persisted.sourcePhotoOriginal!==true||
      persisted.reviewProvenance!=='explicit-owner-claim-not-independent-review-evidence'||
      (!cutout124&&persisted.singleGarmentVerified!==true)))||
    (cutout124&&(
      persisted.singleGarmentVerified!==false||
      persisted.humanReviewedSource!==true||
      persisted.confirmedCategory!==true||persisted.confirmedColor!==true||
      persisted.colorSource!=='user'||persisted.multipleGarments===true||
      persisted.segmentHint?.ownerReviewedInstance!==true||
      persisted.segmentHint?.verified!==true||
      persisted.segmentHint?.clipped===true||
      persisted.segmentHint?.originalSHA256!==expectedSHA||
      persisted.segmentHint?.cutoutSHA256!==persisted.cutoutSHA256||
      !/^[a-f0-9]{64}$/.test(persisted.cutoutSHA256||'')||
      persisted.cutoutSHA256===expectedSHA||
      !persisted.segmentHint?.cutoutImage||
      persisted.segmentHint.cutoutImage===persisted.originalPhoto?.image||
      !persisted.outfitSourceId))||
    persisted.sourceSHA256!==expectedSHA||
    persisted.originalPhoto?.sha256!==expectedSHA||
    (!cutout124&&persisted.originalPhoto?.image!==persisted.image)||
    (cutout124&&persisted.image!==persisted.originalPhoto?.image&&
      persisted.image!==persisted.segmentHint?.cutoutImage)||
    persisted.category==='Uncategorized'||persisted.itemType==='Unknown'||
    !persisted.color||persisted.color==='Unknown')
  throw Error('Saved owner garment or original JPEG changed; reopen My Closet');
 // The native wardrobe bridge is the only source of owned clothing IDs.
 // Reopen/re-hash this saved snapshot before selecting a pinned new garment.
 await nativeIndex07Refresh();
 if(!live())throw Error('Owner signed out while refreshing the saved closet');
 const panel=window.styleOwnedLive03Bridge;
 if(!panel?.selectGarment||!panel?.generate)
  throw Error('Style My New Clothes owner-private viewer is unavailable');
 await panel.selectGarment(itemId);
 if(!live())throw Error('Owner changed while selecting the photographed garment');
 if(window.styleOwnedLive03Bridge!==panel)throw Error('Outfit viewer changed while selecting the photographed garment');
 const suggestions=await panel.generate();
 if(!live()||window.styleOwnedLive03Bridge!==panel)throw Error('Owner or outfit viewer changed while creating outfit choices');
 // PHOTO124: the existing native Style panel must actually show the SECOND
 // SHA-256-verified instance cutout, never silently show the full original
 // or fabricate 3D surfaces for an unverified garment.
 if(cutout124&&document.querySelector('#styleOwned03Pinned img')?.getAttribute('src')!==
    persisted.segmentHint.cutoutImage)
  throw Error('Visible reviewed cutout was not independently verified for 2D styling');
 if(!live()||panel.status()?.pinnedId!==itemId||
    suggestions?.combinations?.some(look=>look.pinnedId!==itemId))
  throw Error('Pinned item or owner changed while creating outfit choices');
 switchView('stylist');
 const count=suggestions?.combinations?.length||0;
 if(count<3)message('Your saved photo is pinned. '+count+
  ' complete owned outfits are available; add compatible clothes to reach three.');
 return Object.freeze({pinnedId:itemId,lookCount:count,
  originalSHA256Verified:panel.status().sourceSHA256Verified===true,
  familyAlpha:'HOLD',releaseAuthorized:false});
}
// The visible photo-retry callback must never update a new signed-in
// account, including a new session with the same owner ID.
function ownerFailedPhotoRetryLease(item){
 const auth=window.closetAuth,owner=auth?.user?.id,ownerDB=db,
  epoch=captureOperationEpoch;
 const current=()=>{
  if(typeof owner!=='string'||!owner||window.closetAuth!==auth||
     auth.user?.id!==owner||ownerDB!==db||
     ownerDB?.name!=='closet-current-user-'+owner||
     captureOperationEpoch!==epoch||!batch.includes(item)||
     item.ownerId!==owner||$('authGate')?.hidden!==true||
     $('appShell')?.hidden!==false)return false;
  try{auth.assertCurrent?.();return true;}catch{return false;}
 };
 const assert=()=>{if(!current())throw Error('Previous signed-owner photo retry cancelled');};
 assert();
 return {current,assert};
}
async function retryFailedPhotoFromCard(item,button){
 let lease;
 try{lease=ownerFailedPhotoRetryLease(item);}catch{return;}
 if(!button.isConnected)return;
 if($('discard')?.disabled)return message('Finish discarding unfinished photographs before retrying a private photo save.');
 // The same unfinished original can be rendered in two grids or re-rendered
 // during a required storage retry. Scope one flight to its exact owner lease.
 const flights=retryFailedPhotoFromCard.pending??=new Map();
 const existing=flights.get(item.id);
 if(existing?.lease.current()){
  existing.buttons.add(button);button.disabled=true;return;
 }
 const flight={lease,buttons:new Set([button])};flights.set(item.id,flight);
 button.disabled=true;
 let failed=false;
 try{
  lease.assert();
  await retryUncommittedCapture(item);
  lease.assert();
 }catch{
  // A browser exception may contain original JPEG details. Show no raw text.
  // The required private commit remains UNSAVED until independently confirmed.
  if(lease.current()&&[...flight.buttons].some(control=>control.isConnected)){
   message('Photo is still not saved. Check device storage, then retry from Photo results. Keep this page open to retain the photo.');
   failed=true;
  }
 }finally{
  if(flights.get(item.id)===flight)flights.delete(item.id);
  if(lease.current()&&button.isConnected)button.disabled=false;
  if(lease.current()){
   for(const control of flight.buttons)if(control!==button&&control.isConnected)control.disabled=false;
   if(failed)render();
  }
 }
}
// Only a verified original with a failed *required* IndexedDB commit may be
// recovered by this action. Re-hash its preserved original before retrying,
// never create another review item, and never cross a signed-owner session.
async function retryUncommittedCapture(item){
 // Pin the exact initiating auth object and epoch, not just the owner ID.
 const auth=window.closetAuth,owner=captureProofOwner(),ownerDB=db,
  epoch=captureOperationEpoch;
 const sameOwner=()=>{
  if(!owner||window.closetAuth!==auth||auth?.user?.id!==owner||
     ownerDB!==db||ownerDB?.name!=='closet-current-user-'+owner||
     captureOperationEpoch!==epoch||captureProofOwner()!==owner)return false;
  try{auth.assertCurrent?.();return true;}catch{return false;}
 };
 const valid=()=>sameOwner()&&
  batch.includes(item)&&!items.some(x=>x.id===item.id)&&
  failedDraftCaptures.has(item.id)&&
  !localPending.has(item.id)&&
  item.ownerId===owner&&item.sourceHashVerified===true&&
  item.originalPhoto?.image===item.image&&
  item.originalPhoto?.sha256===item.sourceSHA256;
 if(!valid())throw Error('The unsaved photograph or signed-in account changed. Nothing was saved.');
 const proof={
  image:item.image,originalPhoto:item.originalPhoto,
  sourceSHA256:item.sourceSHA256,sourceHashVerified:true
 };
 const mod=await captureProof01Module();
 if(!valid()||!await mod.verifyStoredCanonical(proof)||!valid())
  throw Error('Original photo integrity or signed-in account could not be verified.');
 const saved=await candidate(item.image,{sourceProof:proof,requireDraftCommit:true});
 if(!saved||!sameOwner()||!batch.includes(item)||failedDraftCaptures.has(item.id))
  throw Error('The photograph or signed-in account changed before private saving completed.');
 render();
 message('Original photograph saved privately on this device. Review the garment details before adding it to your closet.');
 return true;
}
function renderPhotoResults(grid,results){
 grid.replaceChildren();
 if(!results.length){const box=node('div',null,'empty');box.append(node('h3','Your photos appear here'),node('p','Take a photo to add your first piece.'));grid.append(box);return;}
 for(const item of results){
  const card=node('article',null,'card photo-result'),image=node('img');image.src=item.image;image.alt=item.name||'Clothing photo';
  const body=node('div',null,'card-body'),pending=localPending.has(item.id),saved=items.some(x=>x.id===item.id),known=item.category!=='Uncategorized';
  const title=item.name||(known&&item.itemType&&item.itemType!=='Unknown'?item.itemType:known?item.category:'Clothing photo');
  const needsDraftRetry=!saved&&typeof batch!=='undefined'&&batch.includes(item)&&
   typeof failedDraftCaptures!=='undefined'&&failedDraftCaptures.has(item.id);
  const state=pending?'checking':saved?'saved':needsDraftRetry||item.saveFailed||item.scanFailed?'error':item.possibleDuplicate?'review':known&&item.localAnalyzed&&item.requiresOwnershipConfirmation?'ready':'review';
  const label=pending?(recognitionState.activeId===item.id&&localReady?'Checking…':'Waiting…'):saved?(item.itemType==='Unknown'&&item.color?'Saved · refine type':'Saved'):needsDraftRetry?'Photo not saved on this device':item.saveFailed?'Not saved':item.scanFailed?'Scanner unavailable':item.possibleDuplicate?'Check duplicate':state==='ready'?'Ready to add':known?'Needs review':item.color?'Color found · confirm garment':'Needs a clearer photo';
  body.append(node('span',label,'photo-status '+state),node('h3',title));
  const intakeIndex=typeof galleryIntake!=='undefined'?galleryIntake?.rows.findIndex(row=>row.itemId===item.id):-1;
  if(intakeIndex>=0)body.append(node('p','Photo '+(intakeIndex+1),'fine'));
  if(known)body.append(node('p',[item.category,item.itemType,item.color].filter(x=>x&&x!=='Unknown').join(' · '),'photo-category'));
  else if(!pending)body.append(node('p',item.color?'Color: '+item.color+' · confirm the garment category.':item.scanFailed?'Try again, or add the details with Adjust.':'Retake this item, or add its details with Adjust.','fine'));
  const extra=[item.pattern,item.sleeveLength,item.fit,...(item.seasons||[])].filter(x=>x&&x!=='Unknown'&&x!=='Not applicable');
  if(extra.length){const details=node('details',null,'photo-extra');details.append(node('summary','More details'),node('p',extra.join(' · ')));body.append(details);}
  if(!pending&&!saved&&item.possibleDuplicate)body.append(node('p','Compare with your closet before adding.','fine'));
  if(needsDraftRetry&&item.ownerId===captureProofOwner()&&
     item.sourceHashVerified===true&&item.originalPhoto?.image===item.image&&
     item.originalPhoto?.sha256===item.sourceSHA256){
   body.append(node('p','Device storage did not confirm this photo. Free space, then retry saving before leaving this page.','fine'));
   const retry=node('button','Retry saving photo','secondary retry-private-draft');
   retry.type='button';retry.dataset.itemId=item.id;
   retry.setAttribute('aria-label','Retry saving this unsaved original photograph privately');
   retry.onclick=()=>retryFailedPhotoFromCard(item,retry);
   const flight=retryFailedPhotoFromCard.pending?.get(item.id);
   if(flight?.lease.current()){flight.buttons.add(retry);retry.disabled=true;}
   body.append(retry);
  }
  const adjust=node('button','Adjust','secondary');adjust.type='button';adjust.onclick=()=>adjustPhoto(item);body.append(adjust,cropButton(item));
  if(!pending&&!saved&&typeof skipIntakeDraft==='function'&&
     item.sourceHashVerified===true&&!needsDraftRetry){
   const skip=node('button','Skip photo','secondary');skip.type='button';
   skip.onclick=()=>skipIntakeDraft(item,skip);
   body.append(skip);
  }
  // Only a successfully saved, exact owner-reviewed camera original receives
  // the single-tap three-owned-outfits shortcut on the REAL Photo results card.
  if(typeof reviewedStyle122Active!=='undefined'&&reviewedStyle122Active&&
     saved&&sessionCapturedIds.has(item.id)&&item.ownerReviewed===true&&
     item.sourceHashVerified===true&&item.userAdjusted===true){
   const style=node('button','Get 3 outfits with this piece','secondary');
   style.type='button';style.classList.add('reviewed-style122');
   style.dataset.savedItemId=item.id;
   style.onclick=()=>withOwnerStyleCardAction(item,style,async assertOwner=>{
    assertOwner();
    await styleJustReviewedPhoto122(item.id,item.sourceSHA256);
    assertOwner();
   });
   body.append(style);
  }
  card.append(image,body);grid.append(card);
 }
}
// Weekly memory review updates recognition evidence, not the visible saved
// garment metadata or outfit slots. Refresh only its affected UI surfaces;
// normal user mutations and navigation still use the complete render.
function refreshRecognitionMemorySurfaces(){
 if(startupWardrobeRecoveryCount){renderStartupWardrobeRecovery();return;}
 $('reviewCount').textContent=batch.length;$('closetCount').textContent=items.length;$('sessionCount').textContent=session;
 renderRecognitionNotice();
 const results=[...batch,...items.filter(item=>sessionCapturedIds.has(item.id))];
 renderPhotoResults($('reviewGrid'),results);
 renderPhotoResults($('scanResults'),results);
}
function openSavedClothingEditor(item,{reviewRow,returnFocus}={}){
 const editorLease=ownerWardrobeMutationLease();
 const assertEditor=()=>{editorLease.assertLease();if(!items.includes(item))throw Error('This saved garment is no longer in the signed-owner wardrobe');};
 assertEditor();
 if(document.querySelector('dialog[open]'))return;
 const dialog=document.createElement('dialog');dialog.className='clothing-editor';dialog.style.cssText='border:1px solid #d9ddd2;border-radius:8px;max-width:440px;width:90%;padding:24px';
 {
  // Mobile saved-item editors can otherwise extend past the viewport and
  // their Save/Cancel buttons become covered by scrolling clothing fields.
  // Keep these bounds active on the normal saved-clothing editor.
  dialog.style.boxSizing='border-box';
  dialog.style.width='calc(100vw - 24px)';
  dialog.style.maxWidth='min(440px,calc(100vw - 24px))';
  dialog.style.minWidth='0';
  dialog.style.margin='auto';
  dialog.style.maxHeight='min(90dvh,750px)';
  dialog.style.overflowY='auto';
  dialog.style.overflowX='hidden';
  dialog.style.overscrollBehavior='contain';
  dialog.style.scrollPaddingBottom='12px';
 }const title=node('h2','Adjust clothing details');title.id='savedClothingEditorTitle';dialog.setAttribute('aria-labelledby',title.id);dialog.append(title);
 let dirty=false,saving=false;
 const f=node('form');const draft=structuredClone(item),collect=clothingFields(f,draft,()=>{dirty=true;},{manualOnly:!!reviewRow}),
  expectedSavedRow=structuredClone(item),
  ok=node('button','Save changes','primary'),cancel=node('button','Cancel','secondary');
 f.className='card';f.style.padding='15px';
 if(expectedSavedRow){
  f.style.boxSizing='border-box';f.style.width='100%';
  f.style.maxWidth='100%';f.style.minWidth='0';
 }const editStatus=node('p',null,'fine');editStatus.setAttribute('role','status');editStatus.setAttribute('aria-live','polite');editStatus.style.cssText='grid-column:1 / -1;margin:0;white-space:normal;overflow-wrap:anywhere';
 const protectUnsaved=event=>{if(dirty||saving){event.preventDefault();event.returnValue='';}};window.addEventListener('beforeunload',protectUnsaved);f.addEventListener('input',()=>dirty=true);f.addEventListener('change',()=>dirty=true);
 // Lock only the editable content so the pending/error status stays available.
 // Inert also prevents keyboard edits without changing individual disabled states.
 const editContent=[...f.children].filter(child=>!child.inert);
 const setSaving=value=>{
  saving=value;
  ok.disabled=cancel.disabled=value;
  for(const child of editContent)child.inert=value;
 };
 const closeEditor=()=>{if(saving)return;if(!dirty||confirm('Discard your unsaved clothing changes?'))dialog.close();};
 dialog.addEventListener('cancel',event=>{event.preventDefault();closeEditor();});
 cancel.type='button';cancel.onclick=closeEditor;f.onsubmit=async e=>{e.preventDefault();if(saving)return;try{assertEditor();}catch{return;}setSaving(true);editStatus.textContent='Saving changes…';try{assertEditor();const updated={...collect(),name:draft.name.trim()||'Closet piece'};
  const reviewedRow=typeof reviewRow==='undefined'?null:reviewRow;
  const manual=!!reviewedRow&&!nativeCorrection10Active();
  let durableUpdate;
  if(manual){
   // Preserve untouched legacy values that normalizeClothing projects for display.
   durableUpdate={...reviewedRow};
   const editable=['name','category','color','colorSource','itemType','sleeveLength',
    'pattern','fit','seasons','brand','size','material','occasion','notes'];
   const edited=editable.filter(key=>JSON.stringify(updated[key])!==
    JSON.stringify(key==='name'?(item.name?.trim()||'Closet piece'):item[key]));
   if(!edited.length){dialog.close();return;}
   for(const key of edited)durableUpdate[key]=updated[key];
  }
  // COLOR41: Notes/type edits preserve estimated color provenance; only a
  // direct Color input marks source=user. Still record deliberately reviewed
  // category, subtype, and other *non-color* facts as confirmed learning.
  if(!manual&&typeof ClothingMemory!=='undefined'){
   Object.assign(updated,ClothingMemory.confirm(updated));
   // Object.assign does not transfer deletions from the confirmed copy.
   // Reopen weekly garment learning after deliberately saving an edit.
   delete updated.learningReviewedWeek;
  }
 if(nativeCorrection10Active()){
  updated.userAdjusted=true;updated.requiresOwnershipConfirmation=false;
  // MODEL45: Multi-piece IndexedDB rows may be normalized for display; CAS
  // must compare and write against the EXACT persisted row (not a normalized
  // snapshot). Re-read under the owner's DB; fail closed on conflicting edits.
  const before=expectedSavedRow.sourcePieceKey?await new Promise(resolve=>{
   try{
    assertEditor();const r=editorLease.ownerDB.transaction('items').objectStore('items').get(expectedSavedRow.id);
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null);
   }catch{resolve(null);}
  }):expectedSavedRow;
  assertEditor();
  if(!before||(expectedSavedRow.sourcePieceKey&&
    JSON.stringify(normalizeClothing(before))!==JSON.stringify(expectedSavedRow)))
   throw Error('CORRECTION10_STALE_SAVED_GARMENT_REOPEN_EDITOR');
  // LABELSYNC66 is an isolated opt-in research correction. Exact owner
  // source and CAS checks remain authoritative; only previously generated
  // titles can follow an explicit category/type/color correction.
  if(typeof location!=='undefined'&&new URLSearchParams(location.search).get('correctedName66')==='research'&&
     expectedSavedRow.sourcePieceKey){
   const {syncOwnerGarmentName66}=await import('../research/corrected-name-index-66/owner-label-sync.mjs');
   assertEditor();updated.name=syncOwnerGarmentName66(before,updated).name;
  }
  await queued(()=>{assertEditor();return commitOwnerCorrection10(updated,before,null);});
  assertEditor();await nativeIndex07Refresh();assertEditor();
 }else{
  assertEditor();
  if(manual)await commitSavedGarmentEdit(durableUpdate,reviewedRow,row=>row);
  else await saveEditedGarment(updated,expectedSavedRow);
  assertEditor();
 }
 assertEditor();
 const outfitNeedsReview=typeof currentBoard!=='undefined'&&typeof savedOutfitBoards!=='undefined'&&
  [currentBoard,...savedOutfitBoards].some(board=>outfitSlots.some(slot=>
   board?.slots?.[slot.id]===item.id&&(!slotAllows(slot,updated)||
    (slot.id==='top'&&item.category!=='Dresses'&&updated.category==='Dresses'&&
     outfitSlots.some(other=>(other.id==='bottom'||other.level)&&board.slots[other.id])))));
 Object.assign(item,manual?normalizeClothing({...durableUpdate,name:durableUpdate.name??''}):updated);
 if(typeof invalidateStylistAfterWardrobeEdit==='function')invalidateStylistAfterWardrobeEdit();
 dialog.close();render();
 if(outfitNeedsReview)message('Changes saved. Review outfits using this piece because its placement may have changed.');
 if(!reviewedRow)scheduleMemoryReview();
 }catch(error){
  // A revoked modal may be closed by logout: never show its old error on a new owner's screen.
  try{assertEditor();}catch{return;}
  const errorMessage=error?.name==='QuotaExceededError'?
   'Changes were not saved. Storage is full. Your edits are still here. Free space, then try Save changes again.':
   error?.name==='AbortError'?
   'Saving was interrupted. Your edits are still here. Try Save changes again.':expectedSavedRow?
   String(error.message||error).includes('CORRECTION10_STALE_SAVED_GARMENT')?
    'Another tab changed this garment. Your edits were not saved. Reload the page, then reopen Adjust details.':
    'Changes were not saved. Check the original photo and sign-in, then reopen Adjust details.':
   'Changes could not be saved.';
  editStatus.textContent=errorMessage;message(errorMessage);
  setSaving(false);}};/* Saved editor actions */{
  const actionRow=node('div',null,'actions native-correction10-actions');
  actionRow.style.cssText='position:sticky;bottom:0;z-index:3;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;background:#fff;padding:12px 3px max(12px,env(safe-area-inset-bottom,0px));border-top:1px solid #d9ddd2;min-width:0';
  for(const button of [ok,cancel]){
   button.style.minHeight='52px';button.style.width='100%';
   button.style.padding='10px 6px';button.style.whiteSpace='normal';
  }
  actionRow.append(editStatus,ok,cancel);f.append(actionRow);
 }
 dialog.append(f);document.body.append(dialog);dialog.onclose=()=>{window.removeEventListener('beforeunload',protectUnsaved);dialog.remove();
 try{assertEditor();}catch{return;}
 const restoreFocus=()=>{if(returnFocus){returnFocus();return;}if($('closet').hidden||$('appShell').hidden||document.querySelector('dialog[open]'))return;const card=[...document.querySelectorAll('#closetGrid .card')].find(card=>card.dataset.itemId===item.id);(card?.querySelector('[data-action=edit-clothing]')||$('search')).focus({preventScroll:true});};
 restoreFocus();requestAnimationFrame(()=>{if(document.activeElement===document.body)restoreFocus();});
 };dialog.showModal();
}
function render(){
 if(typeof syncWardrobeQuality==='function')syncWardrobeQuality();
 if(startupWardrobeRecoveryCount){renderStartupWardrobeRecovery();return;}
 const previousFocus=document.activeElement,focusedCard=previousFocus?.closest?.('#closetGrid .card'),
  focusedItemId=focusedCard?.dataset.itemId,focusedAction=previousFocus?.dataset?.action;
 $('reviewCount').textContent=batch.length;$('closetCount').textContent=items.length;$('sessionCount').textContent=session;
 renderRecognitionNotice();
 const results=[...batch,...items.filter(item=>sessionCapturedIds.has(item.id))];
 renderPhotoResults($('reviewGrid'),results);
 renderPhotoResults($('scanResults'),results);
 renderGalleryIntake();
 const cg=$('closetGrid');cg.replaceChildren();
 while(cg.nextElementSibling?.matches('.closet-page-status136,.closet-page-more136'))cg.nextElementSibling.remove();
 const query=$('search').value.trim().normalize('NFC').toLowerCase().replace(/\s+/g,' '),filter=$('filter').value;
 const closetKey136=JSON.stringify([query,filter,$('seasonFilter').value,$('sleeveFilter').value,
  !!window.closetBrowseAll,window.closetSlotFilter||'',window.closetItemType||'',window.closetSleeves||null]);
 if(closetKey136!==closetQueryKey136){closetQueryKey136=closetKey136;closetRendered136=closetPageSize136;}
 const visible=(query||filter!=='All categories'||$('seasonFilter').value||$('sleeveFilter').value||window.closetBrowseAll||window.closetSlotFilter||window.closetItemType||window.closetSleeves?.length)?items.filter(x=>(!window.closetSlotFilter||outfitSlots.some(slot=>slot.id===window.closetSlotFilter&&slotAllows(slot,x)))&&(!window.closetItemType||x.itemType===window.closetItemType)&&(!window.closetSleeves||window.closetSleeves.includes(x.sleeveLength))&&clothingMatches(x,'',filter,$('seasonFilter').value,$('sleeveFilter').value)&&(!query||query.split(' ').every(term=>clothingMatches(x,term,filter,'','')))&&(!window.closetIndex02||window.closetIndex02.includes(x.id))):[];
 if(!items.length){
  const panel=empty(cg,'Your closet is ready to grow.','Add a clothing photo, then review its details and save it here.');
  const add=node('button','Add clothes','secondary');
  add.type='button';
  add.onclick=()=>switchView('scan');
  panel.append(add);
 }else if(!visible.length)empty(cg,'No matching pieces.','Try a different search, clear filters, or choose Browse all.');
 const page=visible.length<=100?visible:visible.slice(0,closetRendered136);
 function appendClosetCards136(page){
 for(const item of page){const card=node('article',null,'card'),im=node('img');card.dataset.itemId=item.id;im.loading='lazy';if(visible.length>100)im.decoding='async';im.src=item.image;im.alt=item.name;const body=node('div',null,'card-body');body.append(node('h3',item.name),node('p',[item.color,item.pattern].filter(x=>x&&x!=='Unknown'&&x!=='Not applicable').join(' · ')),node('p',item.seasons.length?item.seasons.join(' · '):'Season unknown'),node('p',[item.brand,item.size,item.material,item.occasion].filter(Boolean).join(' · ')),node('p',item.notes));if(item.itemType==='Unknown'&&item.color)body.append(node('p','Category and color saved · refine the type when convenient.','fine'));const actions=node('div',null,'actions'),edit=node('button','Adjust details','secondary'),del=node('button','Delete','secondary'),styleFocus=node('button','Get three outfit ideas','secondary');edit.dataset.action='edit-clothing';styleFocus.type='button';styleFocus.onclick=()=>focusSavedClosetCardOwnerSafe(item,styleFocus);edit.onclick=()=>openSavedClothingEditor(item);del.onclick=async()=>{
 // This card belongs to one signed owner/session. The native delete CAS
 // protects the durable row; ALSO fence its asynchronous success/error UI
 // finalizers so a previous account cannot remove or warn in the next UI.
 if(del.disabled)return;
 let lease;
 try{
  lease=ownerWardrobeMutationLease();
  const assertCard=()=>{
   lease.assertLease();
   if(!items.includes(item))throw Error('CLOSET_STALE_DELETE_REOPEN_EDITOR');
  };
  assertCard();
  // Confirm only the exact saved row originally displayed to this owner.
  const expected=structuredClone(item);
  if(!confirm('Delete this closet piece? It will also be removed from saved outfits and the current outfit draft. Other pieces and outfit names will be kept.'))return;
  del.disabled=true;
  assertCard();
  await removeItem(item.id,expected);
  assertCard();
  // Preserve the original same-owner ID semantics: discard any redundant
  // visible copies of the one durable row whose ID was CAS-deleted.
  items=items.filter(x=>x.id!==item.id);
  if(typeof invalidateStylistAfterWardrobeEdit==='function')invalidateStylistAfterWardrobeEdit();
  await refreshOutfitsAfterGarmentDeletion(lease.assertLease);
  lease.assertLease();render();
 }catch(error){
  // A revoked (including same-ID re-login) operation has no authority to
  // update the replacement account's message, image grid or deletion state.
  try{lease?.assertLease();}catch{return;}
  if(!lease)return;
  message(error?.message==='CLOSET_STALE_DELETE_REOPEN_EDITOR'?
   'This clothing piece changed in another tab. Reload My Closet before deleting it.':
   'Could not delete the piece. Try Delete again.');
 }finally{
  if(del.isConnected)del.disabled=false;
 }
};if(typeof closetWearButton==='function')actions.append(closetWearButton(item));if(new URLSearchParams(location.search).get('styleOwned03')==='research'){
 const reviewedStored123=typeof reviewedCloset123Active!=='undefined'&&
  reviewedCloset123Active&&item.ownerReviewed===true&&item.userAdjusted===true&&
  item.sourceHashVerified===true&&item.sourcePhotoOriginal===true&&
  item.singleGarmentVerified===true&&
  item.reviewProvenance==='explicit-owner-claim-not-independent-review-evidence';
 const isReviewedSource123=typeof reviewedCloset123Active!=='undefined'&&
  reviewedCloset123Active&&item.ownerReviewed===true&&item.userAdjusted===true&&
  item.sourceHashVerified===true&&item.sourcePhotoOriginal===true&&
  item.reviewProvenance==='explicit-owner-claim-not-independent-review-evidence';
 const reviewedCutoutStored124=typeof reviewedCutout124Active!=='undefined'&&
  reviewedCutout124Active&&isReviewedSource123&&item.humanReviewedSource===true&&
  item.singleGarmentVerified===false&&item.confirmedCategory===true&&
  item.confirmedColor===true&&item.colorSource==='user'&&
  item.segmentHint?.verified===true&&
  item.segmentHint?.ownerReviewedInstance===true&&
  item.segmentHint?.clipped!==true&&
  item.segmentHint?.originalSHA256===item.sourceSHA256&&
  item.segmentHint?.cutoutSHA256===item.cutoutSHA256&&
  /^[a-f0-9]{64}$/.test(item.cutoutSHA256||'')&&
  item.cutoutSHA256!==item.sourceSHA256&&
  item.segmentHint?.cutoutImage!==item.originalPhoto?.image&&
  typeof item.segmentHint?.cutoutImage==='string'&&
  item.multipleGarments!==true;
 if(reviewedCutoutStored124){
  // Label truthfully: a manually reviewed region is a visible 2D photograph,
  // not a learned segment/mask or an accepted 3D garment.
  im.src=item.segmentHint.cutoutImage;
  im.alt='Owner-reviewed photograph cutout, 2D-only: '+(item.name||item.itemType);
  body.append(node('p','Owner-reviewed visible cutout · 2D photo only','fine'));
 }
 const styleNew=node('button',reviewedCutoutStored124?'Get 3 outfits with this piece · 2D photo only':
  reviewedStored123?'Get 3 outfits with this piece':'Style this piece','secondary');
 styleNew.type='button';
 if(reviewedStored123||reviewedCutoutStored124){
  styleNew.classList.add('reviewed-closet123');
  if(reviewedCutoutStored124)styleNew.classList.add('reviewed-cutout124');
  styleNew.dataset.savedItemId=item.id;
 }
 styleNew.onclick=()=>withOwnerStyleCardAction(item,styleNew,async assertOwner=>{
  assertOwner();
  if(reviewedCutoutStored124)await styleJustReviewedPhoto122(item.id,item.sourceSHA256,{
   fromCloset123:true,cutout124:true
  });
  else if(reviewedStored123)await styleJustReviewedPhoto122(item.id,item.sourceSHA256,{fromCloset123:true});
  else{
   assertOwner();
   const stylePanel=window.styleOwnedLive03Bridge;
   if(!stylePanel?.selectGarment)throw Error('Owner-private style viewer unavailable');
   switchView('stylist');
   await stylePanel.selectGarment(item.id);
  }
  assertOwner();
 });
 actions.append(styleNew);
}actions.append(styleFocus,edit,cropButton(item),del);body.append(actions);card.append(im,body);if(typeof enableClosetDrag==='function')enableClosetDrag(im,item);cg.append(card);}}
 appendClosetCards136(page);
 if(visible.length>page.length){
  const more=node('button','Show more clothing','secondary closet-page-more136');more.type='button';
  more.setAttribute('aria-label','Show more clothing');
  const status=node('p',`Showing ${page.length} of ${visible.length} pieces.`,'fine closet-page-status136');status.setAttribute('role','status');
  // Paging changes presentation only. Keep existing cards/images and their
  // handlers, but revoke the captured roster on account or normal render changes.
  let count=page.length;
  const pageAuth=window.closetAuth,pageOwner=pageAuth?.user?.id,pageDB=db,pageEpoch=captureOperationEpoch;
  more.onclick=()=>{
   if(!more.isConnected||more.previousElementSibling!==status||status.previousElementSibling!==cg||
      window.closetAuth!==pageAuth||pageAuth?.user?.id!==pageOwner||db!==pageDB||
      captureOperationEpoch!==pageEpoch||$('appShell').hidden||$('closet').hidden)return;
   try{pageAuth?.assertCurrent?.();}catch{return;}
   const next=Math.min(visible.length,count+closetPageSize136);
   const newPage=visible.slice(count,next);
   if(newPage.some(item=>!items.includes(item))){render();return;}
   const firstNewIndex=count,hadFocus=document.activeElement===more;
   appendClosetCards136(newPage);
   count=closetRendered136=next;
   status.textContent=`Showing ${count} of ${visible.length} pieces.`;
   if(count===visible.length){
    more.remove();
    if(hadFocus)cg.children[firstNewIndex]?.querySelector('[data-action=edit-clothing]')?.focus({preventScroll:true});
   }
  };
  cg.after(status,more);
 }
 if(typeof renderClosetBrowser==='function')renderClosetBrowser();
 if(typeof renderTrendMatches==='function')renderTrendMatches();if(typeof renderOutfitBoard==='function')renderOutfitBoard();if(typeof renderStyledCollection==='function')renderStyledCollection();if(typeof renderHomePieces==='function')renderHomePieces();if(typeof renderOutfitCapture==='function')renderOutfitCapture();
 // Rebuilding a garment card must not drop keyboard focus onto the page body.
 if(focusedItemId&&['edit-clothing','wear-clothing'].includes(focusedAction)&&previousFocus.isConnected===false&&document.activeElement===document.body&&
    !$('closet').hidden&&$('appShell').hidden===false&&!document.querySelector('dialog[open]')){
  const replacement=[...cg.querySelectorAll('.card')].find(card=>card.dataset.itemId===focusedItemId);
  const control=replacement?.querySelector('[data-action='+focusedAction+']:enabled');
  (control||$('closetBack')).focus({preventScroll:true});
 }
}
for(const c of categories){const o=node('option',c);$('filter').append(o);}$('search').oninput=render;$('filter').onchange=render;
function pixels(){const ctx=tiny.getContext('2d',{willReadFrequently:true});ctx.drawImage(video,0,0,32,32);return ctx.getImageData(0,0,32,32).data.slice();}
function difference(a,b){if(!a||!b)return 255;let total=0;for(let i=0;i<a.length;i+=4)total+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);return total/(a.length/4*3);}
function snap(){if(!video.videoWidth||video.readyState<2)throw Error('The camera has not provided a usable frame yet.');const scale=typeof captureProof01Active!=='undefined'&&captureProof01Active?1:Math.min(1,2048/Math.max(video.videoWidth,video.videoHeight));canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);return canvas.toDataURL('image/jpeg',.94);}
function beep(){if(!$('sound').checked||!audio)return;try{const o=audio.createOscillator(),g=audio.createGain();o.frequency.value=740;g.gain.value=.04;o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+.12);}catch{}}
function candidate(image,options={}){
 // The native P167 camera/import path must never silently downgrade an
 // original-capture attempt into an unverified saved photo. Other inherited
 // research multi-item/legacy calls still use the P119 save-time gate.
 if(typeof nativeCanonical167Active!=='undefined'&&nativeCanonical167Active&&
    !options.sourceProof&&!options.originalSourceProof&&
    !options.outfitSourceId){
   message('Original photograph verification was not available. Retake or import this photo.');
   return false;
 }
 const duplicate=[...items,...batch].find(item=>item.image===image);
 if(duplicate){
  const proof=options.sourceProof||options.originalSourceProof;
  // A failed IndexedDB draft commit leaves the original verified photo
  // visible but unsaved. Re-presenting that exact owner's source must retry
  // the *same* review row rather than dismissing it as a duplicate.
  // Do not retry saved or unverified items, or another owner's source.
  if(options.requireDraftCommit===true&&batch.includes(duplicate)&&
     failedDraftCaptures.has(duplicate.id)&&
     proof?.sourceHashVerified===true&&proof?.sourceSHA256===duplicate.sourceSHA256&&
     proof?.originalPhoto?.sha256===duplicate.sourceSHA256&&
     proof?.originalPhoto?.image===image&&proof?.image===image&&
     duplicate.ownerId&&captureProofOwner()===duplicate.ownerId){
   return Promise.resolve(persistDraft({required:true,mode:'insert',record:duplicate,retry:true})).then(()=>{
    if(!batch.includes(duplicate)||captureProofOwner()!==duplicate.ownerId)
     throw Object.assign(Error('Capture session changed during retry'),{code:'CAPTURE_STORAGE_FAILED'});
    failedDraftCaptures.delete(duplicate.id);
    options.onIntakeDraft?.(duplicate);
    queueAutomatic(duplicate);
    message('Previously unsaved photograph is now saved on this device for review.');
    return true;
   }).catch(error=>{
    // Session lock clears this set. An old in-flight rejection must not
    // repopulate it after the next signed-in owner takes control.
    if(batch.includes(duplicate)&&captureProofOwner()===duplicate.ownerId)
     failedDraftCaptures.add(duplicate.id);
    throw error;
   });
  }
  if(typeof recordDeviceEvent==='function')recordDeviceEvent('exact_duplicate_skipped');
  message('Exact duplicate skipped. Show the next garment.');return false;
 }
 const item=normalizeClothing({id:crypto.randomUUID(),image,name:'',category:'Uncategorized',color:'',notes:'',localStatus:'Reading photo…'});
 if(typeof recordDeviceEvent==='function')recordDeviceEvent('photo_queued');
 if(typeof captureProof01Active!=='undefined'&&captureProof01Active){
  const proof=options.sourceProof||options.originalSourceProof;
  if(proof&&!captureProofOwner())return false;
  if(proof?.sourceHashVerified===true&&proof.originalPhoto?.sha256===proof.sourceSHA256){
   item.originalPhoto=structuredClone(proof.originalPhoto);
   item.ownerId=captureProofOwner();
   item.sourceSHA256=proof.sourceSHA256;item.sourceHashVerified=true;
   // A captured frame is NOT independently known to contain one garment.
   item.singleGarmentVerified=false;
   item.recognitionFromOriginal=options.sourceProof?.image===image;
  }
 }
 if(options.outfitSourceId){item.outfitSourceId=options.outfitSourceId;item.requiresOwnershipConfirmation=false;item.segmentHint=options.segmentHint;item.recognitionPhoto=options.recognitionPhoto;item.originalPhoto=options.originalSourceProof?.originalPhoto||options.originalPhoto;item.cropBounds=options.cropBounds;if(options.colorEstimate){Object.assign(item,ClothingDetails.fillColor(item,options.colorEstimate));if(item.colorSource==='photo-estimate')item.colorMethod='garment-mask';}}
 if(options.requireOwnerReview)item.intakeOwnerReviewRequired=true;
 if(options.importFilename)item.importFilename=String(options.importFilename).slice(0,120);
 batch.push(item);sessionCapturedIds.add(item.id);
 options.onIntakeDraft?.(item);
 const requireCommit=options.requireDraftCommit===true;
 const committed=persistDraft({required:requireCommit,mode:'insert',record:item});
 session++;$('sessionCount').textContent=session;$('reviewCount').textContent=batch.length;$('lastCaptureImage').src=image;$('lastCaptureImage').hidden=false;
 if(!requireCommit){queueAutomatic(item);return true;}
 // Quota failure keeps the source visible for review, but never reports it
 // as durably saved or begins automatic recognition.
 return Promise.resolve(committed).then(()=>{
  if(!batch.some(row=>row.id===item.id)||captureProofOwner()!==item.ownerId)
   throw Object.assign(Error('Capture session ended before durable review'),{code:'CAPTURE_STORAGE_FAILED'});
  failedDraftCaptures.delete(item.id);
  queueAutomatic(item);return true;
 }).catch(error=>{
  // The photo stays visible in memory; only a confirmed IndexedDB commit
  // may remove it from this ephemeral retry queue. Never persist the queue
  // or expose it to another signed-in owner.
  if(batch.includes(item)&&item.ownerId&&captureProofOwner()===item.ownerId)
   failedDraftCaptures.add(item.id);
  throw error;
 });
}
function queueAutomatic(item){
 if(startupWardrobeRecoveryCount)return;
 if(localPending.has(item.id)||!batch.some(x=>x.id===item.id))return;
 localPending.add(item.id);automaticQueue.push(item);drainAutomatic();
}
async function drainAutomatic(){
 if(automaticRunning)return;automaticRunning=true;
 const epoch=captureOperationEpoch;
 try{while(epoch===captureOperationEpoch&&automaticQueue.length){const item=automaticQueue.shift();if(batch.some(x=>x.id===item.id))await recognizeItem(item);else localPending.delete(item.id);}}
 finally{if(epoch===captureOperationEpoch){automaticRunning=false;render();scheduleMemoryReview();}}
}
function stopCamera(){
 const wasOpening=cameraOpening;
 // A stopped camera's pending SHA/JPEG conversion cannot own the next
 // camera's capture-in-progress flag. Its finally is request-fenced below.
 cameraRequest++;cameraOpening=false;captureProofTaking=false;clearInterval(timer);timer=null;
 if(wasOpening)busy=false;
 if(stream)stream.getTracks().forEach(t=>t.stop());
 stream=null;cameraMode=null;video.srcObject=null;video.classList.remove('visible');
 $('placeholder').hidden=false;$('cameraChoices').hidden=false;$('cameraActions').hidden=true;
 $('takePhoto').disabled=false;$('stop').disabled=false;
 controls(false);$('captureState').textContent='Camera stopped · your photos are ready to review';
}
function controls(disabled){for(const id of ['start','startAuto','upload','interval','clothingPhotos','singleCameraCapture','outfitCamera','outfitUpload','outfitRetry','captureSingle','captureOutfit'])$(id).disabled=disabled;}
function finishScan(){
 const wasManual=cameraMode==='manual';
 if(!wasManual&&stream&&session===0&&video.readyState>=2&&video.videoWidth){try{if(!(typeof captureProof01Active!=='undefined'&&captureProof01Active))candidate(snap());}catch{}}
 stopCamera();
 if(batch.length){message('');switchView('review');}
 else if(session>0){message('');switchView('review');}
 else{message(wasManual?'No photos taken yet. Take photos and tap the shutter when a garment is ready.':'No camera frames were received. Try Take photos or choose a saved closet video.');$('captureState').textContent='No photos captured · choose a camera option to try again';}
}
function captureTick(now=Date.now()){
 if((typeof document!=='undefined'&&document.hidden)||!stream||cameraMode!=='auto')return;
 if(typeof captureProof01Active!=='undefined'&&captureProof01Active&&captureProofTaking)return;
 const ready=video.readyState>=2&&video.videoWidth>0;
 if(!cadence.due(now,ready)){
  if(!ready)$('captureState').textContent='Waiting for camera images…';
  else $('captureState').textContent=`Next photo in ${Math.max(1,Math.ceil((cadence.intervalMs-(now-cadence.last))/1000))} seconds · hold the garment still`;
  return;
 }
 try{if(typeof captureProof01Active!=='undefined'&&captureProof01Active){const epoch=captureOperationEpoch;captureProofPhoto().then(accepted=>{if(epoch===captureOperationEpoch&&accepted){cadence.captured(Date.now());beep();$('captureState').textContent=session+' images captured · show the next piece';if(session>=60)finishScan();}}).catch(error=>reportCaptureCommitFailure(error,epoch));return;}candidate(snap());cadence.captured(now);beep();$('captureState').textContent=`${session} images captured · show the next piece`;
 if(session>=60){finishScan();message('60 images collected. Review this batch before continuing.');}}
 catch(e){$('captureState').textContent='Waiting for a usable camera frame…';}
}
function cameraIntakeFull(){
 if(batch.filter(item=>item.originalPhoto?.origin==='camera').length<intakePhotoLimit)return false;
 finishScan();
 message('Review or skip a camera photo before taking another. Your existing photos are kept.');
 return true;
}
async function captureProofPhoto(){
 if(captureProofTaking||!stream||!cameraMode)return false;
 if(typeof cameraIntakeFull==='function'&&cameraIntakeFull())return false;
 const owner=captureProofOwner(),request=cameraRequest,epoch=captureOperationEpoch;
 if(!owner){message('Sign in again before adding a photo.');return false;}
 captureProofTaking=true;
 try{
  const width=video.videoWidth,height=video.videoHeight,image=snap();
  const proof=await captureProofFromJPEG(image,{width,height,origin:'camera'},owner);
  if(epoch!==captureOperationEpoch||request!==cameraRequest||!stream||captureProofOwner()!==owner||document.hidden)return false;
  const durable=await candidate(proof.image,{sourceProof:proof,requireDraftCommit:true,requireOwnerReview:true});
  return durable&&epoch===captureOperationEpoch&&request===cameraRequest&&!!stream&&captureProofOwner()===owner&&!document.hidden;
 }finally{
  // An old in-flight frame must not reset a newer camera's busy flag after
  // Stop/Done, backgrounding, track-ended recovery, or facing-mode switch.
  if(epoch===captureOperationEpoch&&request===cameraRequest)captureProofTaking=false;
 }
}
function reportCaptureCommitFailure(error,epoch=captureOperationEpoch){
 // Old owner camera promises are forbidden from updating new owner UI.
 if(epoch!==captureOperationEpoch)return;
 if(typeof render==='function')render();
 if(error?.code==='CAPTURE_STORAGE_FAILED'){
  $('captureState').textContent='Photo in review · device storage not confirmed';
  message('Your photo remains visible in this review, but it was not saved on this device. Free space or export it before leaving this page.');
 }else message('This photo could not be verified. Try taking it again.');
}
function takePhoto(){
 if(!stream||cameraMode!=='manual')return;
 if(typeof captureProof01Active!=='undefined'&&captureProof01Active){
  if(captureProofTaking)return;
  const epoch=captureOperationEpoch,request=cameraRequest;
  $('takePhoto').disabled=true;$('stop').disabled=true;
  $('captureState').textContent='Saving photo for review…';
  captureProofPhoto().then(accepted=>{
   if(epoch!==captureOperationEpoch||request!==cameraRequest)return;
   if(accepted){
    beep();$('captureState').textContent=session+' photos taken · ready for the next piece';
    if(session>=60)finishScan();
   }else $('captureState').textContent='Ready to take another photo';
  }).catch(error=>{
   if(request!==cameraRequest)return;
   $('captureState').textContent='Ready to try another photo';
   reportCaptureCommitFailure(error,epoch);
  }).finally(()=>{
   if(epoch===captureOperationEpoch&&request===cameraRequest){
    $('takePhoto').disabled=false;$('stop').disabled=false;
   }
  });return;
 }
 try{candidate(snap());beep();$('captureState').textContent=`${session} photos taken · ready for the next piece`;if(session>=60){finishScan();message('60 photos collected. Review this batch before continuing.');}}
 catch{message('The camera is still getting ready. Wait a moment, then tap Take photo again.');}
}
async function startCamera(mode){
 if(busy||stream||cameraOpening)return;
 const request=++cameraRequest,epoch=captureOperationEpoch;cameraOpening=true;busy=true;controls(true);
 $('captureState').textContent='Opening camera…';
 try{audio=new(window.AudioContext||window.webkitAudioContext)();await audio.resume();}catch{}
 try{
  // A delayed AudioContext.resume must not request camera permission for a revoked session.
  if(epoch!==captureOperationEpoch||request!==cameraRequest)return;
  if(typeof document!=='undefined'&&document.hidden){
   stopCamera();
   message('Camera access was interrupted while the app was in the background. Your photos are ready to review.');
   return;
  }
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera access unavailable. Choose saved photos or a closet video instead.');
  const facing=typeof captureProof01Active!=='undefined'&&captureProof01Active?$('captureCameraFacing')?.value||'environment':'environment';
  let acquired;
  if(!(typeof captureProof01Active!=='undefined'&&captureProof01Active))
   acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});
  else try{acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing},width:{ideal:1920},height:{ideal:1080}},audio:false});}
  catch(error){
   if(!(typeof captureProof01Active!=='undefined'&&captureProof01Active&&
      ['OverconstrainedError','NotFoundError','NotReadableError'].includes(error.name)))throw error;
   // A preferred-camera failure may arrive after Stop, sign-out or app hide.
   // Never request a *second* camera stream for a revoked old session.
   if(epoch!==captureOperationEpoch||request!==cameraRequest)return;
   if(typeof document!=='undefined'&&document.hidden){
    stopCamera();
    message('Camera access was interrupted while the app was in the background. Your photos are ready to review.');
    return;
   }
   // On unsupported devices relax preference only; permission denial never bypassed.
   acquired=await navigator.mediaDevices.getUserMedia({video:true,audio:false});
  }
  if(epoch!==captureOperationEpoch||request!==cameraRequest||(typeof document!=='undefined'&&document.hidden)){
   acquired.getTracks().forEach(track=>track.stop());
   if(typeof document!=='undefined'&&document.hidden&&epoch===captureOperationEpoch&&request===cameraRequest){stopCamera();message('Camera access finished after the app was backgrounded. Your captured photos are safe; start the camera again when ready.');}
   return;
  }
  stream=acquired;cameraMode=mode;
  if(typeof captureProof01Active!=='undefined'&&captureProof01Active)
   for(const track of acquired.getTracks())track.addEventListener?.('ended',()=>{
    if(stream===acquired){stopCamera();message('Camera disconnected. Your existing photos are ready for review.');}
   },{once:true});
  video.removeAttribute('src');video.srcObject=stream;video.classList.add('visible');$('placeholder').hidden=true;
  await video.play();
  // play() can resolve after sign-out and a different owner begins another capture.
  if(epoch!==captureOperationEpoch||request!==cameraRequest)return;
  session=0;$('sessionCount').textContent='0';$('lastCaptureImage').hidden=true;
  cameraOpening=false;$('cameraChoices').hidden=true;$('cameraActions').hidden=false;$('takePhoto').hidden=mode!=='manual';
  if(mode==='auto'){
   cadence=new CaptureCadence(Number($('interval').value)*1000,Date.now());
   timer=setInterval(()=>captureTick(),250);captureTick();
   message(`Automatic scan: one photo every ${$('interval').value} seconds. Watch the countdown and hold each garment still. Tap Done to stop the camera.`);
  }else{
   $('captureState').textContent='Frame a garment · tap Take photo when ready';
   message('Take each photo at your own pace. Tap Done when you are finished.');
  }
 }catch(e){
  if(epoch===captureOperationEpoch&&request===cameraRequest){stopCamera();message(e.name==='NotAllowedError'?'Camera permission was denied. Allow camera access in your browser, or choose saved photos.':(e.message||'Camera could not start. Choose saved photos or a closet video.'));}
 }
 finally{
  // An older, cancelled getUserMedia() request must not unlock controls
  // while a newer request is still opening or streaming.
  if(epoch===captureOperationEpoch&&request===cameraRequest){
   busy=false;if(!stream)controls(false);
  }
 }
}
if(typeof captureProof01Active!=='undefined'&&captureProof01Active)$('captureCameraFacingWrap').hidden=false;
if(typeof mobileCameraToCloset75Active!=='undefined'&&mobileCameraToCloset75Active)$('singleCameraCaptureWrap').hidden=false;
$('start').onclick=()=>startCamera('manual');
$('startAuto').onclick=()=>startCamera('auto');
$('takePhoto').onclick=takePhoto;
$('stop').onclick=finishScan;
function waitEvent(target,event,timeout=15000){return new Promise((resolve,reject)=>{let t;const clean=()=>{clearTimeout(t);target.removeEventListener(event,ok);target.removeEventListener('error',fail);};const ok=()=>{clean();resolve();},fail=()=>{clean();reject(Error('This video could not be read. Try an MP4 recorded by your phone.'));};target.addEventListener(event,ok,{once:true});target.addEventListener('error',fail,{once:true});t=setTimeout(fail,timeout);});}
async function upload(file){
 if(!file||busy)return;
 if(file.size>150*1024*1024)return message('Choose a video smaller than 150 MB. Short batches work best.');
 stopCamera();const epoch=captureOperationEpoch,lifecycle=mediaLifecycleEpoch,
  importToken=++videoImportSerial;
 videoImportActive=true;busy=true;controls(true);
 let url,confirmedFrames=0;
 const startLength=batch.length;
 const verified=typeof captureProof01Active!=='undefined'&&captureProof01Active;
 const owner=verified?captureProofOwner():null,ownerDB=db;
 const assertVideoLease=()=>{
  if(epoch!==captureOperationEpoch||lifecycle!==mediaLifecycleEpoch||
     importToken!==videoImportSerial||document.hidden||
     verified&&(!owner||captureProofOwner()!==owner||db!==ownerDB))
   throw Error('Video import was interrupted by backgrounding or an account change. Only committed frames are saved.');
 };
 try{
  assertVideoLease();
  url=URL.createObjectURL(file);
  video.src=url;video.classList.add('visible');$('placeholder').hidden=true;
  const loaded=waitEvent(video,'loadedmetadata');
  video.load();await loaded;assertVideoLease();
  if(!Number.isFinite(video.duration)||video.duration<=0)
   throw Error('Video duration could not be read. Try a regular MP4.');
  if(video.duration>180)throw Error('Please trim this video to 3 minutes or less.');
  session=0;
  const interval=Number($('interval').value);
  for(let t=Math.min(.1,video.duration/2);t<video.duration;t+=interval){
   assertVideoLease();
   const seek=waitEvent(video,'seeked');video.currentTime=t;await seek;
   assertVideoLease();
   if(verified){
    const image=snap(),proof=await captureProofFromJPEG(image,{
     width:video.videoWidth,height:video.videoHeight,origin:'video-frame'
    },owner);
    assertVideoLease();
    // Do not tell the owner a verified video frame is ready for review
    // until the same owner-private IndexedDB draft transaction completes.
    // This is the same durable review gate as the live camera shutter.
    const committed=await candidate(proof.image,{sourceProof:proof,requireDraftCommit:true});
    assertVideoLease();
    if(committed)confirmedFrames++;
   }else candidate(snap());
   const progress=Math.round(t/video.duration*100);
   $('captureState').textContent=`Collecting images · ${progress}%`;
  }
  assertVideoLease();
  message('');switchView('review');
 }catch(error){
  // A revoked video-import lease must not navigate or populate messages in
  // the next account's review screen, even after some older frames committed.
  if(epoch!==captureOperationEpoch||lifecycle!==mediaLifecycleEpoch||
      importToken!==videoImportSerial||verified&&(!owner||captureProofOwner()!==owner||db!==ownerDB))return;
  render();
  if(verified){
   const problem=String(error?.message||error);
   if(confirmedFrames){
    message(`${confirmedFrames} video frame(s) saved for private review before import stopped. ${problem}`);
    switchView('review');
   }else if(batch.length>startLength){
    message('A video frame is visible for review, but its device save was not confirmed. Keep this page open. '+problem);
    switchView('review');
   }else message(problem);
  }else if(batch.length>startLength){
   message(`${session} images recovered before processing stopped. ${error.message}`);
   switchView('review');
  }else message(error.message);
 }finally{
  // An old video may finish after the next owner has started another capture.
  // Revoke its own blob but never reset the next owner's video/controls.
  if(epoch===captureOperationEpoch&&lifecycle===mediaLifecycleEpoch&&
     importToken===videoImportSerial){
   videoImportActive=false;
   busy=false;controls(false);
   video.removeAttribute('src');video.load();
   $('captureState').textContent='Ready for another batch';
  }
  if(url)URL.revokeObjectURL(url);
 }
}
$('upload').onchange=e=>{upload(e.target.files[0]);e.target.value='';};
$('refreshReview').onclick=async()=>{
 // The native read protects its own source; the button's async finalizer
 // must also belong to the exact original signed account and login epoch.
 let lease;
 try{lease=ownerWardrobeMutationLease();}catch{return;}
 const button=$('refreshReview');if(button.disabled)return;
 button.disabled=true;
 try{lease.assertLease();await refreshOwnerDraftFromDevice();}
 catch{}
 finally{
  try{lease.assertLease();if(button.isConnected)button.disabled=false;}catch{}
 }
};
$('discard').onclick=async()=>{
 const discardControl=$('discard');if(discardControl.disabled)return;
 // Confirmed destructive review is authorized for exactly one owner/auth/DB
 // and capture epoch. An IDB CAS protects the source, but cannot by itself
 // prevent a completed old-session callback from clearing the next UI.
 let lease;
 try{lease=ownerWardrobeMutationLease();}catch{return;}
 if(!batch.length)return;
 if(localPending.size||automaticRunning)return message('Finish the current photo checks before discarding unfinished photographs.');
 if(typeof retryFailedPhotoFromCard==='function'&&[...(retryFailedPhotoFromCard.pending?.values()||[])].some(flight=>flight.lease.current()))
  return message('Finish retrying the private photo save before discarding unfinished photographs.');
 const reviewed=batch.map(row=>({row,before:structuredClone(row)}));
 const ids=new Set(reviewed.map(x=>x.before.id));
 if(ids.size!==reviewed.length)
  return message('Photo results contain duplicate IDs. Reload Photo results before discarding.');
 const stillReviewing=()=>!localPending.size&&!automaticRunning&&
  batch.length===reviewed.length&&reviewed.every((x,i)=>
   batch[i]===x.row&&JSON.stringify(normalizeClothing(x.row))===
    JSON.stringify(normalizeClothing(x.before)));
 if(!confirm('Discard these '+reviewed.length+' unfinished photographs? Other tabs will not be affected.'))return;
 try{lease.assertLease();}catch{return;}
 if(!stillReviewing())
  return message('Photo results changed during confirmation. Nothing was discarded by this action. Review the photos and try again.');
 discardControl.disabled=true;
 try{
  await commitReviewedDraftCAS(reviewed.map(x=>({before:x.before,after:null})),()=>{
   lease.assertLease();
   if(!stillReviewing())throw Error('CLOSET_STALE_DRAFT_RELOAD_PHOTO_RESULTS');
  });
  lease.assertLease();
  // The delete has committed, but another capture or edit may now be
  // visible. Never replay an obsolete deletion over newer in-memory photos.
  if(!stillReviewing())
   return message('Selected photos were discarded from private device storage, but Photo results changed. Refresh Photo results before continuing.');
  batch=batch.filter(row=>!ids.has(row.id));
  for(const id of ids){sessionCapturedIds.delete(id);failedDraftCaptures.delete(id);}
  session=0;render();
 }catch{
  // A late lease rejection is not proof of a transaction rollback. Suppress
  // old-login feedback; keep the current owner's original visible and ask
  // them to reconcile the exact private draft before attempting a retry.
  try{lease.assertLease();}catch{return;}
  message('Could not confirm whether those unfinished photos were discarded. Review and refresh Photo results from private device storage before retrying.');
 }finally{
  try{lease.assertLease();if(discardControl.isConnected)discardControl.disabled=false;}catch{}
 }
};
$('export').onclick=async()=>{
 // An export started by owner A must never download owner B's wardrobe if
 // startup, an async native backup, or a same-ID re-login finishes later.
 let exportLease;
 try{exportLease=ownerWardrobeMutationLease();}catch{return;}
 const button=$('export');if(button?.disabled)return;
 if(button)button.disabled=true;
 const assertExport=()=>{
  exportLease.assertLease();
  if($('authGate')?.hidden!==true||$('appShell')?.hidden!==false)
   throw Error('Private wardrobe is locked; sign in again.');
 };
 const exportMessage=value=>{try{assertExport();message(value);}catch{}};
 try{
  assertExport();
  if(typeof outfitBoardReady!=='undefined')await outfitBoardReady;
  assertExport();
  if(new URLSearchParams(location.search).get('restoreAtomic01')==='research'){
   try{
    const bridge=window.restoreAtomic01Bridge;
    if(!bridge)throw Error('Verified private recovery is not ready');
    const {data}=await bridge.exportJSON();
    assertExport();
    if(window.restoreAtomic01Bridge!==bridge)
     throw Error('Private recovery changed sessions.');
    const blob=new Blob([JSON.stringify(data)],{type:'application/json'});
    assertExport();
    const url=URL.createObjectURL(blob),a=node('a');a.href=url;
    a.download='closet-current-owner-backup-v4.json';document.body.append(a);
    try{assertExport();a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
    exportMessage('Private lossless backup exported. Store this file securely.');
   }catch{exportMessage('Private backup failed; no data changed.');}
   return;
  }
  {
 // M3 V4 acceptance only: carry saved JPEGs AND unfinished Photo results.
 // This feature is disabled on normal URLs; never imply that the v3
 // saved-only download includes source photographs awaiting owner review.
 if(new URLSearchParams(location.search).get('losslessV4M3')==='research'){
  let lease;
  try{lease=ownerWardrobeMutationLease();}
  catch{return message('Sign in to export your complete private backup.');}
  const initialWrites=writes;
  const idle=()=>!busy&&!saving&&!captureProofTaking&&!cameraOpening&&
   !photoImportActive&&!videoImportActive&&!automaticRunning&&
   !automaticQueue.length&&!localPending.size&&!failedDraftCaptures.size&&
   !stream&&!document.querySelector('dialog[open]')&&
   !(typeof boardHasUnsavedDraft==='function'&&boardHasUnsavedDraft())&&
   window.native3D05Bridge?.state?.().active!==true&&
   writes===initialWrites;
  const check=()=>{assertExport();lease.assertLease();if(!idle())throw Error(
   'Finish photographing, correcting and saving outfit edits before making a full backup. Unfinished originals stay on your device.');};
  const report=value=>{try{lease.assertLease();message(value);}catch{}};
  try{
   check();await initialWrites;check();
   const {exportLosslessV4M3}=await import('./native-lossless-v4-owner-acceptance-m3.mjs');
   check();
   const result=await exportLosslessV4M3({
    ownerDB:lease.ownerDB,ownerId:window.closetAuth.user.id,
    assertLease:lease.assertLease,assertIdle:check
   });
   check();
   const blob=new Blob([result.json],{type:'application/json'});
   if(blob.size>100*1024*1024)
    throw Error('Full backup exceeds import size limit; no incomplete copy was downloaded.');
   const url=URL.createObjectURL(blob),a=node('a');
   a.href=url;a.download='closet-current-owner-backup-v4.json';
   document.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),1000);
   report('Complete private v4 backup exported: '+result.savedCount+
    ' saved items and '+result.pendingOriginals+
    ' unfinished photographs, with original JPEGs intact. Store this file securely.');
  }catch(error){report(error?.message||'Full private backup was not downloaded. Existing photos are unchanged.');}
  return;
 }
 // A default v3 download must reflect one committed, owner-private snapshot.
 // Reading in-memory card arrays could miss a second tab's correction, and
 // v3 cannot restore unfinished Photo results originals. Refuse a misleading
 // 'backup complete' claim while ANY review JPEG or outfit edit is pending.
 // Reuse the initiating outer owner/UI lease for both v4 and durable v3.
 // Redeclaring assertExport in this scope would shadow the v4 guard in a TDZ.
 const pendingWrites=writes;
 const idle=()=>!busy&&!saving&&!captureProofTaking&&!cameraOpening&&
  !photoImportActive&&!videoImportActive&&!automaticRunning&&
  !automaticQueue.length&&!localPending.size&&!failedDraftCaptures.size&&
  !batch.length&&!stream&&!document.querySelector('dialog[open]')&&
  !(typeof boardHasUnsavedDraft==='function'&&boardHasUnsavedDraft())&&
  writes===pendingWrites;
 const report=value=>{try{assertExport();message(value);}catch{}};
 try{
  assertExport();
  if(!idle())throw Error('Save or review all unfinished Photo results and outfit edits before exporting. The default backup cannot restore them.');
  await pendingWrites;
  assertExport();
  if(!idle())throw Error('Your closet changed while preparing the backup. Finish saving and try again.');
  const {exportDurableOwnerBackupM3}=
   await import('./native-default-verified-backup-export-m3.mjs');
  assertExport();
  const researchWearV6=wearBackupV6ResearchUI();
  const result=await exportDurableOwnerBackupM3({
   ownerDB:exportLease.ownerDB,
   ownerId:window.closetAuth.user.id,
   assertCompleteWardrobe,assertLease:assertExport,
   researchWearV6,
   assertIdle:()=>{
    if(!idle())throw Error('An original photo or outfit changed during backup export. Retry after saving.');
   }
  });
  assertExport();
  const blob=new Blob([result.json],{type:'application/json'});
  if(blob.size>100*1024*1024)
   throw Error('This backup exceeds the 100 MB import limit. No incomplete backup was downloaded.');
  const url=URL.createObjectURL(blob),a=node('a');
  a.href=url;a.download=researchWearV6?'closet-current-research-v6.json':'closet-current-backup.json';
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
  report(result.data.version===6?
   'Research v6 backup downloaded with '+result.data.wearHistory.events.length+' wear records. Older app versions cannot restore this file. Store it securely.':result.data.version===5?
   'Version 5 backup downloaded with your outfit favorites and collections. Keep this file for local restore.':
   'Saved clothing, inspiration and outfits downloaded from verified private storage. This v3 backup cannot restore unfinished Photo results; review them before your next export.');
 }catch(error){
  report(error?.message?.startsWith('M3_EXPORT_UNFINISHED_PHOTOS')?
   'Unfinished photos are on this device but missing from v3 backups. Save or review every Photo result first; no partial backup was downloaded.':
   error?.message==='M3_EXPORT_SHARED_ORIGINAL_RESTORE_UNSUPPORTED'?
    'Backup not downloaded: two saved garments share original or display photograph content, and this backup format cannot safely restore them as separate pieces. Your originals and saved clothing remain on this device. Do not delete or reset this closet.':
   error?.message?.startsWith('M3_EXPORT_')?
    'Backup not downloaded: private photos or outfit data could not be verified ('+
    error.message+'). Your originals remain unchanged.':
    error.message||'Private backup was not downloaded. Your original photos remain unchanged.');
 }
  }
 }catch{exportMessage('Private backup failed; sign in and retry. No data changed.');}
 finally{
  try{exportLease.assertLease();if(button?.isConnected)button.disabled=false;}catch{}
 }
};
// A45: isolated fixture UI only. Real accounts and hosted origins must
// retain the ordinary v3/v5 path, even if a research URL is supplied.
function wearBackupV6ResearchUI(){
 const query=new URLSearchParams(location.search);
 return query.get('wearBackupV6')==='research'&&location.hostname==='127.0.0.1'&&
  ['synthetic-assignment-45-a','synthetic-assignment-45-b'].includes(window.closetAuth?.user?.id)&&
  !['restoreAtomic01','losslessV4M3','nativeLossless04','legacyAtomicM3'].some(key=>query.get(key)==='research');
}
$('import').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;if(!db)return message('Browser storage is unavailable.');if(file.size>100*1024*1024)return message('Backup must be smaller than 100 MB.');
 // A file read and owner confirmation may each take arbitrarily long.
 // A backup selected by one account can never be restored into the next.
 let importLease;
 try{importLease=ownerWardrobeMutationLease();}catch{return message('Sign in to import a private backup.');}
 const input=$('import');if(input?.disabled)return;
 if(input)input.disabled=true;
 let reloadRequired=false;
 const assertImport=()=>{
  importLease.assertLease();
  // An authenticated principal alone is not enough: a private restore must
  // also stop when the UI has relocked, even if auth/DB have not rotated yet.
  if($('authGate')?.hidden!==true||$('appShell')?.hidden!==false)
   throw Error('Private wardrobe is locked; sign in again before importing.');
 };
 const importMessage=value=>{try{assertImport();message(value);}catch{}};
 // A committed transaction with an uncertain view must fence every stale owner mutation.
 const requireCommittedReload=()=>{
  reloadRequired=true;
  try{assertImport();window.closetAuth.lockForWardrobeRecovery();}catch{}
 };
 try{const data=JSON.parse(await file.text());assertImport();
 if(new URLSearchParams(location.search).get('restoreAtomic01')==='research'){
   if(new URLSearchParams(location.search).get('nativeLossless04')!=='research'||
      !window.restoreAtomic01Bridge)throw Error('Verified lossless restore unavailable; nothing changed');
   assertImport();
   const restoreBridge=window.restoreAtomic01Bridge;
   const assertRestore=()=>{
    assertImport();
    // A replacement restore controller must not inherit a pending old UI
    // consent callback or publish an old controller's completed status.
    if(window.restoreAtomic01Bridge!==restoreBridge)
     throw Error('Private recovery controls changed. Reopen My Closet and verify restore status.');
   };
   assertRestore();
   const result=await restoreBridge.importBackup(data,{
    confirm:({incoming,existing,savedExisting})=>{assertRestore();const accepted=confirm(
     'Replace '+existing+' existing clothes and '+savedExisting+' saved outfits with '+
     incoming.itemCount+' backup clothes and '+incoming.savedCount+
     ' saved outfits? The old local version will be replaced. Cancel keeps everything unchanged.');
     assertRestore();return accepted;}
   });
   assertRestore();
   if(result.cancelled)return importMessage('Restore canceled. Your original closet is unchanged.');
   importMessage('All clothing photos, category corrections and outfits restored together.');
   return;
  }
  // Separate opt-in v4 owner acceptance: validate EVERY saved and pending
  // original before confirmation. One restore transaction replaces items,
  // Photo results, inspiration, outfits and private cloud-dirty revision.
  if(new URLSearchParams(location.search).get('losslessV4M3')==='research'&&data?.version===4){
   const initialWrites=writes;
   const idle=()=>!busy&&!saving&&!captureProofTaking&&!cameraOpening&&
    !photoImportActive&&!videoImportActive&&!automaticRunning&&
    !automaticQueue.length&&!localPending.size&&!failedDraftCaptures.size&&
    !stream&&!document.querySelector('dialog[open]')&&
    !(typeof boardHasUnsavedDraft==='function'&&boardHasUnsavedDraft())&&
    window.native3D05Bridge?.state?.().active!==true&&
    writes===initialWrites;
   const check=()=>{assertImport();if(!idle())throw Error(
    'Finish unsaved photos, recognition and outfit edits before restoring. Your current originals are unchanged.');};
   check();await initialWrites;check();
   const {restoreLosslessV4M3}=
    await import('./native-lossless-v4-owner-acceptance-m3.mjs');
   check();
   const restored=await restoreLosslessV4M3({
    ownerDB:importLease.ownerDB,ownerId:window.closetAuth.user.id,
    assertLease:assertImport,assertIdle:check,data,
    confirm:({incoming,existing,existingDrafts,incomingDrafts})=>{
     check();
     const approved=confirm('Replace '+existing+' saved clothes and '+
      existingDrafts+' unfinished photos with '+incoming.itemCount+
      ' saved clothes and '+incomingDrafts+
      ' unfinished photos from this owner-bound v4 backup? '+
      'All outfits and corrections also change. Cancel preserves everything.');
     check();return approved;
    }
   });
   // At this boundary the exact-owner transaction has completed (or the
   // owner cancelled). Never convert a committed restore into a misleading
   // failure because a new camera operation began after disk acknowledgement.
   assertImport();
   if(restored.cancelled)return importMessage('Full v4 restore canceled. All original photographs were preserved.');
   // This commit has ALREADY succeeded. A failed asynchronous screen refresh
   // is NOT a failed transaction. Never claim an atomic restore was rolled back
   // after the database has acknowledged the new draft and saved JPEGs.
   window.closetCloud?.changed?.();
   try{
    if(typeof mission3ReloadOwnerCloudView!=='function')
     throw Error('Owner-private view refresh unavailable');
    await mission3ReloadOwnerCloudView(importLease,{queueUnreviewed:false});
    assertImport();
    importMessage('Full owner-bound v4 backup restored atomically, including '+
     restored.pendingOriginals+' unfinished original photos. Review Photo results.');
   }catch(error){
    assertImport();
    importMessage('Full v4 backup restored on this device. Reload My Closet and Photo results to view all original photographs.');
   }
   return;
  }
  if(new URLSearchParams(location.search).get('nativeLossless04')==='research')
   throw Error('Import blocked in lossless research mode BEFORE any wardrobe write: atomic wardrobe+outfit restore requires separate acceptance');
  // Mission 3 research-only: legacy v1-v3 IMPORT is a single CAS-bound
  // IndexedDB write for clothes, inspiration, outfit board and cloud revision.
  // The production legacy path below stays unchanged until owner release.
  if(new URLSearchParams(location.search).get('legacyAtomicM3')==='research'){
   assertImport();
   if(typeof boardHasUnsavedDraft==='function'&&boardHasUnsavedDraft())
    throw Error('Save or discard your unfinished outfit changes before importing.');
   const {prepareLegacyAtomicM3,commitLegacyAtomicM3}=
    await import('../research/mission3-legacy-atomic-import/legacy-atomic-merge.mjs');
   assertImport();
   const ownerId=window.closetAuth?.user?.id;
   const prepared=await prepareLegacyAtomicM3({
    data,ownerDB:importLease.ownerDB,ownerId,assertLease:assertImport,
    normalizeClothing,validLook,cleanOutfitBoard
   });
   assertImport();
   if(!confirm('Import '+prepared.counts.garments+' clothing pieces, '+
      prepared.counts.looks+' inspiration looks and '+
      prepared.counts.savedOutfits+' saved outfits together? All changes are atomic; '+
      'Cancel or a conflict keeps the existing closet unchanged.'))
    return importMessage('Import canceled. Your closet is unchanged.');
   assertImport();
   const operation=writes.then(()=>{
    assertImport();
    if(typeof boardHasUnsavedDraft==='function'&&boardHasUnsavedDraft())
     throw Error('Your outfit changed during import. Save it and retry.');
    return commitLegacyAtomicM3({
     ownerDB:importLease.ownerDB,ownerId,assertLease:assertImport,
     prepared,confirmed:true
    });
   });
   writes=operation.catch(()=>{});
   await operation;
   assertImport();
   window.closetCloud?.changed?.();
   try{
    if(typeof mission3ReloadOwnerCloudView!=='function')
     throw Error('Owner-private closet refresh unavailable');
    await mission3ReloadOwnerCloudView(importLease,{queueUnreviewed:false});
    assertImport();
    importMessage('Clothing, inspiration and outfits imported atomically.');
   }catch(error){
    // Commit has ALREADY succeeded. Never tell the owner nothing was saved.
    assertImport();
    importMessage('Backup imported atomically. Reload My Closet to refresh the view.');
   }
   return;
  }
  // Finish any review that already started before taking the backup snapshot.
  // The disabled picker prevents new background reviews until refresh completes.
  if(memoryReviewTask){await memoryReviewTask;assertImport();}
  const researchWearV6=data?.version===6&&wearBackupV6ResearchUI();
  // Default owner-private v1-v3 import must never partially write clothing,
  // inspiration and outfit state, or overwrite a different original JPEG
  // under a colliding garment ID. Exact-source validation happens BEFORE
  // the explicit confirmation and the native transaction rechecks all
  // previous records against a single owner-private snapshot.
  const idle=()=>!busy&&!saving&&!captureProofTaking&&!cameraOpening&&
   !photoImportActive&&!videoImportActive&&!automaticRunning&&
   !automaticQueue.length&&!localPending.size&&!failedDraftCaptures.size&&
   !stream&&!document.querySelector('dialog[open]')&&
   !(typeof boardHasUnsavedDraft==='function'&&boardHasUnsavedDraft())&&
   (!researchWearV6||!outfitWearBusy);
  if(!idle())throw Error('Finish saving your photos and outfit changes before importing a backup.');
  const {prepareDefaultAtomicM3,commitDefaultAtomicM3}=
   await import('./native-default-atomic-import-m3.mjs');
  assertImport();
  const ownerId=window.closetAuth?.user?.id;
  const prepared=await prepareDefaultAtomicM3({
   data,ownerDB:importLease.ownerDB,ownerId,assertLease:assertImport,
   normalizeClothing,validLook,cleanOutfitBoard,assertCompleteWardrobe,researchWearV6
  });
  assertImport();
  if(!idle())throw Error('Your photo or outfit changed during backup validation. Retry when it is saved.');
  if(!confirm('Import '+prepared.counts.garments+' clothes, '+
     prepared.counts.looks+' inspiration looks and '+
     prepared.counts.savedOutfits+' outfits'+(researchWearV6?' and '+prepared.wearHistory.events.length+' total wear records (including existing records)':'')+' in one private transaction? '+
     'Matching IDs update only if their original photos match. '+
     'Cancel or any conflict leaves your current wardrobe unchanged.'))
   return importMessage('Import canceled. Your original closet was preserved.');
  assertImport();
  const operation=writes.then(()=>{
   assertImport();
   if(!idle())throw Error('A photo or outfit changed during backup confirmation. Retry when it is saved.');
   return commitDefaultAtomicM3({
    ownerDB:importLease.ownerDB,ownerId,assertLease:assertImport,
    prepared,confirmed:true,researchWearV6
   });
  });
  writes=operation.catch(()=>{});
  await operation;
  assertImport();
  try{
   if(!researchWearV6)window.closetCloud?.changed?.();
   if(typeof mission3ReloadOwnerCloudView!=='function')
    throw Error('Owner-private wardrobe refresh unavailable');
   await mission3ReloadOwnerCloudView(importLease,{queueUnreviewed:false});
   assertImport();
   if(researchWearV6){
    const session=outfitWearSession();
    if(!session||outfitWearBusy)throw Error('Wear history refresh requires reload');
    outfitWearLoaded=false;outfitWearEvents=[];renderOutfitWearHistory();
    outfitWearBusy=true;
    try{
     const result=await transactOutfitWear(session,'read');
     assertImport();if(!session.current())throw Error('Wear history session changed');
     outfitWearEvents=result.events;outfitWearLoaded=true;
    }finally{if(session.current()){outfitWearBusy=false;renderOutfitWearHistory();}}
    importMessage('Research v6 backup restored atomically with wear history and original photos.');
   }else importMessage('Backup imported atomically. All original photos and outfits were preserved.');
  }catch(error){
   // The atomic commit already succeeded; a stale UI refresh cannot undo
   // the import and must not falsely claim nothing was saved on this device.
   requireCommittedReload();
  }
 }catch(err){
  const reason=String(err?.message||'');
  if(reason==='LEGACY_ATOMIC_COMMIT_REQUIRES_RELOAD'||reason==='LEGACY_ATOMIC_SESSION_REVOKED_AFTER_COMMIT_RELOAD'){
   requireCommittedReload();return;
  }
  importMessage(reason==='LEGACY_ATOMIC_DUPLICATE_ORIGINAL_REQUIRES_OWNER_REVIEW'
   ?'This backup repeats an original photo already linked to a saved closet piece. Nothing was imported. Open My Closet to review the saved piece, and separately review any additional garment from that photo before trying again.'
   :reason==='LEGACY_ATOMIC_ORIGINAL_SHA_REQUIRED'
   ?'This backup has an original photo without a verification checksum. Nothing was imported. Export a fresh backup from the original signed-in closet and try again.'
   :reason==='LEGACY_ATOMIC_ORIGINAL_SHA_CLAIM_CONFLICT'
   ?'This backup has conflicting verification checksums for one original photo. Nothing was imported. Re-export from the original signed-in closet without changing the photo or its receipts.'
   :reason||'Import failed.');
 }finally{
  try{
   importLease.assertLease();
   if(input?.isConnected&&!reloadRequired){input.disabled=false;scheduleMemoryReview();}
  }catch{}
 }};
window.addEventListener('beforeunload',e=>{if(batch.length||busy){e.preventDefault();e.returnValue='';}});
// Startup recovery is a display-only projection; never rewrite or delete
// the private stored rows to repair their shape. Conflicting IDs are all
// withheld, not resolved by choosing whichever record arrived first.
// Read saved and unfinished garments in one native snapshot. Separate
// transactions can straddle another tab's atomic draft-to-saved commit.
function readStartupWardrobeSnapshot(ownerDB){
 return new Promise((resolve,reject)=>{
  let tx;
  try{
   tx=ownerDB.transaction(['items','state'],'readonly');
   const saved=tx.objectStore('items').getAll();
   const draft=tx.objectStore('state').get('draft');
   tx.oncomplete=()=>{
    const record=draft.result;
    const batch=record===undefined?[]:record?.batch;
    const draftContainerDamaged=!Array.isArray(batch);
    resolve({loadedItems:saved.result,loadedDraft:draftContainerDamaged?[]:batch,draftContainerDamaged});
   };
   tx.onabort=tx.onerror=()=>reject(tx.error||Error('CLOSET_STARTUP_SNAPSHOT_READ_FAILED'));
  }catch(error){reject(error);}
 });
}
function partitionStartupWardrobe(saved,drafts,owner){
 if(!Array.isArray(saved)||!Array.isArray(drafts)||typeof owner!=='string'||!owner)
  throw Error('CLOSET_STARTUP_INVALID_ROSTER');
 const counts=new Map();
 for(const row of [...saved,...drafts]){
  if(row&&typeof row==='object'&&typeof row.id==='string'&&row.id.trim())
   counts.set(row.id,(counts.get(row.id)||0)+1);
 }
 let invalid=0;
 const select=rows=>rows.flatMap(row=>{
  try{
   if(!row||Object.getPrototypeOf(row)!==Object.prototype||
      typeof row.id!=='string'||!row.id.trim()||counts.get(row.id)!==1||
      (row.ownerId!=null&&row.ownerId!==owner)||
      typeof row.image!=='string'||!row.image.trim()||
      ['name','color','notes'].some(k=>row[k]!=null&&typeof row[k]!=='string'))
    throw Error('CLOSET_STARTUP_INVALID_GARMENT');
   // Accept older photo records lacking a name; never modify stored bytes.
   const normalized=normalizeClothing({...row,name:row.name??''});
   return [normalized];
  }catch{invalid++;return [];}
 });
 return {items:select(saved),batch:select(drafts),get invalid(){return invalid;}};
}
function assertCompleteWardrobe(saved,state,owner){
 const incomplete=()=>Object.assign(Error(
  'Wardrobe recovery required. A stored garment, unfinished photo or outfit could not be verified. Keep this device and your original backup; reload after recovery.'
 ),{code:'CLOSET_INCOMPLETE_WARDROBE'});
 const draft=state.find(row=>row.id==='draft');
 let roster;
 try{roster=partitionStartupWardrobe(saved,draft===undefined?[]:draft.batch,owner);}
 catch{throw incomplete();}
 if(roster.invalid)throw incomplete();
 const looks=state.find(row=>row.id==='looks');
 if(looks!==undefined&&!Array.isArray(looks.looks))throw incomplete();
 const board=state.find(row=>row.id==='outfit-board');
 if(board===undefined)return;
 const ids=new Set(roster.items.map(row=>row.id));
 const validOutfit=outfit=>{
  if(!outfit||Object.getPrototypeOf(outfit)!==Object.prototype||
     !outfit.slots||Object.getPrototypeOf(outfit.slots)!==Object.prototype)return false;
  const references=Object.values(outfit.slots);
  return new Set(references).size===references.length&&references.every(id=>ids.has(id));
 };
 if(!Array.isArray(board.saved)||!validOutfit(board.current)||!board.saved.every(validOutfit))
  throw incomplete();
}
function renderStartupWardrobeRecovery(){
 // No regular edit, crop, index, styling or automatic-recognition controls
 // are constructed from an incomplete roster. Keep the native DB closed.
 $('reviewCount').textContent=batch.length;
 $('closetCount').textContent=items.length;
 $('sessionCount').textContent=session;
 const warning='Some stored wardrobe records need recovery. '+startupWardrobeRecoveryCount+
  ' record(s) could not be displayed. Your remaining photos are view-only; no stored records were deleted. Keep your original backup and reload after recovery.';
 message(warning);
 controls(true);
 $('closetCollection').hidden=false;
 $('closetLayout').classList.add('is-browsing');
 $('closetCollectionTitle').textContent='Available clothing';
 $('closetBack').hidden=true;
 $('closetCollection').querySelector('.closet-refine').hidden=true;
 for(const id of ['export','import','saveBoard','closetSaveLook','closetStyleLook','search'])
  $(id).disabled=true;
 for(const [id,rows] of [['closetGrid',items],['reviewGrid',batch],['scanResults',batch]]){
  const grid=$(id);grid.replaceChildren();
  grid.append(node('p',warning,'fine'));
  for(const item of rows){
   const card=node('article',null,'card'),body=node('div',null,'card-body');
   // Local embedded images only in this diagnostic view; no external fetch.
   if(/^data:image\/(?:jpeg|png|webp|gif);base64,/i.test(item.image)){
    const im=node('img');im.src=item.image;im.alt=item.name||'Clothing photo';im.loading='lazy';card.append(im);
   }
   body.append(node('h3',item.name||'Clothing photo'),node('p',item.category+' · '+item.itemType));
   card.append(body);grid.append(card);
  }
 }
}
const closetReady=(async()=>{
 await window.closetAuth.ready;
 const auth=window.closetAuth,owner=auth?.user?.id,epoch=captureOperationEpoch;
 const current=()=>!!owner&&epoch===captureOperationEpoch&&window.closetAuth===auth&&
  auth.user?.id===owner;
 let connection=null;
 try{
  if(!current())return;
  auth.assertCurrent?.();
  connection=await openDB();
  if(!current()){connection.close();return;}
  if(invalidDBHandles.has(connection)){connection.close();auth.lockForStorageReopen();return;}
  auth.assertCurrent?.();
  // Keep both asynchronous reads on the initiating account's DB. Do not
  // publish either owner's photos until the entire local roster loads.
  const {loadedItems,loadedDraft,draftContainerDamaged}=await readStartupWardrobeSnapshot(connection);
  if(!current()){connection.close();return;}
  if(invalidDBHandles.has(connection)){connection.close();auth.lockForStorageReopen();return;}
  auth.assertCurrent?.();
  if(db&&db!==connection){connection.close();return;}
  const roster=partitionStartupWardrobe(loadedItems,loadedDraft,owner);
  if(roster.invalid||draftContainerDamaged){
   // Never authorize writes, background recognition or backup from a
   // filtered roster. Keep original durable records exactly as read.
   connection.close();connection=null;
   startupWardrobeRecoveryCount=roster.invalid+(draftContainerDamaged?1:0);
   items=roster.items;batch=roster.batch;
   render();return;
  }
  db=connection;items=roster.items;batch=roster.batch;
  for(const item of batch)if(item.outfitSourceId&&item.requiresOwnershipConfirmation){
   item.requiresOwnershipConfirmation=false;item.localAnalyzed=false;
  }
  if(batch.length)message(`${batch.length} unfinished photos are waiting in More → Photo results.`);
 }catch(error){
  if(connection&&db!==connection)try{connection.close();}catch{}
  if(!current())return;
  if(error?.name==='VersionError'||error?.code==='STORAGE_REOPEN_REQUIRED'){
   auth.lockForStorageReopen(error?.name==='VersionError'?'newer-version':'blocked');return;
  }
  message('Browser storage is unavailable. Use a regular browser to save your closet.');
 }
 if(!current())return;
 render();for(const item of batch)if(!item.localAnalyzed)queueAutomatic(item);
})();

/**
 * INDEX-02 is opt-in research ONLY. Default app behavior does not load this
 * module. The exact owner-bound database is checked before every saved read.
 * No production deployment, schema migration, new network call or photo copy.
 */
if(new URLSearchParams(location.search).get('index02')==='after'){
 closetReady.then(async()=>{
  const signed=window.closetAuth?.user?.id;
  if(!signed||db?.name!=='closet-current-user-'+signed)throw Error('INDEX-02 sign-in/owner database mismatch');
  const {createMobileWardrobeIndex02}=await import('../research/wardrobe-index-02/mobile-index-app.mjs');
  if(db?.name!=='closet-current-user-'+window.closetAuth?.user?.id)
   throw Error('INDEX-02 account changed during research import');
  const bridge=createMobileWardrobeIndex02({
   document,closetElement:$('closet'),
   authenticatedOwner:()=>window.closetAuth?.user?.id||null,
   async readSavedItems(){
    const owner=window.closetAuth?.user?.id;
    if(!owner||db?.name!=='closet-current-user-'+owner)throw Error('INDEX-02 owner-bound storage unavailable');
    const rows=await readAll();
    if(!owner||db?.name!=='closet-current-user-'+owner||window.closetAuth?.user?.id!==owner)
     throw Error('INDEX-02 changed account while indexing');
    return rows;
   },
   onRerender:render
  });
  window.closetIndex02=bridge;
  await bridge.refresh();
 }).catch(()=>message('The optional closet index could not load. Your saved clothes and original photos are unchanged.'));
}


for(const c of categories.slice(1))$('batchCategory').append(node('option',c));
$('applyCategory').onclick=async()=>{
 const button=$('applyCategory');if(button.disabled)return;
 // A bulk review is bound to the exact signed account, DB and login epoch.
 // Native IndexedDB CAS guards durable photographs; this extra lease guards
 // the UI finalizer against signout and same-owner-ID relogin after commit.
 let lease;
 try{lease=ownerWardrobeMutationLease();}catch{return;}
 const category=$('batchCategory').value;
 if(!category)return message('Choose a category for this batch.');
 if(localPending.size||automaticRunning)return message('Finish current photo checks before changing a batch category.');
 const changed=batch.filter(item=>item.category==='Uncategorized').map(item=>({
  item,before:structuredClone(item),after:normalizeClothing({...structuredClone(item),category})
 }));
 if(!changed.length)return message('There are no uncategorized photographs to change.');
 const stillReviewing=()=>!localPending.size&&!automaticRunning&&!changed.some(x=>
  !batch.includes(x.item)||JSON.stringify(normalizeClothing(x.item))!==
   JSON.stringify(normalizeClothing(x.before)));
 button.disabled=true;
 try{
  await commitReviewedDraftCAS(changed.map(x=>({before:x.before,after:x.after})),()=>{
   lease.assertLease();
   if(!stillReviewing())throw Error('CLOSET_STALE_DRAFT_RELOAD_PHOTO_RESULTS');
  });
  // Commit may already be durable. Never paint an older owner's category
  // into a replacement session, nor claim a committed write was lost.
  lease.assertLease();
  if(!stillReviewing()){
   message('Categories saved in private device storage, but Photo results changed while saving. Refresh Photo results before reviewing.');
   return;
  }
  for(const x of changed)Object.assign(x.item,x.after);
  render();message(`Category applied to ${changed.length} uncategorized candidates.`);
 }catch(error){
  try{lease.assertLease();}catch{return;}
  // A revoked operation may have committed before its callback rejected;
  // fail closed about ACK rather than falsely declaring "not saved."
  message('Could not confirm this category update. Original photos were not discarded. Refresh Photo results before reviewing or trying again.');
 }finally{
  try{lease.assertLease();if(button.isConnected)button.disabled=false;}catch{}
 }
};

for(const season of clothingSchema.seasons.slice(0,4))$('seasonFilter').append(node('option',season));for(const sleeve of clothingSchema.sleeve)$('sleeveFilter').append(node('option',sleeve));$('seasonFilter').onchange=render;$('sleeveFilter').onchange=render;

function stopRecognitionWorker(text,eventType='worker_start_failed'){
 if(typeof recordDeviceEvent==='function')recordDeviceEvent(eventType);
 localReady=false;recognitionUnavailable=true;recognitionState.phase='failed';recognitionState.percent=null;
 for(const job of localJobs.values()){clearTimeout(job.timer);job.reject(Error(text));}
 localJobs.clear();if(localWorker)localWorker.terminate();localWorker=null;renderRecognitionNotice();
}
function localRequest(type,image,itemId,hint){
 return new Promise((resolve,reject)=>{
  try{
   if(!localWorker){
    localWorker=new Worker('local-worker.mjs'+(recognitionAssetVersion?'?v='+recognitionAssetVersion:''),{type:'module'});
    const worker=localWorker;
    localWorker.onmessage=event=>{
     if(worker!==localWorker)return;
     const data=event.data;
     if(data.type==='progress'){
      for(const job of localJobs.values())if(job.type==='load')job.touch();
      if(typeof recordDeviceEvent==='function')recordDeviceEvent('scanner_progress',{stage:data.phase||data.stage,percent:data.percent});
      if(data.stage==='weights'&&Number.isFinite(data.percent))recognitionState.percent=Math.max(recognitionState.percent||0,data.percent);
      renderRecognitionNotice();return;
     }
     const job=localJobs.get(data.id);if(!job)return;
     if(data.type==='identified'){const item=batch.find(x=>x.id===job.itemId);if(item&&!item.userAdjusted&&segmentationAllows(item,data.choice)){applyLocalChoice(item,data.choice);render();}return;}
     clearTimeout(job.timer);localJobs.delete(data.id);
     if(data.type==='error'){localReady=false;if(typeof recordDeviceEvent==='function')recordDeviceEvent('scanner_error',{stage:data.stage,code:data.code,durationMs:Date.now()-job.started});job.reject(Error(data.text));}else job.resolve(data);
    };
    localWorker.onerror=()=>{if(worker===localWorker)stopRecognitionWorker('Local recognition is unavailable. Try again or use Adjust.');};
   }
   const id=crypto.randomUUID(),started=Date.now();
   const job={resolve,reject,type,itemId,started,timer:null,touch(){
    clearTimeout(job.timer);
    const remaining=(type==='load'?300000:60000)-(Date.now()-started);
    job.timer=setTimeout(()=>stopRecognitionWorker('Recognition timed out. Your photos are kept. Try again or use Adjust.','timeout'),Math.max(0,Math.min(type==='load'?60000:remaining,remaining)));
   }};
   localJobs.set(id,job);job.touch();localWorker.postMessage({type,id,image,hint});
  }catch{stopRecognitionWorker('Recognition could not start. Try again or use Adjust.');reject(Error('Recognition could not start.'));}
 });
}
async function enableLocal({backgroundMemory=false}={}){
 if(localReady)return true;
 const refreshScannerUi=()=>backgroundMemory?refreshRecognitionMemorySurfaces():render();
 if(!localLoadPromise){
  const epoch=captureOperationEpoch;
  const loading=(async()=>{
   recognitionState.phase='loading';recognitionState.percent=null;if(typeof recordDeviceEvent==='function')recordDeviceEvent('setup_start');const setupStarted=Date.now();refreshScannerUi();
   try{
    await localRequest('load');
    if(epoch!==captureOperationEpoch)throw Error('Recognition account session ended');
    localReady=true;recognitionUnavailable=false;scheduleMemoryReview();if(typeof recordDeviceEvent==='function')recordDeviceEvent('setup_ready',{durationMs:Date.now()-setupStarted});recognitionState.phase='ready';recognitionState.percent=null;refreshScannerUi();return true;
   }catch(error){if(epoch===captureOperationEpoch){recognitionState.phase='failed';renderRecognitionNotice();}throw error;}
   finally{if(localLoadPromise===loading)localLoadPromise=null;}
  })();
  localLoadPromise=loading;
 }
 return localLoadPromise;
}
function segmentationAllows(item,choice){
 const hint=item.segmentHint;if(!hint)return true;
 return !hint.clipped&&Array.isArray(hint.categories)&&hint.categories.includes(choice.category)&&(!hint.types?.length||choice.itemType==='Unknown'||hint.types.includes(choice.itemType));
}
function applyLocalChoice(item,choice,overwrite=false){
 if(choice.category==='Uncategorized')return;
 if(overwrite||item.category==='Uncategorized')item.category=choice.category;
 if(item.category===choice.category){if(overwrite||!item.itemType||item.itemType==='Unknown')item.itemType=choice.itemType;if(overwrite||!item.sleeveLength||item.sleeveLength==='Unknown')item.sleeveLength=choice.sleeveLength;}
 if(!item.name?.trim())item.name=choice.label.replace(/^a |^an /,'').replace(/^./,c=>c.toUpperCase());
 Object.assign(item,normalizeClothing(item));item.localStatus='Local suggestion applied. Confirm the category, sleeves, and seasons before saving.';
}
async function saveIndexed(item,index04ApprovedOwner=null,expectedDraftForIndex=null){
 const index04Active=typeof index04ResearchActive!=='undefined'&&index04ResearchActive;
 const epoch=captureOperationEpoch,ownerDB=db,auth=window.closetAuth,owner=auth?.user?.id;
 if(!owner||!ownerDB||ownerDB.name!=='closet-current-user-'+owner)return false;
 if(index04Active&&(!index04ApprovedOwner||owner!==index04ApprovedOwner))return false;
 // Freeze source identity BEFORE the queued write. Model suggestions may
 // change color/category, but a different photo or human-reviewed draft may
 // never be silently consumed by an old recognition result.
 const expected={
  id:item.id,image:item.image,ownerId:item.ownerId||null,
  sourceSHA256:item.sourceSHA256||null,
  originalSHA256:item.originalPhoto?.sha256||null,
  originalImage:item.originalPhoto?.image||null,
  outfitSourceId:item.outfitSourceId||null
 };
 const value={...normalizeClothing(item),name:item.name.trim()||'Closet piece',savedAt:new Date().toISOString(),indexedAt:new Date().toISOString()};
 const current=()=>!!owner&&window.closetAuth===auth&&auth.user?.id===owner&&
  epoch===captureOperationEpoch&&db===ownerDB&&ownerDB.name==='closet-current-user-'+owner;
 const saved=await queued(()=>new Promise((resolve,reject)=>{
  try{auth.assertCurrent?.();}catch(error){reject(error);return;}
  if(!current()||!batch.includes(item)||item.userAdjusted||
     item.requiresOwnershipConfirmation||
     (index04Active&&owner!==index04ApprovedOwner))return resolve(false);
  const tx=ownerDB.transaction(['items','state'],'readwrite');
  const savedStore=tx.objectStore('items'),draftStore=tx.objectStore('state');
  let failure;
  const abort=error=>{failure=error;try{tx.abort();}catch{}};
  const existing=savedStore.get(value.id);
  existing.onsuccess=()=>{
   try{
    auth.assertCurrent?.();
    if(!current()||!batch.includes(item)||item.userAdjusted||
       item.requiresOwnershipConfirmation||existing.result)
     throw Error('CLOSET_AUTO_INDEX_STALE_REVIEW');
    const persisted=draftStore.get('draft');
    persisted.onsuccess=()=>{
     try{
      auth.assertCurrent?.();
      if(!current()||!batch.includes(item)||item.userAdjusted||
         item.requiresOwnershipConfirmation)
       throw Error('CLOSET_AUTO_INDEX_STALE_REVIEW');
      const rows=persisted.result?.batch;
      if(!Array.isArray(rows))throw Error('CLOSET_AUTO_INDEX_STALE_REVIEW');
      const matches=rows.filter(row=>row?.id===value.id);
      if(matches.length!==1)throw Error('CLOSET_AUTO_INDEX_STALE_REVIEW');
      const draft=matches[0];
      // Immutable photo identity alone cannot prove no concurrent review edit.
      // Require the ENTIRE original row we started recognizing, including
      // color, garment type, size, notes and owner choices, to still match
      // exactly inside this same native IDB transaction. A newer same-owner
      // tab's change always wins; never overwrite it with a stale model.
      if(!expectedDraftForIndex||
         JSON.stringify(normalizeClothing(draft))!==
          JSON.stringify(normalizeClothing(expectedDraftForIndex)))
       throw Error('CLOSET_AUTO_INDEX_STALE_REVIEW');
      if((draft.ownerId||null)!==expected.ownerId||
         draft.image!==expected.image||
         (draft.sourceSHA256||null)!==expected.sourceSHA256||
         (draft.originalPhoto?.sha256||null)!==expected.originalSHA256||
         (draft.originalPhoto?.image||null)!==expected.originalImage||
         (draft.outfitSourceId||null)!==expected.outfitSourceId||
         draft.userAdjusted||draft.requiresOwnershipConfirmation||
         draft.colorSource==='user')
       throw Error('CLOSET_AUTO_INDEX_STALE_REVIEW');
      // M83: automatic indexing must obey the same persisted-source gate
      // as manually approved saves, not just an item-ID collision check.
      const savedRequest=savedStore.getAll();
      savedRequest.onsuccess=()=>{
       try{
        auth.assertCurrent?.();
        if(!current()||!batch.includes(item)||item.userAdjusted||
           item.requiresOwnershipConfirmation)
         throw Error('CLOSET_AUTO_INDEX_STALE_REVIEW');
        if(savedRequest.result.some(row=>{
         if(row.id===value.id)return false;
         if(row.image===value.image)return true;
         if(typeof row.originalPhoto?.image==='string'&&
            row.originalPhoto.image.length>0&&
            row.originalPhoto.image===value.originalPhoto?.image)return true;
         return [row.sourceSHA256,row.originalPhoto?.sha256].some(hash=>
          typeof hash==='string'&&/^[a-f0-9]{64}$/.test(hash)&&
          (hash===value.sourceSHA256||hash===value.originalPhoto?.sha256));
        }))
         throw Error('CLOSET_IDENTICAL_SAVED_PHOTO_REQUIRES_OWNER_REVIEW');
        // ADD detects ID collisions; draft deletion is in the SAME owner
        // transaction and cannot consume another tab's original/photo.
        savedStore.add(value);
        draftStore.put({id:'draft',batch:rows.filter(row=>row.id!==value.id)});
       }catch(error){abort(error);}
      };
      savedRequest.onerror=()=>abort(savedRequest.error||Error('Saved source comparison failed'));
     }catch(error){abort(error);}
    };
    persisted.onerror=()=>abort(persisted.error||Error('Draft read failed'));
   }catch(error){abort(error);}
  };
  existing.onerror=()=>abort(existing.error||Error('Saved clothing read failed'));
  tx.oncomplete=()=>{try{auth.assertCurrent?.();resolve(current());}catch(error){reject(error);}};
  tx.onerror=tx.onabort=()=>reject(failure||tx.error||Error('Automatic indexing interrupted'));
 }));
 if(!saved||!current())return false;
 if(!items.some(x=>x.id===item.id))items.push(value);
 // The transaction already committed the narrowed draft deletion. Do not
 // follow it with a blind whole-batch persist that could delete tab B's photo.
 batch=batch.filter(x=>x.id!==item.id);
 await nativeIndex07Refresh();return true;
}
async function recognizeItem(item){
 const index04Active=typeof index04ResearchActive!=='undefined'&&index04ResearchActive;
 const epoch=captureOperationEpoch;
 // Freeze the row BEFORE recognition edits status, inferred category/color or
 // asynchronous image quality/model checks.
 const expectedDraftForRecognition=structuredClone(item);
 const sameRecognitionLease=()=>epoch===captureOperationEpoch&&batch.includes(item);
 // The worker owns neither a newer owner decision nor a replacement crop.
 // Compare after asynchronous boundaries; refresh only after our own color fill.
 const reviewRevision=()=>JSON.stringify(['id','ownerId','image','originalPhoto','recognitionPhoto',
  'sourceSHA256','outfitSourceId','cropBounds','segmentHint','category','itemType','color',
  'colorSource','colorMethod','name','sleeveLength','pattern','fit','notes','seasons',
  'ownerConfirmed','ownerReviewed','confirmedDetails','ownerSourceReview88',
  'requiresOwnershipConfirmation'].map(key=>item[key]));
 let revision=reviewRevision(),superseded=false;
 const reviewInterrupted=()=>{
  if(!item.userAdjusted&&reviewRevision()===revision)return false;
  superseded=true;
  return true;
 };
 const scanStarted=Date.now();let savingIndexed=false,index04ApprovedOwner=null;recognitionState.activeId=item.id;item.scanFailed=false;item.saveFailed=false;item.localStatus='Checking photo quality…';render();
 try{
  if(reviewInterrupted())return false;
  item.localChoices=[];
  const quality=await checkPhoto(item.recognitionPhoto?.image||item.image);
  if(!sameRecognitionLease()||reviewInterrupted())return false;
  if(quality.blank){
   // A visual-quality heuristic is not permission to delete an original.
   // Keep the exact owner-private draft JPEG until the owner explicitly
   // reviews/removes it. The final per-row CAS persists only the status.
   item.localAnalyzed=true;
   item.localStatus='This photo may be blank or featureless. Original photo kept. Review it in Adjust or remove it yourself.';
   if(typeof recordDeviceEvent==='function')recordDeviceEvent('blank_review_required');
   return true;
  }
  if(!item.userAdjusted)Object.assign(item,ClothingDetails.fillColor(item,quality.colorEstimate));item.visualSignature=quality.signature;item.visualAspect=quality.aspect;
  revision=reviewRevision();
  const matches=[...items,...batch].filter(x=>x.id!==item.id);
  if(matches.some(x=>x.image===item.image)){
   // An exact source match can be called a possible duplicate, but it is
   // not authorization to discard an owner-private captured original.
   // Never silently remove a pending JPEG or merge physical garments.
   item.possibleDuplicate=true;item.localAnalyzed=true;
   item.localStatus='Possible exact duplicate photograph. Original photo kept. Compare it in Photo results and remove it only if you choose.';
   if(typeof recordDeviceEvent==='function')recordDeviceEvent('exact_duplicate_review_required');
   return true;
  }
  item.possibleDuplicate=matches.some(x=>Math.abs((x.visualAspect||0)-quality.aspect)<.02&&similarPhotos(quality.signature,x.visualSignature));
  if(recognitionUnavailable)throw Error('Recognition is unavailable. Try again or use Adjust.');
  item.localStatus='Identifying this garment…';render();
  let result;
  try{if(!localReady)await enableLocal();if(!sameRecognitionLease()||reviewInterrupted())return false;result=await localRequest('classify',item.recognitionPhoto?.image||item.image,item.id,item.segmentHint);}
  catch(error){if(!sameRecognitionLease()||reviewInterrupted())return false;recognitionUnavailable=true;throw error;}
  if(!sameRecognitionLease()||reviewInterrupted())return false;
  // Reject malformed identity claims before memory, metadata or INDEX-04.
  const topChoice=result?.choices?.[0];
  // The recipient's isolated-garment worker can report strong category-only
  // evidence with no confirmed subtype. Admit this shape only to review.
  const legacyBroad=result?.strong===true&&result?.categoryOnly===true&&
   (result.categoryConfirmed===undefined||result.categoryConfirmed===false)&&topChoice?.itemType==='Unknown';
  const categoryOnly=legacyBroad||(result?.categoryConfirmed===true&&result?.categoryOnly===true);
  const claimsIdentity=result?.strong===true||categoryOnly;
  const validFlags=result&&typeof result==='object'&&!Array.isArray(result)&&
   typeof result.strong==='boolean'&&Array.isArray(result.choices)&&
   (result.categoryConfirmed===undefined||typeof result.categoryConfirmed==='boolean')&&
   (result.categoryOnly===undefined||typeof result.categoryOnly==='boolean')&&
   (legacyBroad||(!(result.strong&&(result.categoryConfirmed||result.categoryOnly))&&
   Boolean(result.categoryConfirmed)===Boolean(result.categoryOnly)));
  const validChoice=topChoice&&typeof topChoice==='object'&&!Array.isArray(topChoice)&&
   typeof topChoice.category==='string'&&topChoice.category!=='Uncategorized'&&
   categories.includes(topChoice.category)&&
   typeof topChoice.itemType==='string'&&
   (categoryOnly?topChoice.itemType==='Unknown':topChoice.itemType!=='Unknown'&&
    Object.hasOwn(clothingSchema.types,topChoice.category)&&
    clothingSchema.types[topChoice.category].includes(topChoice.itemType))&&
   (topChoice.score===undefined||(Number.isFinite(topChoice.score)&&topChoice.score>=0&&topChoice.score<=1));
  if(!validFlags||(claimsIdentity&&!validChoice)){
   item.localAnalyzed=false;item.scanFailed=true;item.localChoices=[];item.requiresOwnershipConfirmation=true;
   item.localStatus=item.userAdjusted?'Your adjustments are preserved. Save this piece when ready.':
    'Recognition returned invalid garment information. Original photo kept. Confirm details in Adjust or retry.';
   return true;
  }
  // Known subtype confusions are not owner confirmation, even at high confidence.
  const subtypeReviewRequired=result.diagnostics?.mission1SubtypeSafety?.ownerSubtypeReviewRequired===true;
  const riskySubtypeReview=result.strong===true&&(
   (topChoice?.category==='Tops'&&['T-shirt','Sweatshirt','Blouse','Tunic'].includes(topChoice.itemType))||
   (topChoice?.category==='Shoes'&&['Sneakers','Ankle boots'].includes(topChoice.itemType))||
   (topChoice?.category==='Dresses'&&['Casual dress','Shirt dress','Sweater dress','Formal dress'].includes(topChoice.itemType)));
  if(subtypeReviewRequired||categoryOnly||riskySubtypeReview){
   // Keep existing fields and original source; do not apply predictions or index.
   item.requiresOwnershipConfirmation=true;item.localAnalyzed=true;item.localChoices=[];
   if(claimsIdentity){
    item.localChoices=[{kind:'owner-identity-review-v1',recordId:item.id,ownerId:item.ownerId,
     sourceSHA256:item.sourceSHA256,category:topChoice.category,itemType:topChoice.itemType}];
    if(!item.id||!item.ownerId||!/^[a-f0-9]{64}$/i.test(item.sourceSHA256||'')||
       item.originalPhoto?.sha256!==item.sourceSHA256||!item.image||item.image!==item.originalPhoto?.image||
       item.outfitSourceId||item.cropBounds||item.segmentHint||item.recognitionPhoto)item.localChoices=[];
   }
   const suggestion=claimsIdentity?'Photo suggests '+topChoice.category+(categoryOnly?'':' · '+topChoice.itemType)+'. ':'';
   item.localStatus=suggestion+'Garment category or subtype needs confirmation. Original photo kept. Confirm category, type and color in Adjust.';
   return true;
  }
  if(typeof ClothingMemory!=='undefined'&&ClothingMemory.valid(result.recognitionMemory))item.recognitionMemory=result.recognitionMemory;
  item.localAnalyzed=true;item.localChoices=[];
  // Diagnostic evidence contains category/type scores only, never wardrobe images.
  if(result.diagnostics)item.recognitionDiagnostics={reason:result.reason||null,...result.diagnostics};
  // INDEX-04 opt-in: before any model label is applied or automatically saved,
  // independently prove original input bytes, owner, reviewed type and duplicate.
  // Missing evidence sends the existing unsaved item to Adjust, not the DB.
  if(index04Active){
   try{
    const owner=window.closetAuth?.user?.id;
    if(!owner||db?.name!=='closet-current-user-'+owner)throw Error('owner-bound database missing');
    const saved=await readAll();
    if(window.closetAuth?.user?.id!==owner||db?.name!=='closet-current-user-'+owner)
     throw Error('account changed while reading');
    const {evaluateOwnerSavedRecognition04}=await import('../research/index-04/verified-saved-recognition.mjs');
    const decision=await evaluateOwnerSavedRecognition04({
     ownerId:owner,currentOwner:()=>window.closetAuth?.user?.id||null,
     record:item,recognition:result,savedItems:saved
    });
    if(!sameRecognitionLease()||reviewInterrupted())return false;
    if(!decision.autoSaveSafe){
     item.recognitionReviewReasons=[...decision.reviewReasons];
     const suggested=decision.suggestion.category!=='Uncategorized'
      ?'Photo suggests '+decision.suggestion.category+' · '+decision.suggestion.itemType+'. ':'';
     item.localStatus=suggested+'Please confirm this garment and color in Adjust before saving. Original photo kept.';
     return true;
    }
    index04ApprovedOwner=owner;
   }catch{
    if(!sameRecognitionLease()||reviewInterrupted())return false;
    item.localStatus='Automatic indexing needs source or account verification. Confirm this garment in Adjust; your photo is kept.';
    return true;
   }
  }
  // Proof of JPEG bytes is not independent proof of a single garment. With
  // INDEX-04 disabled, CAPTURE-PROOF still fails closed to manual Adjust.
  if(typeof captureProof01Active!=='undefined'&&captureProof01Active&&!index04Active){
   item.localStatus='Original verified. Confirm garment category and color in Adjust before saving.';
   return true;
  }
  const corePartial=!result.strong&&result.categoryConfirmed&&result.categoryOnly&&result.choices?.[0]&&result.choices[0].itemType==='Unknown';
  if(corePartial){
   if(item.userAdjusted||!segmentationAllows(item,result.choices[0])){item.localStatus=item.userAdjusted?'Your adjustments are preserved. Save this piece when ready.':'The clothing checks disagree. Use Adjust or take a clearer photo.';return true;}
   applyLocalChoice(item,result.choices[0]);item.name=[item.color,result.choices[0].category].filter(Boolean).join(' ');
   if(!item.color||item.color==='Unknown'){item.localStatus='Garment category recognized. Confirm the specific type and color in Adjust; optional details can stay blank.';return true;}
  }
  if(!result.strong&&!corePartial){if(typeof recordDeviceEvent==='function')recordDeviceEvent('not_recognized',{durationMs:Date.now()-scanStarted});item.localStatus=(item.possibleDuplicate?'Possible duplicate. ':'')+(item.color?'Color kept. Confirm the garment category and type in Adjust.':'Garment identity needs confirmation. Choose a color and category in Adjust.');return true;}
  if(!segmentationAllows(item,result.choices[0])){item.localStatus=item.segmentHint?.clipped?'This piece is partly outside the photo. Retake the whole garment or use Adjust.':'The clothing mask and garment checks disagree. Use Adjust or take a clearer photo.';return true;}
  if(item.userAdjusted){item.localStatus='Your adjustments are preserved. Save this piece when ready.';return true;}
  applyLocalChoice(item,result.choices[0]);
  Object.assign(item,ClothingDetails.fill(item,result.choices[0],result.details));
  item.name=[item.color,item.itemType&&item.itemType!=='Unknown'?item.itemType:item.category].filter(Boolean).join(' ');item.indexingLevel=item.itemType==='Unknown'?'category-color':'specific-type';
  if(item.possibleDuplicate){if(typeof recordDeviceEvent==='function')recordDeviceEvent('duplicate_review');item.localStatus='Possible duplicate: compare this photo with your closet before saving.';return true;}
  if(item.requiresOwnershipConfirmation||item.intakeOwnerReviewRequired===true){item.localStatus='Identified. Add this piece only if it belongs in your closet.';return true;}
  item.localStatus='Recognized. Saving to your closet…';
  savingIndexed=true;
  const wasSaved=await saveIndexed(item,index04ApprovedOwner,expectedDraftForRecognition);
  if(epoch!==captureOperationEpoch)return false;
  if(!wasSaved){
   // A refused automatic index is NOT an acknowledged closet save.
   // Restore the pending-review status path so finally awaits its exact
   // source-CAS transaction. Do not erase the original or another tab's edit.
   savingIndexed=false;
   item.saveFailed=true;
   recognitionState.phase='save-failed';
   item.localStatus=index04Active
    ?'Automatic save needs owner confirmation or current source verification. Original photo kept; review in Adjust.'
    :'Recognized but NOT saved to your closet. Original photo kept; review in Adjust before saving.';
   return false;
  }
  if(typeof recordDeviceEvent==='function')recordDeviceEvent('recognized_saved',{durationMs:Date.now()-scanStarted});
  if(recognitionState.phase==='save-failed')recognitionState.phase='ready';
  return true;
 }catch(error){
  if(!sameRecognitionLease()||(!savingIndexed&&reviewInterrupted()))return false;
  item.localAnalyzed=false;item.scanFailed=true;item.saveFailed=savingIndexed;if(!item.visualSignature&&typeof recordDeviceEvent==='function')recordDeviceEvent('photo_check_failed',{stage:'photo_check',durationMs:Date.now()-scanStarted});if(recognitionUnavailable)recognitionState.phase='failed';
  if(savingIndexed){
   recognitionState.phase='save-failed';
   item.localStatus=String(error?.message||error).includes('CLOSET_AUTO_INDEX_STALE_REVIEW')
    ?'Another tab changed this garment while recognition was running. Your original photo and newer edits were kept. Refresh Photo results before reviewing or saving.'
    :String(error?.message||error).includes('CLOSET_IDENTICAL_SAVED_PHOTO_REQUIRES_OWNER_REVIEW')
    ?'This original photo is already linked to a saved closet piece. No duplicate was saved; your original photo remains in Photo results. Open My Closet to review the saved piece, or use Adjust for separate-garment review.'
    :'Could not save this piece. Keep this page open, check device storage, then try again or use Adjust.';
  }
  else if(!item.visualSignature)item.localStatus='Could not read this photo. Retake it or adjust details.';
  else{item.localStatus=error.message||'Automatic indexing stopped. Retry or adjust details.';}
  $('localStatus').textContent=item.localStatus;return false;
 }finally{
  if(epoch===captureOperationEpoch){
   localPending.delete(item.id);
   if(recognitionState.activeId===item.id)recognitionState.activeId=null;
   let persistenceFailed=false;
   // A recognition status is NOT durable just because a queued CAS was
   // started. Await its exact owner-private IndexedDB transaction, so the
   // scanner never finishes with a misleading “ready” label after quota,
   // account revocation or another tab's user-confirmed correction.
   if(!savingIndexed&&!superseded&&batch.includes(item)){
    const outcome=structuredClone(item);
    try{
     const committed=await persistDraft({
      required:true,mode:'update',expected:expectedDraftForRecognition,record:outcome
     });
     if(!committed)throw Error('Recognition review status was not committed');
    }catch(error){
     // A failed per-row CAS NEVER deletes or rewrites the original source.
     // Later same-owner edits win; keep the visible JPEG for deliberate
     // Refresh photo results / Adjust, not an implicit retry or merge.
     if(epoch===captureOperationEpoch&&batch.includes(item)){
      item.localAnalyzed=false;
      item.scanFailed=true;
      persistenceFailed=true;
      item.localStatus='Recognition results were not saved on this device. Your original photo is kept. Check storage or another tab, then refresh Photo results and review the garment.';
      message('Recognition results could not be saved. Original photograph kept; refresh Photo results before continuing.');
     }
    }
   }
   if(superseded&&batch.includes(item)&&['Checking photo quality…','Identifying this garment…'].includes(item.localStatus))
    item.localStatus='Review changed during recognition. Confirm your current details in Adjust.';
   if(epoch===captureOperationEpoch)render();
   // A failed status CAS is not a successful recognition review, even if
   // classification ran. A caller may only ACK the scan after disk commit.
   if(persistenceFailed)return false;
  }
 }
}
async function recognizeBatch(){
 if(localBatch)return;localBatch=true;recognitionUnavailable=false;
 try{for(const item of batch)if(!item.localAnalyzed)queueAutomatic(item);}
 finally{localBatch=false;}
}
$('recognizeBatch').onclick=recognizeBatch;
$('retryRecognition').onclick=recognizeBatch;

async function skipIntakeDraft(item,button){
 let lease;
 try{lease=ownerWardrobeMutationLease();}catch{return;}
 if(!batch.includes(item)||localPending.has(item.id)||failedDraftCaptures.has(item.id)||
    photoImportActive&&galleryIntake?.rows.some(row=>row.itemId===item.id&&row.status==='processing'))return;
 if($('discard').disabled||!confirm('Skip this unfinished photo? Saved closet pieces will be kept.'))return;
 const before=structuredClone(item);
 const assertDraft=()=>{
  lease.assertLease();
  if(!batch.includes(item)||localPending.has(item.id)||
     JSON.stringify(normalizeClothing(item))!==JSON.stringify(normalizeClothing(before)))
   throw Error('Photo changed during skip');
 };
 button.disabled=true;
 try{
  assertDraft();
  await commitReviewedDraftCAS([{before,after:null}],assertDraft);
  assertDraft();
  batch=batch.filter(row=>row!==item);
  sessionCapturedIds.delete(item.id);
  render();
 }catch{
  try{lease.assertLease();message('Could not confirm the skip. Refresh Photo results before trying again.');}catch{}
 }finally{
  try{lease.assertLease();if(button.isConnected)button.disabled=false;}catch{}
 }
}
function renderGalleryIntake(){
 const panel=$('galleryIntake');
 if(!panel)return;
 panel.hidden=!galleryIntake;
 if(!galleryIntake){panel.replaceChildren();return;}
 const active=document.activeElement;
 const action=panel.contains(active)?active.dataset.intakeAction:null;
 const list=node('ol',null,'intake-list');
 for(const [index,row] of galleryIntake.rows.entries()){
  const draft=row.itemId&&batch.find(item=>item.id===row.itemId);
  const saved=row.itemId&&items.some(item=>item.id===row.itemId);
  let status=row.status;
  if(status==='review'||status==='storage'){
   if(saved)status='saved';
   else if(!draft)status='skipped';
   else if(failedDraftCaptures.has(row.itemId))status='storage';
   else if(localPending.has(row.itemId))status='checking';
   else if(draft.scanFailed||draft.saveFailed)status='reviewError';
   else status='review';
  }
  const labels={pending:'Pending',processing:'Opening photo…',checking:'Checking garment…',
   review:'Ready for review',saved:'Saved to closet',skipped:'Skipped',
   duplicate:'Skipped · exact duplicate',error:'Could not open photo',
   interrupted:'Interrupted · check Photo results',
   storage:'Device save failed · retry from the photo card',reviewError:'Check photo card · retry or adjust'};
  const entry=node('li',null,'intake-row');
  entry.dataset.intakeStatus=status;
  const outcome=row.result?.results?.[0];
  const rejected=status==='error'&&outcome?.status==='rejected';
  const label=!rejected?labels[status]:outcome.reason==='larger than 10 MB'?
   'Photo is larger than 10 MB. Choose a smaller photo in Add Clothes.':
   'This file is not an image. Choose a clothing photo in Add Clothes.';
  entry.append(node('span',label));
  if(status==='pending'||status==='error'&&row.file&&!rejected){
   const retry=status==='error',id=(retry?'retry-':'skip-')+index;
   const button=node('button',retry?'Retry':'Skip','secondary');
   button.type='button';button.dataset.intakeAction=id;
   button.setAttribute('aria-label',(retry?'Retry':'Skip')+' photo '+(index+1));
   button.onclick=()=>{
    if(!retry){row.status='skipped';row.file=null;renderGalleryIntake();return;}
    row.status='pending';runGalleryIntake(galleryIntake);
   };
   entry.append(button);
  }
  list.append(entry);
 }
 const clear=node('button',galleryIntake.rows.some(row=>row.status==='pending')?
  'Cancel remaining photos':'Clear queue summary','secondary');
 clear.type='button';clear.dataset.intakeAction='clear';
 clear.disabled=galleryIntake.rows.some(row=>row.status==='processing')&&
  !galleryIntake.rows.some(row=>row.status==='pending');
 clear.onclick=()=>{
  if(galleryIntake.rows.some(row=>row.status==='pending')){
   for(const row of galleryIntake.rows)if(row.status==='pending'){row.status='skipped';row.file=null;}
  }else{galleryIntake=null;delete window.__lastPhotoImportResult;render();return;}
  renderGalleryIntake();
 };
 panel.replaceChildren(node('h3','Photo intake'),list,clear);
 if(action)panel.querySelector('[data-intake-action="'+action+'"]')?.focus({preventScroll:true});
}
function startGalleryIntake(files){
 if(busy||!files.length)return;
 if(files.length>intakePhotoLimit)return message('Choose up to '+intakePhotoLimit+' clothing photos.');
 const auth=window.closetAuth,owner=captureProofOwner(),ownerDB=db,epoch=captureOperationEpoch;
 if(!owner)return message('Please sign in before importing photos.');
 stopCamera();
 delete window.__lastPhotoImportResult;
 session=0;
 galleryIntake={rows:files.map(file=>({file,status:'pending',itemId:null})),current:()=>{
  if(epoch!==captureOperationEpoch||db!==ownerDB||window.closetAuth!==auth||
     captureProofOwner()!==owner)return false;
  try{auth.assertCurrent?.();return true;}catch{return false;}
 }};
 switchView('review');
 return runGalleryIntake(galleryIntake);
}
async function runGalleryIntake(intake){
 if(busy||!intake?.current()||document.hidden)return;
 const lifecycle=mediaLifecycleEpoch,token=++photoImportSerial;
 const current=()=>galleryIntake===intake&&intake.current()&&token===photoImportSerial&&
  lifecycle===mediaLifecycleEpoch&&!document.hidden;
 photoImportActive=true;busy=true;controls(true);
 try{
  while(current()){
   const row=intake.rows.find(row=>row.status==='pending');
   if(!row)break;
   row.status='processing';renderGalleryIntake();
   const result=await readPhotoBatch([row.file],
    file=>captureProofFromFile(file,captureProofOwner(),current),
    (proof,file)=>candidate(proof.image,{sourceProof:proof,requireDraftCommit:true,
     importFilename:file.name,requireOwnerReview:true,onIntakeDraft:item=>{row.itemId=item.id;}}),{shouldContinue:current});
   if(!current())break;
   row.result=result;
   const outcome=result.results[0]?.status;
   row.status=outcome==='added'?'review':outcome==='duplicate'?'duplicate':row.itemId?'storage':'error';
   if(outcome!=='error'||row.itemId)row.file=null;
   if(row.itemId){
    // A storage error can occur before the worker starts. Make its existing
    // private retry card visible without rebuilding the entire wardrobe.
    const photoResults=[...batch,...items.filter(item=>sessionCapturedIds.has(item.id))];
    renderPhotoResults($('reviewGrid'),photoResults);
    renderPhotoResults($('scanResults'),photoResults);
   }
   renderGalleryIntake();
  }
 }finally{
  if(current()){
   const completed=intake.rows.flatMap(row=>row.result?[row.result]:[]);
   window.__lastPhotoImportResult={
    added:completed.reduce((count,result)=>count+result.added,0),
    errors:completed.flatMap(result=>result.errors),
    results:completed.flatMap(result=>result.results)
   };
   photoImportActive=false;busy=false;controls(false);
  }
 }
}

async function importClothingPhotos(files){
 if(busy||!files.length)return;
 if(files.length>20)return message('Choose up to 20 clothing photos per batch.');
 stopCamera();const epoch=captureOperationEpoch,lifecycle=mediaLifecycleEpoch,
  importToken=++photoImportSerial;photoImportActive=true;busy=true;controls(true);session=0;
 try{
  const proofMode=(typeof captureProof01Active!=='undefined'&&captureProof01Active)||
   (typeof mobileCameraToCloset75Active!=='undefined'&&mobileCameraToCloset75Active);
  const owner=proofMode?captureProofOwner():null,ownerDB=db;
  const sameImportLease=()=>epoch===captureOperationEpoch&&
   lifecycle===mediaLifecycleEpoch&&importToken===photoImportSerial&&!document.hidden&&
   (!proofMode||owner&&captureProofOwner()===owner&&db===ownerDB);
  if(proofMode&&!owner)throw Error('Please sign in before importing photos.');
  const decode=proofMode?file=>captureProofFromFile(file,owner,sameImportLease):photoToJPEG;
  const result=await readPhotoBatch(files,decode,async(decoded,file)=>{
   if(!sameImportLease())return false;
   const proof=proofMode?decoded:null;
   const accepted=await candidate(proof?proof.image:decoded,
     proof?{sourceProof:proof,requireDraftCommit:true,importFilename:file.name}:{importFilename:file.name});
    return sameImportLease()&&accepted;
  },{shouldContinue:sameImportLease});
  if(!sameImportLease())return;
  if(typeof window!=='undefined')window.__lastPhotoImportResult=result;
  if(typeof render==='function')render();
  if(result.added){switchView('review');message(result.errors.length?result.errors.join('; '):'');}
  else message(result.errors.length?'No photos could be imported. '+result.errors.join('; '):'Exact duplicate photos were skipped; they are already in your closet or review batch.');
 }finally{if(epoch===captureOperationEpoch&&lifecycle===mediaLifecycleEpoch&&
     importToken===photoImportSerial){photoImportActive=false;busy=false;controls(false);}}
}
$('clothingPhotos').onchange=event=>{const files=Array.from(event.target.files);event.target.value='';startGalleryIntake(files);};
$('singleCameraCapture').onchange=event=>{
 const files=Array.from(event.target.files||[]);event.target.value='';
 if(!files.length)return; // Picker cancellation leaves every existing review untouched.
 if(!(typeof mobileCameraToCloset75Active!=='undefined'&&mobileCameraToCloset75Active))return;
 importClothingPhotos(files);
};
$('singleCameraCapture').addEventListener('cancel',()=>{}); // Native picker cancel is intentionally a no-op.

let memoryReviewTimer=null,memoryReviewRunning=false,memoryReviewTask=null;
// A weekly refresh is an asynchronous owner-private read and write, not an
// account-independent scanner task. Re-login to the same user still revokes
// the preceding session's lease through captureOperationEpoch.
function memoryReviewOwnerLease(){
 const epoch=captureOperationEpoch,ownerDB=db,owner=window.closetAuth?.user?.id;
 const current=()=>epoch===captureOperationEpoch&&!!owner&&db===ownerDB&&
  ownerDB?.name==='closet-current-user-'+owner&&window.closetAuth?.user?.id===owner;
 return {epoch,ownerDB,owner,current};
}
function startMemoryReview(){
 const task=reviewRecognitionMemory().catch(()=>{});
 memoryReviewTask=task;
 task.then(()=>{if(memoryReviewTask===task)memoryReviewTask=null;});
}
function scheduleMemoryReview(){
 if(typeof ClothingMemory==='undefined'||document.hidden||memoryReviewTimer||memoryReviewRunning)return;
 const lease=memoryReviewOwnerLease();
 if(!lease.current())return;
 const timer=setTimeout(()=>{
  if(memoryReviewTimer!==timer||!lease.current())return;
  memoryReviewTimer=null;startMemoryReview();
 },1500);
 memoryReviewTimer=timer;
}
async function reviewRecognitionMemory(){
 if(typeof ClothingMemory==='undefined'||!db||$('import')?.disabled||memoryReviewRunning||busy||automaticRunning||localPending.size||document.hidden||document.querySelector('dialog[open]'))return;
 const lease=memoryReviewOwnerLease();
 if(!lease.current())return;
 const week=ClothingMemory.week(),targets=items.filter(x=>(x.confirmedDetails||ClothingMemory.valid(x.recognitionMemory))&&(x.learningReviewedWeek!==week||!ClothingMemory.valid(x.recognitionMemory))).slice(0,8);
 if(!targets.length)return;
 memoryReviewRunning=true;let completed=0;
 try{
  if(!localReady)await enableLocal({backgroundMemory:true});
  if(!lease.current())return;
  for(const target of targets){
   if(!lease.current()||$('import')?.disabled||busy||automaticRunning||localPending.size||document.hidden||document.querySelector('dialog[open]'))break;
   const before=JSON.stringify(target),image=target.recognitionPhoto?.image||target.image;let result;
   try{result=await localRequest(target.itemType==='Unknown'||!target.color?'classify':'features',image,null,target.segmentHint);}catch{break;}
   // A different owner can import a backup with exactly the same row id and
   // source JPEG. Row comparison is not an account/session attestation.
   if(!lease.current())break;
   const current=items.find(x=>x.id===target.id);if(!current||JSON.stringify(current)!==before)continue;
   if(!ClothingMemory.valid(result.recognitionMemory))continue;
   const value={...current,recognitionMemory:result.recognitionMemory,learningReviewedWeek:week};delete value.weeklySuggestion;const choice=result.choices?.[0];if(result.strong&&choice&&segmentationAllows(current,choice)&&current.category===choice.category){const fields={itemType:choice.itemType,...ClothingDetails.recognizedFields(choice,result.details)};delete fields.color;value.weeklySuggestion={fields,requiresConfirmation:true,week};}
   const saved=await saveMemoryReview(value);
   if(!lease.current())break;
   if(saved&&(current.recognitionPhoto?.image||current.image)===image){completed++;current.recognitionMemory=saved.recognitionMemory;current.learningReviewedWeek=saved.learningReviewedWeek;if(saved.weeklySuggestion)current.weeklySuggestion=saved.weeklySuggestion;else delete current.weeklySuggestion;}
  }
 }finally{
  if(lease.current()){
   memoryReviewRunning=false;refreshRecognitionMemorySurfaces();
   if(completed===8&&!memoryReviewTimer&&!document.hidden){
    const timer=setTimeout(()=>{
     if(memoryReviewTimer!==timer||!lease.current())return;
     memoryReviewTimer=null;startMemoryReview();
    },20000);
    memoryReviewTimer=timer;
   }
  }
 }
}
closetReady.then(scheduleMemoryReview);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
  if(memoryReviewTimer!==null){clearTimeout(memoryReviewTimer);memoryReviewTimer=null;}
 }else scheduleMemoryReview();
});
function pauseCameraOnInterruption(){
 // Invalidate even a brief hidden->visible or BFCache transition.
 ++mediaLifecycleEpoch;
 const cameraWasActive=!!(cameraOpening||stream),videoWasActive=videoImportActive,
  photosWereActive=photoImportActive;
 if(cameraWasActive)stopCamera();
 if(videoWasActive){
  ++videoImportSerial;videoImportActive=false;
  const source=video.getAttribute('src');
  if(source?.startsWith('blob:')){
   try{video.pause();}catch{}
   video.removeAttribute('src');video.load();
   URL.revokeObjectURL(source);
  }
  busy=false;controls(false);
 }
 if(photosWereActive){
  if(typeof galleryIntake!=='undefined'&&galleryIntake){
   for(const row of galleryIntake.rows){
    row.file=null;
    if(row.status==='pending'||row.status==='processing')row.status=row.itemId?'interrupted':'skipped';
   }
   renderGalleryIntake();
  }
  ++photoImportSerial;photoImportActive=false;
  busy=false;controls(false);
 }
 if(!cameraWasActive&&!videoWasActive&&!photosWereActive)return false;
 $('captureState').textContent=videoWasActive?
  'Video import interrupted · committed photos remain in Photo results':
  photosWereActive?'Photo import paused · confirmed photos remain in Photo results':
  'Camera paused · captured photos remain available to review';
 message(videoWasActive?
  'Video import stopped while the app was in the background. Only photos confirmed saved on this device are recoverable. Select the video again to continue.':
  photosWereActive?'Photo import paused while the app was in the background. Confirmed photos remain saved for review. Select the remaining photos again to continue.':
  'Camera paused while the app was in the background. Your committed photos remain available. Tap Start camera to continue.');
 if(batch.length)render();
 return true;
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseCameraOnInterruption();});
window.addEventListener('pagehide',pauseCameraOnInterruption);


function saveMemoryReview(value){
 const lease=memoryReviewOwnerLease();
 if(!lease.current())return Promise.resolve(null);
 return queued(()=>new Promise((resolve,reject)=>{
  if(!lease.current())return resolve(null);
  let saved=null;
  const tx=lease.ownerDB.transaction('items','readwrite'),store=tx.objectStore('items'),read=store.get(value.id);
  read.onsuccess=()=>{
   if(!lease.current()){tx.abort();return;}
   const current=read.result;
   if(!current||(current.recognitionPhoto?.image||current.image)!==(value.recognitionPhoto?.image||value.image))return;
   saved={...current,recognitionMemory:value.recognitionMemory,learningReviewedWeek:value.learningReviewedWeek};delete saved.weeklySuggestion;
   if(current.category===value.category&&value.weeklySuggestion)saved.weeklySuggestion=value.weeklySuggestion;
   store.put(saved);
  };
  tx.oncomplete=()=>resolve(lease.current()?saved:null);
  tx.onerror=tx.onabort=()=>lease.current()?reject(tx.error||Error('Weekly memory write aborted')):resolve(null);
 })).then(saved=>lease.current()?saved:null);
}

setInterval(scheduleMemoryReview,60*60*1000);

