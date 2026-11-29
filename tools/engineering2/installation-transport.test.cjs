'use strict';
const assert=require('node:assert/strict');
const {createInstallationTransport}=require('./installation-transport.cjs');
const {BRANCH,LEDGER,OUTPUT,REPO}=require('./trusted-dispatcher.cjs');
async function main(){
 const fake='ghs_'+ 'x'.repeat(40),head='a'.repeat(40),blob='b'.repeat(40),requests=[];
 const selection={total_count:1,repositories:[{id:1416163088,full_name:REPO}]};
 const respond=(value,status=200)=>({ok:status===200,status,json:async()=>value});
 const api=async(url,opts)=>{
  requests.push({url,method:opts.method,body:opts.body});
  assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,'Bearer '+fake);
  if(url.endsWith('/installation/repositories?per_page=100'))return respond(selection);
  if(url.endsWith('/git/ref/heads/'+BRANCH))return respond({ref:'refs/heads/'+BRANCH,object:{sha:head}});
  if(url.endsWith('/contents/'+LEDGER+'?ref='+head))return respond({path:LEDGER,sha:blob,encoding:'base64',content:Buffer.from('{"version":6}').toString('base64')});
  if(url.endsWith('/graphql'))return respond({data:{createCommitOnBranch:{commit:{oid:'c'.repeat(40)}}}});
  throw Error('unexpected endpoint');
 };
 await assert.rejects(()=>createInstallationTransport({installationToken:'bad',fetchImpl:api}),/credential required/);
 await assert.rejects(()=>createInstallationTransport({installationToken:fake,fetchImpl:async()=>respond({total_count:2,repositories:selection.repositories})}),/scope not limited/);
 await assert.rejects(()=>createInstallationTransport({installationToken:fake,fetchImpl:async()=>respond({total_count:1,repositories:[{id:2,full_name:'other/repo'}]})}),/scope not limited/);
 await assert.rejects(()=>createInstallationTransport({installationToken:fake,fetchImpl:async()=>respond({},403)}),/403/);
 const backend=await createInstallationTransport({installationToken:fake,fetchImpl:api});
 assert.deepEqual(Object.keys(backend).sort(),['publishChild','snapshot']);
 assert.equal((await backend.snapshot(BRANCH)).ledger.version,6);
 const before=requests.length;
 await assert.rejects(()=>backend.snapshot('main'));
 await assert.rejects(()=>backend.publishChild({branch:BRANCH,expectedHead:head,files:{[LEDGER]:'{}','public/app.js':'x'},force:false}));
 await assert.rejects(()=>backend.publishChild({branch:BRANCH,expectedHead:head,files:{[LEDGER]:'{}'},force:true}));
 assert.equal(requests.length,before);
 assert.equal(await backend.publishChild({branch:BRANCH,expectedHead:head,force:false,files:{[LEDGER]:'{}',[OUTPUT]:'pilot'}}),true);
 const input=JSON.parse(requests.at(-1).body).variables.input;
 assert.equal(input.expectedHeadOid,head);assert.deepEqual(input.fileChanges.additions.map(x=>x.path),[LEDGER,OUTPUT]);
 assert.ok(requests.every(x=>x.url.startsWith('https://api.github.com/')));
 console.log('Installation transport scope, redirect, endpoint and atomic-write contract tests PASS (mock network)');
}
main().catch(e=>{console.error(e);process.exitCode=1});
