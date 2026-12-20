export const login='/auth/v1/token?grant_type=password';
export const refresh='/auth/v1/token?grant_type=refresh_token';
export function allowedFifthRoute(method,path,owner,headers={}){
 if (typeof owner!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(owner))return false;
 if(method==='OPTIONS'){
  const requested=headers['access-control-request-method'];
  const names=(headers['access-control-request-headers']??'').split(',').map(s=>s.trim().toLowerCase());
  return (requested==='POST'||requested==='GET')&&names.every(s=>['','apikey','authorization','content-type'].includes(s))&&allowedFifthRoute(requested,path,owner);
 }
 return (method==='POST'&&(path===login||path===refresh))||
  (method==='GET'&&path==='/rest/v1/closet_backups?select=revision&owner_id=eq.'+owner);
}
