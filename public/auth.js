'use strict';
// Account sessions authenticate private cloud backup as well as the local closet.
(function(){
 const URL='https://hlkgymugtfbirlpunsra.supabase.co';
 const KEY='sb_publishable_5bw6Gkrw3Qx73dZYGNzmIw_x_OoauDO';
 const APP_URL='https://nickhaney916-lang.github.io/Closet-Current/';
 const EMAIL_REDIRECT='?redirect_to='+encodeURIComponent(APP_URL);
 const STORE='closet-current-auth-v1';
 const LOGOUT_NOTICE='closet-current-logout-unconfirmed-v1';
 function rememberUnconfirmedLogout(value){
  try{if(value)sessionStorage.setItem(LOGOUT_NOTICE,'1');else sessionStorage.removeItem(LOGOUT_NOTICE);}catch{}
 }
 function consumeUnconfirmedLogout(){
  try{const pending=sessionStorage.getItem(LOGOUT_NOTICE)==='1';sessionStorage.removeItem(LOGOUT_NOTICE);return pending;}catch{return false;}
 }
 const $=id=>document.getElementById(id);
 let resolveReady,rejectReady;
 const ready=new Promise((resolve,reject)=>{resolveReady=resolve;rejectReady=reject;});
 window.closetAuth={ready,user:null};
 let storedSession=null,locked=false,epoch=null,offlineRestoreRetry=null;
 function currentEpoch(){
  try{return JSON.parse(localStorage.getItem(STORE)||'null')?.epoch??null;}catch{return null;}
 }
 // A shared epoch alone is insufficient: different tabs can rotate a refresh
 // token within the same epoch. Never treat overwritten credentials as ours.
 const stillCurrent=()=>epoch!==null&&currentEpoch()===epoch&&
  !!storedSession&&localStorage.getItem(STORE)===storedSession;
 function lockAccount(showLogin=true){
  if(locked)return;
  locked=true;session=null;window.closetAuth.user=null;
  $('authPassword').value='';setPasswordVisible(false);
  $('appShell').hidden=true;$('authGate').hidden=!showLogin;
  $('authStatus').textContent='This session ended. Reload to sign in again.';
  window.dispatchEvent(new Event('closet:session-locked'));
 }
 window.closetAuth.assertCurrent=()=>{
  if(!locked&&session&&!stillCurrent())lockAccount();
  if(locked||!window.closetAuth.user?.id)throw Error('Account session ended');
 };
 window.closetAuth.lockForStorageReopen=(reason)=>{
  window.closetAuth.assertCurrent();lockAccount();
  $('authStatus').textContent=reason==='newer-version'?
   'This wardrobe requires a newer compatible Closet Current version. Open that version before editing or syncing.':reason==='blocked'?
   'Close other Closet Current tabs, then reload to reopen your private wardrobe.':
   'Wardrobe storage changed. Reload to reopen your private closet before editing or syncing.';
 };
 window.closetAuth.lockForWardrobeRecovery=()=>{
  window.closetAuth.assertCurrent();lockAccount();
  $('authStatus').textContent='A backup committed on this device but requires verification. Reload to reopen your private wardrobe before editing or syncing.';
 };
 window.addEventListener('storage',event=>{
  if((event.key===STORE||event.key===null)&&session&&!stillCurrent())lockAccount();
 });
 window.addEventListener('pageshow',()=>{
  if(session&&!stillCurrent())lockAccount();
 });
 // A temporary offline/5xx refresh is NOT a revoked session. Keep the
 // previous credential in the browser's origin-scoped storage, and
 // keep the private wardrobe LOCKED until a real verified refresh succeeds.
 // An online transition may retry only if no other tab changed that session.
 window.addEventListener('online',()=>{
  const pending=offlineRestoreRetry;
  if(!pending||locked||session||window.closetAuth.user?.id)return;
  offlineRestoreRetry=null;
  if(localStorage.getItem(STORE)!==pending)return;
  // Do not discard sign-in form entries the owner has started typing.
  if($('authEmail').value||$('authPassword').value)return;
  location.reload();
 });
 let signup=false,session=null,busy=false,recovery=false,restoringSession=false,refreshing=null;
 window.closetAuth.getAccessToken=async({force=false}={})=>{
  window.closetAuth.assertCurrent();
  if(!session?.access_token||!window.closetAuth.user?.id)throw Error('Sign in required');
  if(force||session.expires_at<Date.now()/1000+60){
   if(!session.refresh_token)throw Error('Sign in again');
   if(!refreshing){
    const expected=window.closetAuth.user.id,
     snapshot=storedSession,refreshToken=session.refresh_token;
    refreshing=request('token?grant_type=refresh_token',{refresh_token:refreshToken})
     .then(data=>{
      // The remote response may arrive after another tab has rotated or
      // replaced our token, even if the *user ID and epoch* are unchanged.
      // A stale response must never overwrite a newer credential.
      window.closetAuth.assertCurrent();
      if(!snapshot||storedSession!==snapshot||localStorage.getItem(STORE)!==snapshot)
       throw Error('Session replaced during refresh');
      if(data.user?.id!==expected||!data.access_token||!data.refresh_token){
       lockAccount();throw Error('Session account changed or required refresh credentials missing');
      }
      showUser(data);
     }).catch(error=>{
      // Revoked/invalid refresh credentials require fresh authentication.
      // Preserve any *newer* credentials another tab has already published.
      const invalid=error?.status===401||
       error?.code==='invalid_grant'||error?.code==='refresh_token_not_found'||
       error?.code==='invalid_refresh_token';
      if(!locked&&snapshot&&
         (storedSession!==snapshot||localStorage.getItem(STORE)!==snapshot)){
       lockAccount();
      }else if(invalid&&!locked&&storedSession===snapshot&&
          localStorage.getItem(STORE)===snapshot){
       localStorage.removeItem(STORE);
       lockAccount();
      }
      throw error;
     }).finally(()=>{refreshing=null;});
   }
   await refreshing;
  }
  window.closetAuth.assertCurrent();
  return session.access_token;
 };
 const status=t=>$('authStatus').textContent=t;
 function setPasswordVisible(visible){
  $('authPassword').type=visible?'text':'password';
  const label=visible?'Hide password':'Show password';
  $('authPasswordToggle').setAttribute('aria-label',label);
  $('authPasswordToggle').setAttribute('aria-pressed',String(visible));
  $('authPasswordToggle').title=label;
 }
 $('authPasswordToggle').onclick=()=>setPasswordVisible($('authPassword').type==='password');
 const modeHint=()=>signup?'Create an account with a username, email, and password of at least 8 characters.':'Have an account? Log in below. New here? Choose Create an account first.';
 function setBusy(on){
  busy=on;
  for(const id of ['authSubmit','authMode','authReset','authResend'])$(id).disabled=on;
  $('authForm').setAttribute('aria-busy',String(on));
  $('authSubmit').textContent=recovery?(on?'Updating password…':'Save new password'):on?(signup?'Creating account…':'Logging in…'):(signup?'Create account':'Log in');
 }
 function errorMessage(err){
  if(err.code==='invalid_credentials'||/invalid login credentials/i.test(err.message))return 'Email or password is incorrect. If you have not registered yet, choose Create an account first.';
  if(err.code==='email_address_not_authorized')return 'Email delivery is not ready for this address yet. Please try again later.';
  if(err.code==='over_email_send_rate_limit')return 'Too many emails have been requested. Wait a while before requesting another email.';
  if(err.code==='over_request_rate_limit'||err.status===429)return 'Too many requests. Please wait a few minutes and try again.';
  if(err.code==='email_provider_disabled')return 'Email signup is temporarily unavailable. Please try again later.';
  if(err.code==='email_address_invalid')return 'Use a valid email address that can receive messages.';
  if(err.code==='invalid_response')return 'The login service returned an unreadable response. Please try again.';
  if(err.code==='email_not_confirmed')return 'Confirm your email using the link in your inbox, then log in.';
  if(err.name==='AbortError')return 'The request timed out. Check your connection and try again.';
  if(err instanceof TypeError)return 'Could not connect to the login service. Check your connection and try again.';
  return err.message||'Something went wrong. Please try again.';
 }
 $('authForm').addEventListener('invalid',event=>{
  const input=['authEmail','authPassword','authUsername'].map($).find(field=>!field.disabled&&field.validity&&field.validity.valid===false)||event.target;
  const label=input.id==='authEmail'?'email':input.id==='authPassword'?'password':'username';
  if(input.validity.valueMissing)status('Enter your '+label+' to '+(signup?'create an account.':'log in. New here? Choose Create an account first.'));
  else if(input.validity.typeMismatch)status('Enter a valid email address.');
  else if(input.validity.tooShort)status(signup?'Your password must have at least 8 characters.':'Enter your password.');
  else if(input.validity.patternMismatch)status('Username must be 3–32 letters, numbers or underscores.');
  else status(input.validationMessage||'Check your '+label+'.');
 },true);
 async function request(path,body,token,method='POST'){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{
   const res=await fetch(URL+'/auth/v1/'+path,{method,signal:controller.signal,redirect:'error',cache:'no-store',headers:{'apikey':KEY,'Content-Type':'application/json',...(token?{'Authorization':'Bearer '+token}:{})},...(method==='GET'?{}:{body:JSON.stringify(body)})});
   // The Auth logout endpoint can legitimately return an empty 204.
   // Do not relax the JSON requirement on login, refresh or identity endpoints.
   if(path==='logout'&&res.ok&&res.status===204)return {};
   let data;
   try{data=await res.json();}catch{data=null;}
   if(!data||typeof data!=='object'||Array.isArray(data)){
    if(res.ok){const err=Error('Unreadable authentication response');err.code='invalid_response';throw err;}
    data={};
   }
   if(!res.ok){const err=Error(data.msg||data.error_description||data.message||'Authentication failed');err.code=data.error_code||data.code;err.status=res.status;throw err;}
   return data;
  }finally{clearTimeout(timer);}
 }
 function showUser(data,previousEpoch=epoch){
  if(locked)throw Error('Account session ended');
  if(!data?.user?.id)throw Error('No verified user session');
  session={...data,expires_at:Math.floor(Date.now()/1000)+(data.expires_in||3600)};window.closetAuth.user=data.user;
  epoch=previousEpoch||crypto.randomUUID();
  storedSession=JSON.stringify({epoch,access_token:data.access_token,refresh_token:data.refresh_token,expires_at:session.expires_at});
  localStorage.setItem(STORE,storedSession);
  // Do not retain a submitted password in the hidden sign-in form.
  $('authPassword').value='';setPasswordVisible(false);
  $('authGate').hidden=true;$('appShell').hidden=false;
  $('accountLabel').textContent=data.user.user_metadata?.username||data.user.email||'My account';
  resolveReady(data.user);
 }
 function setMode(on){
  setPasswordVisible(false);
  signup=on;$('usernameWrap').hidden=!on;$('authUsername').required=on;$('authUsername').disabled=!on;
  $('authPassword').minLength=on?8:1;
  $('authPassword').autocomplete=on?'new-password':'current-password';
  $('authSubmit').textContent=on?'Create account':'Log in';$('authMode').textContent=on?'Already have an account? Log in':'Create an account';
  status(modeHint());
 }
 $('authMode').onclick=()=>setMode(!signup);
 $('authForm').onsubmit=async e=>{
  e.preventDefault();if(locked){location.reload();return;}if(busy)return;setBusy(true);status(signup?'Creating your account…':'Checking your email and password…');
  const email=$('authEmail').value.trim(),password=$('authPassword').value;
  const original=localStorage.getItem(STORE);
  const publish=data=>{if(localStorage.getItem(STORE)!==original){lockAccount();return;}showUser(data);};
  try{
   if(recovery){
    if(password.length<8)throw Error('Your password must have at least 8 characters.');
    const user=await request('user',{password},session.access_token,'PUT');
    recovery=false;publish({...session,user});
   }else if(signup){
    const username=$('authUsername').value.trim();
    if(!/^[A-Za-z0-9_]{3,32}$/.test(username))throw Error('Username must be 3–32 letters, numbers or underscores.');
    const data=await request('signup'+EMAIL_REDIRECT,{email,password,data:{username}});
    if(data.access_token&&data.user)publish(data);
    else status('Check your email to confirm your account, then log in.');
   }else publish(await request('token?grant_type=password',{email,password}));
  }catch(err){status(errorMessage(err));}finally{setBusy(false);}
 };
 $('authReset').onclick=async()=>{
  const email=$('authEmail').value.trim();
  if(busy)return;
  if(!email||!$('authEmail').checkValidity())return status('Enter a valid email address first.');
  setBusy(true);status('Requesting a password reset email…');
  try{await request('recover'+EMAIL_REDIRECT,{email});status('If the address is registered, a password reset email will arrive.');}catch(err){status(errorMessage(err));}finally{setBusy(false);}
 };
 $('authResend').onclick=async()=>{
  const email=$('authEmail').value.trim();
  if(busy)return;
  if(!email||!$('authEmail').checkValidity())return status('Enter your email address first.');
  setBusy(true);
  try{await request('resend'+EMAIL_REDIRECT,{email,type:'signup'});status('A fresh confirmation link has been requested. Open the newest email. If you can already log in, no confirmation is needed.');}
  catch(err){status(errorMessage(err));}finally{setBusy(false);}
 };
 $('logout').onclick=async()=>{
  const token=session?.access_token;
  if(session&&stillCurrent())localStorage.removeItem(STORE);
  lockAccount(false);
  // Keep only a generic, tab-local notice, never a credential. Local lock
  // and credential removal must not depend on the server being reachable.
  if(token){
   rememberUnconfirmedLogout(true);
   try{await request('logout',{},token);rememberUnconfirmedLogout(false);}catch{}
  }
  // Reload closes the current account's IndexedDB connection and clears in-memory images.
  location.reload();
 };
 setMode(false);
 (async()=>{
  const unconfirmedLogout=consumeUnconfirmedLogout();
  try{
   const callback=new URLSearchParams((location.hash||'').replace(/^#/,''));
   const query=new URLSearchParams(location.search||'');
   const error=callback.get('error_code')||query.get('error_code')||callback.get('error')||query.get('error');
   const access=callback.get('access_token'),refresh=callback.get('refresh_token');
   if(error||access){
    history.replaceState(null,'',location.pathname);
    if(error){status('This email link has expired or was already used. Log in below. If your email still needs confirmation, enter it and choose Resend confirmation email.');return;}
    setBusy(true);status('Verifying your email link…');
    // Do not trust URL claims: verify the token with Supabase before unlocking any wardrobe.
    const snapshot=localStorage.getItem(STORE);
    const user=await request('user',null,access,'GET');
    if(localStorage.getItem(STORE)!==snapshot){lockAccount();return;}
    const data={user,access_token:access,refresh_token:refresh,expires_in:Number(callback.get('expires_in'))||3600};
    if(callback.get('type')==='recovery'){
     session=data;recovery=true;$('authEmail').value=user.email||'';$('authEmail').disabled=true;
     $('authPassword').value='';$('authPassword').minLength=8;$('authPassword').autocomplete='new-password';
     $('authMode').hidden=true;$('authReset').hidden=true;$('authResend').hidden=true;
     $('authSubmit').textContent='Save new password';status('Choose a new password of at least 8 characters.');return;
    }
    showUser(data);return;
   }
   const snapshot=localStorage.getItem(STORE);
   const saved=JSON.parse(snapshot||'null');
   if(saved?.refresh_token){
    storedSession=snapshot;restoringSession=true;setBusy(true);status('Restoring your login…');
    const data=await request('token?grant_type=refresh_token',{refresh_token:saved.refresh_token});
    if(localStorage.getItem(STORE)!==snapshot){lockAccount();return;}
    // A successful HTTP response is not a complete rotated login session.
    // Keep the old credential and the wardrobe locked on malformed replies.
    if(typeof data.user?.id!=='string'||!data.user.id.trim()||
       typeof data.access_token!=='string'||!data.access_token.trim()||
       typeof data.refresh_token!=='string'||!data.refresh_token.trim()){
     const error=Error('Incomplete restored authentication session');
     error.code='invalid_response';throw error;
    }
    showUser(data,saved.epoch);return;
   }
  }catch(error){
   const retryable=error instanceof TypeError||error?.name==='AbortError'||
    error?.status===429||error?.status>=500||error?.code==='invalid_response';
   // A 401/invalid refresh is a real revocation; a network/timeout/server
   // error is not. Never unlock the wardrobe with unverified cached claims.
   if(!locked&&restoringSession&&localStorage.getItem(STORE)===storedSession){
    if(retryable)offlineRestoreRetry=storedSession;
    else localStorage.removeItem(STORE);
   }
   status(restoringSession?
    retryable?'Cannot verify your previous login while the connection is unavailable. Your private wardrobe stays locked and saved on this device. Reconnect to retry automatically, or reload when connected.':'Your login session has expired. Log in again.':
    'This sign-in link could not be verified. Log in with your email and password, or request a fresh email link.');
   return;
  }finally{setBusy(false);}
  status(unconfirmedLogout?'Signed out on this device. Server sign-out could not be confirmed. Reconnect, sign in again and sign out online if you need to end other sessions.':modeHint());
 })();
})();

