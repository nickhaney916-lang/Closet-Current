'use strict';
const {BRANCH,REPO,LEDGER}=require('./trusted-dispatcher.cjs');
const {makeGitHubBackend}=require('./github-fenced-backend.cjs');
const REPO_ID=1416163088;
const ROOT='https://api.github.com';
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x);
// This transport is for an owner-approved trusted runtime only. No CLI,
// environment-token fallback, secret logging, worker-provided URL or redirects.
// An installation token is supplied from a separate trusted minting process.
// Repository selection alone cannot prove app identity or exclusive credentials.
async function createInstallationTransport({installationToken,fetchImpl=globalThis.fetch}){
 if(typeof installationToken!=='string'||!installationToken.startsWith('ghs_')||installationToken.length<20||typeof fetchImpl!=='function')throw Error('installation credential required');
 async function request(endpoint,body){
  const response=await fetchImpl(ROOT+endpoint,{method:body?'POST':'GET',redirect:'error',headers:{Authorization:'Bearer '+installationToken,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(!response.ok)throw Error('GitHub request failed: '+response.status);
  return response.json();
 }
 const selection=await request('/installation/repositories?per_page=100');
 if(selection.total_count!==1||selection.repositories?.length!==1||selection.repositories[0].id!==REPO_ID||selection.repositories[0].full_name!==REPO)throw Error('installation scope not limited to Closet-Current');
 const api={
  getRef:async(repo,branch)=>{if(repo!==REPO||branch!==BRANCH)throw Error('scope denied');const x=await request('/repos/'+REPO+'/git/ref/heads/'+BRANCH);if(x.ref!=='refs/heads/'+BRANCH||!sha(x.object?.sha))throw Error('invalid ref');return x.object.sha},
  getFile:async(repo,path,ref)=>{if(repo!==REPO||path!==LEDGER||!sha(ref))throw Error('scope denied');const x=await request('/repos/'+REPO+'/contents/'+LEDGER+'?ref='+ref);if(x.path!==LEDGER||x.encoding!=='base64'||!sha(x.sha)||typeof x.content!=='string')throw Error('invalid ledger response');return {sha:x.sha,content:Buffer.from(x.content,'base64').toString('utf8')}},
  graphql:async(query,variables)=>request('/graphql',{query,variables})
 };
 // Never expose raw request or GraphQL capabilities to a worker. This backend
 // must remain inside the trusted dispatcher. No owner enrollment is implied.
 return makeGitHubBackend(api);
}
module.exports={createInstallationTransport};
