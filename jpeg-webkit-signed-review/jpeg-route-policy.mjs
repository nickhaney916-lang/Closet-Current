// Browser-side deny-by-default mirror of approved host adapter route().
export function allowedJpegFixtureRoute(method, path, owner, headers={}) {
  if (typeof owner!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(owner)) return false;
  if(method==='OPTIONS'){
    const requested=headers['access-control-request-method'];
    const names=(headers['access-control-request-headers']??'').split(',').map(s=>s.trim().toLowerCase());
    return requested!=='OPTIONS' && names.every(s=>['','apikey','authorization','content-type'].includes(s)) &&
      allowedJpegFixtureRoute(requested,path,owner);
  }
  if(method==='POST'&&['/auth/v1/token?grant_type=password','/auth/v1/token?grant_type=refresh_token','/rest/v1/rpc/save_closet_backup'].includes(path))return true;
  if(method==='GET'&&['/auth/v1/user',`/rest/v1/closet_backups?select=revision&owner_id=eq.${owner}`,`/rest/v1/closet_backups?select=revision,document&owner_id=eq.${owner}`].includes(path))return true;
  const prefix=`/storage/v1/object/closet-private/${owner}/`;
  return ['GET','POST'].includes(method)&&typeof path==='string'&&path.startsWith(prefix)&&/^[a-f0-9]{64}\.jpg$/.test(path.slice(prefix.length));
}
