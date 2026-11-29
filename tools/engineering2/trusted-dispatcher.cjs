'use strict';
const {createPublicKey,verify,createHash}=require('node:crypto');
const {execute}=require('./durable-controller.cjs');
const BRANCH='research/engineering2-controller-HOLD';
const LEDGER='tools/engineering2/ledger.json';
const OUTPUT='tools/engineering2/pilot-output.txt';
const REPO='nickhaney916-lang/Closet-Current';
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x);
const positive=x=>Number.isSafeInteger(x)&&x>0;
const deny=reason=>({ok:false,reason});
function canonical(x){
  if(x===null||typeof x==='string'||typeof x==='boolean')return JSON.stringify(x);
  if(typeof x==='number'&&Number.isSafeInteger(x))return JSON.stringify(x);
  if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';
  if(x&&Object.getPrototypeOf(x)===Object.prototype)return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
  throw Error('noncanonical value');
}
function message(envelope){
  return Buffer.from(canonical({domain:'closet-current/engineering2/v1',repository:REPO,branch:BRANCH,keyId:envelope.keyId,issuedAt:envelope.issuedAt,expiresAt:envelope.expiresAt,command:envelope.command}));
}
// Registry is configured by the trusted dispatcher, never supplied by the worker.
// No private keys or live enrollment are stored in this repository.
function authenticate(envelope,registry,now){
  try{
    if(!envelope||Object.keys(envelope).sort().join(',')!=='command,expiresAt,issuedAt,keyId,signature'||!(registry instanceof Map)||!positive(now)||!positive(envelope.issuedAt)||!positive(envelope.expiresAt)||envelope.issuedAt>now||now>=envelope.expiresAt||envelope.expiresAt-envelope.issuedAt>300000||typeof envelope.signature!=='string'||!/^[0-9a-f]{128}$/.test(envelope.signature))return null;
    const entry=registry.get(envelope.keyId);
    if(!entry||entry.enabled!==true||!['A','B','C','D'].includes(entry.role)||typeof entry.id!=='string'||!entry.id)return null;
    const key=createPublicKey(entry.publicKey);
    if(key.asymmetricKeyType!=='ed25519'||!verify(null,message(envelope),key,Buffer.from(envelope.signature,'hex')))return null;
    return Object.freeze({id:entry.id,role:entry.role,keyId:envelope.keyId});
  }catch{return null}
}
function validSnapshot(s){
  return s&&sha(s.head)&&s.branch===BRANCH&&s.ledger?.schema===1&&s.ledger.release==='HOLD'&&s.ledger.mode==='PILOT_ONLY'&&Number.isSafeInteger(s.ledger.version)&&Array.isArray(s.ledger.tasks)&&s.ledger.tasks.length===1&&s.ledger.tasks[0].id==='1810-pilot'&&Array.isArray(s.ledger.receipts);
}
// Backend contract: read immutable ledger at returned exact ref head; publish one
// child commit containing ALL supplied paths, using non-forced expected-head CAS.
// Worker identities must not have direct GitHub write permission. Until that is
// configured externally, this is a pilot guard, not repository-wide enforcement.
function createDispatcher({registry,backend,clock}){
  if(!(registry instanceof Map)||typeof clock!=='function'||typeof backend?.snapshot!=='function'||typeof backend?.publishChild!=='function')throw Error('missing trusted configuration');
  // Snapshot registry to prevent later accidental mutation of enrollment metadata.
  const enrolled=new Map([...registry].map(([id,e])=>[id,Object.freeze({...e})]));
  return async function dispatch(envelope){
    const now=clock(),principal=authenticate(envelope,enrolled,now);
    if(!principal)return deny('unauthenticated');
    const cmd=envelope.command;
    if(!cmd||cmd.id!=='1810-pilot'||typeof cmd.deliveryId!=='string'||!cmd.deliveryId||cmd.deliveryId.length>128||!sha(cmd.expectedHead)||!Number.isSafeInteger(cmd.expectedVersion)||!['claim','checkpoint','block','recover','publish','receipt-status'].includes(cmd.type))return deny('unsupported-pilot-command');
    // No reconcile, acceptance, deployment, merge, or external branch operations.
    let s;
    try{s=await backend.snapshot(BRANCH)}catch{return deny('read-failed')}
    if(!validSnapshot(s))return deny('invalid-snapshot');
    const digest=createHash('sha256').update(message(envelope)).digest('hex');
    // An interrupted delivery may outlive its envelope. A fresh authenticated
    // read-only lookup never authorizes a replay or resurrects an expired lease.
    if(cmd.type==='receipt-status'){
      if(typeof cmd.targetDeliveryId!=='string'||!cmd.targetDeliveryId||!/^[0-9a-f]{64}$/.test(cmd.targetDigest||''))return deny('invalid-receipt-query');
      const receipt=s.ledger.receipts.find(x=>x.id===cmd.targetDeliveryId&&x.signedDigest===cmd.targetDigest&&x.signedKeyId===principal.keyId&&x.signedOwner===principal.id);
      return receipt?{ok:true,version:receipt.version,type:receipt.type,head:s.head}:deny('receipt-not-found');
    }
    const previous=s.ledger.receipts.find(x=>x.id===cmd.deliveryId);
    if(previous)return previous.signedDigest===digest?{ok:true,replay:true,version:previous.version}:deny('delivery-conflict');
    if(s.head!==cmd.expectedHead||s.ledger.version!==cmd.expectedVersion)return deny('stale-head-or-version');
    const task=s.ledger.tasks[0];
    if(cmd.type==='checkpoint'&&(cmd.head!==s.head||!s.ledger.receipts.some(x=>x.type==='publish'&&x.owner===principal.id&&x.generation===task.generation)))return deny('checkpoint-not-bound-to-publication');
    if(cmd.type==='publish'){
      if(principal.role!=='B'||task.state!=='CLAIMED'||task.owner!==principal.id||task.token!==cmd.token||task.generation!==cmd.generation||!positive(task.until)||clock()>=task.until||clock()>=envelope.expiresAt||cmd.base!==task.base||cmd.path!==OUTPUT||typeof cmd.content!=='string'||Buffer.byteLength(cmd.content)>4096)return deny('fenced-write-denied');
      const next={...s.ledger,version:s.ledger.version+1,receipts:[...s.ledger.receipts,{id:cmd.deliveryId,signedDigest:digest,signedKeyId:principal.keyId,signedOwner:principal.id,version:s.ledger.version+1,type:'publish',owner:principal.id,generation:task.generation,parent:s.head,outputSha256:createHash('sha256').update(cmd.content).digest('hex')}]};
      try{return await backend.publishChild({branch:BRANCH,expectedHead:s.head,files:{[LEDGER]:JSON.stringify(next,null,2)+'\n',[OUTPUT]:cmd.content},force:false})===true?{ok:true,version:next.version}:deny('lost-ref-race')}catch{return deny('uncertain-write-retry-same-envelope')}
    }
    // Legacy decision logic runs against a private snapshot; only this wrapper
    // may publish, adding signed provenance to the very same atomic commit.
    let staged;
    const result=await execute({read:async()=>({ledger:s.ledger}),compareAndSet:async(_,next)=>{staged=next;return true}},cmd,principal,()=>now);
    if(!result.ok||!staged)return result.ok?deny('unsigned-legacy-receipt'):result;
    staged.receipts=staged.receipts.map(x=>x.id===cmd.deliveryId?{...x,signedDigest:digest,signedKeyId:principal.keyId,signedOwner:principal.id}:x);
    if(clock()>=envelope.expiresAt)return deny('envelope-expired-before-write');
    if(['checkpoint','block'].includes(cmd.type)&&clock()>=task.until)return deny('lease-expired-before-write');
    try{return await backend.publishChild({branch:BRANCH,expectedHead:s.head,files:{[LEDGER]:JSON.stringify(staged,null,2)+'\n'},force:false})===true?{ok:true,version:staged.version}:deny('lost-ref-race')}catch{return deny('uncertain-write-retry-same-envelope')}
  };
}
// Read-only evidence verifier. Transport must be independent of worker input and
// return raw GitHub REST metadata, including head SHA, repository and PR identity.
// Reduced connector summaries lacking these fields intentionally fail closed.
async function verifyCI({github,policy,head,runId}){
  try{
    if(!sha(head)||!positive(runId)||!positive(policy?.repositoryId)||!positive(policy?.pr)||!positive(policy?.workflowId)||!sha(policy?.workflowBlob)||!Array.isArray(policy?.jobs)||!policy.jobs.length||new Set(policy.jobs.map(x=>x.name)).size!==policy.jobs.length)return deny('invalid-ci-policy');
    const pr=await github.getPR(REPO,policy.pr);
    if(pr.number!==policy.pr||pr.head?.sha!==head||pr.head?.repo?.id!==policy.repositoryId||pr.base?.repo?.id!==policy.repositoryId||pr.state!=='open')return deny('current-pr-not-bound');
    const wf=await github.getFile(REPO,'.github/workflows/engineering2-controller.yml',head);
    if(wf.sha!==policy.workflowBlob)return deny('workflow-source-not-pinned');
    const run=await github.getRun(REPO,runId);
    if(run.id!==runId||run.repository?.id!==policy.repositoryId||run.head_repository?.id!==policy.repositoryId||run.head_sha!==head||run.workflow_id!==policy.workflowId||run.event!=='pull_request'||run.status!=='completed'||run.conclusion!=='success'||!positive(run.run_attempt)||!run.pull_requests?.some(p=>p.number===policy.pr&&p.head?.sha===head&&p.head?.repo?.id===policy.repositoryId))return deny('run-not-bound');
    const jobs=await github.getJobs(REPO,runId,run.run_attempt);
    if(!Array.isArray(jobs)||jobs.some(j=>j.run_id!==runId||j.run_attempt!==run.run_attempt||j.head_sha!==head||j.status!=='completed'||j.conclusion!=='success'))return deny('job-not-bound');
    for(const required of policy.jobs){
      const matches=jobs.filter(j=>j.name===required.name);
      if(matches.length!==1||!Array.isArray(required.steps)||!required.steps.length||!required.steps.every(name=>matches[0].steps?.filter(s=>s.name===name&&s.status==='completed'&&s.conclusion==='success').length===1))return deny('required-check-missing');
    }
    return {ok:true,receipt:{repositoryId:policy.repositoryId,pr:policy.pr,head,runId,attempt:run.run_attempt,workflowId:policy.workflowId,jobIds:jobs.map(j=>j.id)}};
  }catch{return deny('ci-evidence-unavailable')}
}
module.exports={authenticate,message,createDispatcher,verifyCI,BRANCH,LEDGER,OUTPUT,REPO};
