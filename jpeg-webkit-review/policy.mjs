// Review-only synthetic HTTP boundary. Never forward any request to the production origin.
export const owner='11111111-1111-4111-8111-111111111111';
export const email='jpeg-webkit-320@example.test';
export const password='synthetic-only-password';
export const token='jpeg-webkit-320-local-only';
export const refresh='jpeg-webkit-320-local-refresh';
const staticHosts=new Set(['fonts.googleapis.com','fonts.gstatic.com','raw.githubusercontent.com','cdn.jsdelivr.net']);
export function decision({url,method,headers={},body}, {origin,cloud,key}) {
 const u=new URL(url);
 if (u.protocol==='blob:'||u.protocol==='data:') return {kind:'local'};
 if (u.username||u.password||u.hash) return {kind:'deny'};
 if (u.origin===origin&&method==='GET') return {kind:'local'};
 if (u.origin!==cloud) return method==='GET'&&staticHosts.has(u.hostname)?{kind:'static-block'}:{kind:'deny'};
 const exactQuery=(pairs)=>u.searchParams.size===pairs.length&&pairs.every(([k,v])=>u.searchParams.getAll(k).length===1&&u.searchParams.get(k)===v);
 const authPath=u.pathname==='/auth/v1/token';
 const login=authPath&&exactQuery([['grant_type','password']]);
 const renewal=authPath&&exactQuery([['grant_type','refresh_token']]);
 const revision=u.pathname==='/rest/v1/closet_backups'&&exactQuery([['select','revision'],['owner_id','eq.'+owner]]);
 if (method==='OPTIONS'&&(login||renewal||revision)&&headers.origin===origin&&headers['access-control-request-method']===(revision?'GET':'POST')) {
  const names=(headers['access-control-request-headers']||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
  if(names.every(x=>['apikey','authorization','content-type'].includes(x))) return {kind:'preflight'};
 }
 if (headers.apikey!==key) return {kind:'deny'};
 if (method==='POST'&&(login||renewal)) {
  let req; try {req=JSON.parse(body||'');} catch {return {kind:'deny'};}
  if(!req||typeof req!=='object'||Array.isArray(req)) return {kind:'deny'};
  if (login&&Object.keys(req).length===2&&req.email===email&&req.password===password) return {kind:'login'};
  if (renewal&&Object.keys(req).length===1&&req.refresh_token===refresh) return {kind:'refresh'};
 }
 if (method==='GET'&&revision&&headers.authorization==='Bearer '+token) return {kind:'revision'};
 return {kind:'deny'};
}
