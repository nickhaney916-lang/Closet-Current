'use strict';
// #1810 protocol prototype. Not a live dispatcher. Requires a durable atomic store;
// expiry does NOT authorize reassignment: explicit fenced recovery is not implemented.
// Acceptance evidence is a reference only, not a verified CI receipt.
function decide(ledger, cmd) {
  const fail = reason => ({ok:false,reason});
  if(ledger?.schema!==1 || !Number.isSafeInteger(ledger.version) || !Array.isArray(ledger.tasks) || ledger.release!=="HOLD") return fail("invalid-ledger");
  if(cmd.expectedVersion!==ledger.version) return fail("stale-ledger");
  if(!Number.isSafeInteger(cmd.now)||cmd.now<0) return fail("invalid-clock");
  const tasks=ledger.tasks;
  const ids=new Set(tasks.map(t=>t.id));
  if(ids.size!==tasks.length || tasks.some(t=>!t.id||!Array.isArray(t.dependencies)||!Array.isArray(t.scope)||!t.scope.length||!t.dependencies.every(d=>ids.has(d)&&d!==t.id)||!Number.isInteger(t.priority)||!["READY","CLAIMED","IMPLEMENTED","VERIFYING","ACCEPTED","BLOCKED"].includes(t.state))) return fail("invalid-task");
  const task=tasks.find(t=>t.id===cmd.id);
  if(!task) return fail("unknown-task");
  const sha=x=>typeof x==="string"&&/^[0-9a-f]{40}$/.test(x);
  const overlaps=(a,b)=>a==="*"||b==="*"||a===b||a.startsWith(b+"/")||b.startsWith(a+"/");
  const next=patch=>({ok:true,ledger:{...ledger,version:ledger.version+1,tasks:tasks.map(t=>t.id===task.id?{...t,...patch}:t)}});
  const authorized=task.owner===cmd.owner&&task.token===cmd.token&&typeof cmd.token==="string"&&cmd.token.length>0;
  if(cmd.type==="claim"){
    if(task.state!=="READY"||task.role!==cmd.role||!cmd.owner||typeof cmd.token!=="string"||!cmd.token||!sha(task.base)||cmd.base!==task.base) return fail("ineligible");
    if(!Number.isSafeInteger(cmd.until)||cmd.until<=cmd.now) return fail("invalid-lease");
    const ready=tasks.filter(t=>t.role===cmd.role&&t.state==="READY"&&t.dependencies.every(d=>tasks.find(x=>x.id===d).state==="ACCEPTED")&&!tasks.some(x=>x.id!==t.id&&["CLAIMED","IMPLEMENTED","VERIFYING"].includes(x.state)&&x.scope.some(a=>t.scope.some(b=>overlaps(a,b))))).sort((a,b)=>a.priority-b.priority||(a.id<b.id?-1:a.id>b.id?1:0));
    if(ready[0]?.id!==task.id) return fail("not-next-ready");
    return next({state:"CLAIMED",owner:cmd.owner,token:cmd.token,until:cmd.until});
  }
  if(cmd.type==="checkpoint"){
    if(task.state!=="CLAIMED"||!authorized||cmd.now>=task.until||!sha(cmd.head)||cmd.base!==task.base||!cmd.evidence) return fail("invalid-checkpoint");
    return next({state:"IMPLEMENTED",head:cmd.head,evidence:cmd.evidence});
  }
  if(cmd.type==="verify"){
    if(task.state!=="IMPLEMENTED"||cmd.role!=="D"||!cmd.owner||cmd.owner===task.owner||cmd.head!==task.head) return fail("invalid-verifier");
    return next({state:"VERIFYING",verifier:cmd.owner});
  }
  if(cmd.type==="accept"){
    if(task.state!=="VERIFYING"||cmd.role!=="D"||cmd.owner!==task.verifier||cmd.head!==task.head||cmd.result!=="PASS"||!cmd.evidence) return fail("invalid-acceptance");
    return next({state:"ACCEPTED",acceptance:cmd.evidence});
  }
  if(cmd.type==="block"){
    if(task.state!=="CLAIMED"||!authorized||cmd.now>=task.until||!cmd.evidence||!cmd.blocker) return fail("invalid-block");
    return next({state:"BLOCKED",blocker:cmd.blocker,evidence:cmd.evidence});
  }
  return fail("unsupported-operation");
}

