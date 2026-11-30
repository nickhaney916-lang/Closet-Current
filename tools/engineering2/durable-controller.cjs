'use strict';
const {decide}=require('./controller-prototype.cjs');
function buildController(decide) {
  const fail=reason=>({ok:false,reason});
  const sha=x=>typeof x==="string"&&/^[0-9a-f]{40}$/.test(x);
  const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
  const fingerprint=x=>JSON.stringify(canonical(x));
  async function execute(store,command,principal,clock) {
    // Principal and clock MUST be provided by trusted dispatcher, never by a worker.
    if(!store||!principal||!["A","B","C","D"].includes(principal.role)||!principal.id||typeof clock!=="function")return fail("untrusted-context");
    if(!command||typeof command.deliveryId!=="string"||!command.deliveryId||!Number.isSafeInteger(command.expectedVersion))return fail("invalid-delivery");
    let snapshot;
    try {snapshot=await store.read()}catch{return fail("read-failed")}
    const l=snapshot?.ledger;
    if(l?.mode!=="PILOT_ONLY"||l.release!=="HOLD"||l.schema!==1||!Number.isSafeInteger(l.version)||!Array.isArray(l.receipts)||!Array.isArray(l.tasks)||l.tasks.some(t=>t.id!=="1810-pilot"))return fail("invalid-pilot-ledger");
    const {deliveryId,...request}=command;
    const identity=fingerprint({request,principal});
    const prior=l.receipts.find(x=>x.id===deliveryId);
    if(prior)return prior.identity===identity?{ok:true,replay:true,version:prior.version}:fail("delivery-id-conflict");
    if(l.version!==command.expectedVersion)return fail("stale-ledger");
    const t=l.tasks.find(x=>x.id===command.id);
    const now=clock();
    if(!t||!Number.isSafeInteger(now)||now<0)return fail("invalid-task-or-clock");
    const cmd={...request,owner:principal.id,role:principal.role,now};
    let result;
    if(cmd.type==="recover") {
      // An expired lease is NOT proof the old worker stopped writing. Keep quarantined.
      if(principal.role!=="A"||t.state!=="CLAIMED"||now<t.until||typeof cmd.evidence!=="string"||!cmd.evidence.trim())return fail("invalid-recovery");
      result={ok:true,ledger:{...l,version:l.version+1,tasks:l.tasks.map(x=>x.id===t.id?{...x,state:"BLOCKED",blocker:"expired-lease-reconciliation",recovery:{formerOwner:t.owner,formerToken:t.token,formerUntil:t.until,evidence:cmd.evidence,at:now},owner:null,token:null,until:null,generation:(t.generation||0)+1}:x)}};
    } else if(cmd.type==="reconcile") {
      // Only synthetic pilot may be requeued. Real branch write fencing not yet available.
      if(principal.role!=="A"||t.state!=="BLOCKED"||t.blocker!=="expired-lease-reconciliation"||cmd.fenced!==true||!sha(cmd.base)||cmd.base!==t.base||typeof cmd.evidence!=="string"||!cmd.evidence.trim())return fail("unproven-reconciliation");
      result={ok:true,ledger:{...l,version:l.version+1,tasks:l.tasks.map(x=>x.id===t.id?{...x,state:"READY",blocker:null,reconciliation:{evidence:cmd.evidence,at:now}}:x)}};
    } else {
      if(cmd.type==="claim"&&(!Number.isSafeInteger(cmd.until)||cmd.until-now>900000||l.receipts.some(x=>x.claimToken===cmd.token)))return fail("invalid-or-reused-lease");
      if(cmd.type==="accept"||cmd.type==="verify")return fail("independent-ci-verifier-not-installed");
      result=decide(l,cmd);
    }
    if(!result.ok)return result;
    const next={...result.ledger,receipts:[...l.receipts,{id:deliveryId,identity,version:result.ledger.version,type:cmd.type,claimToken:cmd.type==="claim"?cmd.token:null}]};
    try {return await store.compareAndSet(snapshot,next)?{ok:true,version:next.version}:fail("lost-race")}catch{return fail("write-uncertain-retry-same-delivery")}
  }
  function githubStore(api) {
    // API adapter must implement readFile and replaceFile with GitHub blob-SHA precondition.
    return {read:async()=>{const f=await api.readFile();if(!sha(f.sha))throw Error("missing blob SHA");return {sha:f.sha,ledger:JSON.parse(f.content)}},compareAndSet:async(s,n)=>{if(!sha(s.sha)||n.version!==s.ledger.version+1)throw Error("invalid CAS");return (await api.replaceFile(s.sha,JSON.stringify(n,null,2)+"\n"))===true}};
  }
  return {execute,githubStore};
}
module.exports=buildController(decide);
