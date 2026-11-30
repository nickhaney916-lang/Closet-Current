'use strict';
// Disposable local Git integration; never invokes a remote or real workstream.
const assert=require('node:assert/strict');
const {generateKeyPairSync,sign,createHash}=require('node:crypto');
const {execFileSync,fork}=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createDispatcher,message,BRANCH,LEDGER,OUTPUT}=require('./trusted-dispatcher.cjs');
if(process.argv[2]==='--worker'){
 const key=generateKeyPairSync('ed25519');
 const credentialNames=Object.keys(process.env).filter(x=>/token|secret|credential|password|auth|github/i.test(x));
 process.send({publicKey:key.publicKey.export({type:'spki',format:'pem'}),credentialNames});
 process.on('message',e=>process.send({...e,signature:sign(null,message(e),key.privateKey).toString('hex')}));
}else main().catch(e=>{console.error(e);process.exitCode=1});
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'engineering2-'));
 const home=path.join(root,'home');fs.mkdirSync(home);
 const repo=path.join(root,'pilot');fs.mkdirSync(repo);
 const env={PATH:process.env.PATH,HOME:home,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',GIT_TERMINAL_PROMPT:'0'};
 const git=(args,input)=>execFileSync('git',args,{cwd:repo,env,input,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
 let worker;
 try{
  git(['init','-q']);git(['config','user.name','Local protocol pilot']);git(['config','user.email','pilot@example.invalid']);
  git(['checkout','-q','-b',BRANCH]);
  const base='a'.repeat(40),ref='refs/heads/'+BRANCH;
  const initial={schema:1,version:0,release:'HOLD',mode:'PILOT_ONLY',receipts:[],tasks:[{id:'1810-pilot',role:'B',priority:0,scope:['tools/engineering2'],dependencies:[],state:'READY',base,generation:0}]};
  fs.mkdirSync(path.join(repo,'tools/engineering2'),{recursive:true});fs.writeFileSync(path.join(repo,LEDGER),JSON.stringify(initial));
  git(['add',LEDGER]);git(['commit','-qm','fixture']);
  assert.equal(git(['remote']),'');
  const backend={
   snapshot:async branch=>{assert.equal(branch,BRANCH);const head=git(['rev-parse',ref]);return {branch,head,ledger:JSON.parse(git(['show',head+':'+LEDGER]))}},
   publishChild:async ({branch,expectedHead,files,force})=>{
    assert.equal(branch,BRANCH);assert.equal(force,false);
    // An isolated index avoids touching the working tree and makes all changed
    // blobs visible only through one ref CAS. No credentials or remote exist.
    const index=path.join(root,'index-'+Math.random().toString(36).slice(2));
    const run=(args,input)=>execFileSync('git',args,{cwd:repo,env:{...env,GIT_INDEX_FILE:index},input,encoding:'utf8',stdio:['pipe','pipe','pipe']}).trim();
    try{
     run(['read-tree',expectedHead]);
     for(const [p,c] of Object.entries(files)){assert.ok([LEDGER,OUTPUT].includes(p));const blob=run(['hash-object','-w','--stdin'],c);run(['update-index','--add','--cacheinfo','100644',blob,p])}
     const tree=run(['write-tree']),commit=run(['commit-tree',tree,'-p',expectedHead,'-m','signed local pilot']);
     try{run(['update-ref',ref,commit,expectedHead]);return true}catch{return false}
    }finally{fs.rmSync(index,{force:true})}
   }
  };
  const waitMessage=()=>new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('worker timeout')),5000);worker.once('message',v=>{clearTimeout(timeout);resolve(v)})});
  // Only a fixed, trusted test program is launched. Env stripping is not an
  // OS sandbox, and this does not certify isolation of real remote workers.
  worker=fork(__filename,['--worker'],{cwd:home,env:{PATH:process.env.PATH,HOME:home},stdio:['ignore','ignore','inherit','ipc']});
  const hello=await waitMessage();assert.deepEqual(hello.credentialNames,[]);
  const ctrl=generateKeyPairSync('ed25519');
  const registry=new Map([['w',{id:'worker-process',role:'B',enabled:true,publicKey:hello.publicKey}],['a',{id:'controller',role:'A',enabled:true,publicKey:ctrl.publicKey.export({type:'spki',format:'pem'})}]]);
  let now=1000;
  const make=()=>createDispatcher({registry,backend,clock:()=>now});
  let dispatch=make();
  const envelope=async(keyId,cmd)=>{const s=await backend.snapshot(BRANCH);const e={keyId,issuedAt:now,expiresAt:now+100,command:{id:'1810-pilot',expectedHead:s.head,expectedVersion:s.ledger.version,...cmd}};if(keyId==='a')return {...e,signature:sign(null,message(e),ctrl.privateKey).toString('hex')};const reply=waitMessage();worker.send(e);return reply};
  const claim=await envelope('w',{type:'claim',deliveryId:'process-claim',base,token:'local-lease',until:1200});assert.equal((await dispatch(claim)).ok,true);
  const pub=await envelope('w',{type:'publish',deliveryId:'process-publish',base,token:'local-lease',generation:0,path:OUTPUT,content:'signed process output'});
  // Lose the response AFTER actual local Git commit. Restart dispatcher.
  const lostAckBackend={...backend,publishChild:async x=>{assert.equal(await backend.publishChild(x),true);throw Error('simulated response loss')}};
  const lost=await createDispatcher({registry,backend:lostAckBackend,clock:()=>now})(pub);assert.equal(lost.reason,'uncertain-write-retry-same-envelope');
  const committed=await backend.snapshot(BRANCH);assert.equal(committed.ledger.version,2);assert.equal(git(['show',committed.head+':'+OUTPUT]),'signed process output');
  dispatch=make();assert.equal((await dispatch(pub)).replay,true);assert.equal((await backend.snapshot(BRANCH)).head,committed.head);
  now=1200;
  assert.equal((await dispatch(pub)).reason,'unauthenticated');
  const query={type:'receipt-status',deliveryId:'lookup',targetDeliveryId:'process-publish',targetDigest:createHash('sha256').update(message(pub)).digest('hex')};
  assert.equal((await dispatch(await envelope('w',query))).ok,true);
  assert.equal((await dispatch(await envelope('a',query))).reason,'receipt-not-found');
  assert.equal((await backend.snapshot(BRANCH)).head,committed.head);
  const exited=new Promise(resolve=>worker.once('exit',resolve));worker.kill();await exited;worker=null;
  const recover=await envelope('a',{type:'recover',deliveryId:'process-recover',evidence:'Worker process exited; expired lease quarantined'});
  assert.equal((await dispatch(recover)).ok,true);
  const final=await backend.snapshot(BRANCH);assert.equal(final.ledger.tasks[0].state,'BLOCKED');assert.equal(final.ledger.tasks[0].generation,1);assert.equal(final.ledger.release,'HOLD');assert.equal(final.ledger.version,3);assert.equal(git(['show',final.head+':'+OUTPUT]),'signed process output');
  assert.equal(git(['rev-list','--count',ref]),'4');
  console.log('Local signed worker process, credential-free environment, real Git CAS, lost acknowledgement, restart, expired receipt lookup and quarantine PASS');
 }finally{if(worker){worker.kill()}fs.rmSync(root,{recursive:true,force:true})}
}