async function transact(store,cmd){
  if(!store||typeof store.read!=="function"||typeof store.compareAndSet!=="function") return {ok:false,reason:"no-atomic-store"};
  const ledger=await store.read();
  const result=decide(ledger,cmd);
  if(!result.ok)return result;
  return await store.compareAndSet(ledger.version,result.ledger)?result:{ok:false,reason:"lost-race"};
}

async function selfTest(){
  const base="a".repeat(40),head="b".repeat(40);
  const t=(id,priority,scope,dependencies=[])=>({id,priority,scope,dependencies,role:"B",state:"READY",base});
  const initial={schema:1,version:0,release:"HOLD",tasks:[t("one",1,["app"]),t("two",2,["app/wardrobe"]),t("three",3,["3d"],["one"])]};
  const claim={type:"claim",id:"one",owner:"worker",role:"B",token:"unique-1",base,now:10,until:20,expectedVersion:0};
  const checks=[];
  const check=(name,value)=>{if(!value)throw Error(name);checks.push(name)};
  const got=decide(initial,claim);check("claim",got.ok&&got.ledger.tasks[0].state==="CLAIMED");
  check("no mutation",initial.tasks[0].state==="READY");
  check("priority",!decide(initial,{...claim,id:"two"}).ok);
  check("dependency",!decide(initial,{...claim,id:"three"}).ok);
  check("stale version",!decide(got.ledger,claim).ok);
  check("wrong base",!decide(initial,{...claim,base:head}).ok);
  check("overlap",!decide(got.ledger,{...claim,id:"two",expectedVersion:1,now:25,until:30}).ok);
  const cp={type:"checkpoint",id:"one",expectedVersion:1,owner:"worker",token:"unique-1",base,head,now:15,evidence:"fixture"};
  check("expired",!decide(got.ledger,{...cp,now:20}).ok);
  check("stale owner",!decide(got.ledger,{...cp,token:"wrong"}).ok);
  const done=decide(got.ledger,cp);check("checkpoint",done.ok);
  const verify={type:"verify",id:"one",role:"D",owner:"qa",head,now:16,expectedVersion:2};
  check("self verification denied",!decide(done.ledger,{...verify,owner:"worker"}).ok);
  const verified=decide(done.ledger,verify);check("verification",verified.ok);
  const accept={...verify,type:"accept",expectedVersion:3,result:"PASS",evidence:"fixture-check"};
  check("wrong head denied",!decide(verified.ledger,{...accept,head:base}).ok);
  const accepted=decide(verified.ledger,accept);check("acceptance",accepted.ok&&accepted.ledger.release==="HOLD");
  check("duplicate replay",!decide(accepted.ledger,accept).ok);
  check("merge denied",!decide(accepted.ledger,{...accept,type:"merge",expectedVersion:4}).ok);
  check("no store",!(await transact(null,claim)).ok);
  let state=initial;
  const store={read:async()=>state,compareAndSet:async(v,n)=>{if(state.version!==v)return false;state=n;return true}};
  const outcomes=await Promise.all([transact(store,claim),transact(store,{...claim,owner:"second",token:"unique-2"})]);
  check("concurrent claim single winner",outcomes.filter(x=>x.ok).length===1);
  check("race durable winner",state.version===1&&state.tasks[0].state==="CLAIMED");
  return checks;
}

module.exports={decide,transact,selfTest};
if(require.main===module)selfTest().then(x=>console.log(x.length+' checks passed')).catch(e=>{console.error(e);process.exitCode=1;});
