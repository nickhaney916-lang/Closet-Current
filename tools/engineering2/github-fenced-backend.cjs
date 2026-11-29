'use strict';
const {BRANCH,LEDGER,OUTPUT,REPO}=require('./trusted-dispatcher.cjs');
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x);
const mutation=`mutation PublishPilot($input: CreateCommitOnBranchInput!) {
  createCommitOnBranch(input:$input) { commit { oid } }
}`;
// Transport is injected by a trusted dispatcher and holds exclusive credentials.
// GraphQL createCommitOnBranch checks expectedHeadOid atomically at publication.
// No token is accepted in a worker envelope; no force push or arbitrary paths.
function makeGitHubBackend(api){
 if(typeof api?.getRef!=='function'||typeof api?.getFile!=='function'||typeof api?.graphql!=='function')throw Error('missing transport');
 return {
  async snapshot(branch){
   if(branch!==BRANCH)throw Error('branch denied');
   const head=await api.getRef(REPO,BRANCH);
   if(!sha(head))throw Error('missing head');
   const file=await api.getFile(REPO,LEDGER,head);
   if(!sha(file?.sha)||typeof file.content!=='string')throw Error('invalid pinned ledger');
   return {branch,head,ledger:JSON.parse(file.content)};
  },
  async publishChild({branch,expectedHead,files,force}){
   if(branch!==BRANCH||force!==false||!sha(expectedHead)||!files||typeof files[LEDGER]!=='string'||Object.keys(files).some(p=>p!==LEDGER&&p!==OUTPUT)||Object.values(files).some(v=>typeof v!=='string'))throw Error('write scope denied');
   const additions=Object.entries(files).map(([path,contents])=>({path,contents:Buffer.from(contents).toString('base64')}));
   const input={branch:{repositoryNameWithOwner:REPO,branchName:BRANCH},expectedHeadOid:expectedHead,message:{headline:'#1810 authenticated pilot ledger transaction'},fileChanges:{additions}};
   const result=await api.graphql(mutation,{input});
   // Unknown errors are not treated as known conflicts; retry same delivery.
   if(result?.errors?.length)throw Error('publication not confirmed');
   if(!sha(result?.data?.createCommitOnBranch?.commit?.oid))throw Error('missing commit receipt');
   return true;
  }
 };
}
module.exports={makeGitHubBackend};
