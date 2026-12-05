import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { runtime } from './runtime.mjs';

const origin = 'http://127.0.0.1:9099';
const identity = origin + '/identitytoolkit.googleapis.com/v1/accounts:';
const key = '?key=foundation-emulator';
const send = (url, body) => fetch(url, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const email = randomUUID() + '@example.invalid';
const password = randomUUID();
const signUp = await send(identity + 'signUp' + key, { email, password, returnSecureToken: true });
assert.equal(signUp.status, 200);
const initial = await signUp.json();
let deletionRequests=0;
const mf = await runtime({
  community:false,photos:false,admin:false,bindings:{FIREBASE_EMULATOR:origin},
  async outbound(request){
    if(!new URL(request.url).pathname.endsWith('/accounts:delete')) return;
    if(++deletionRequests===1) return Response.json({error:{message:'TEMPORARY'}},{status:503});
    const response=await fetch(new Request(request.url,{
      method:request.method,headers:request.headers,body:request.body,duplex:'half',
    }));
    console.log('Provider deletion retry status',response.status);
    return response;
  },
});
const exchange = async idToken => mf.dispatchFetch('http://localhost/v1/session/firebase', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ idToken }),
});
try {
  assert.equal((await exchange(initial.idToken)).status, 403);
  const request = await send(identity + 'sendOobCode' + key, {
    requestType: 'VERIFY_EMAIL', idToken: initial.idToken,
  });
  assert.equal(request.status, 200);
  const codes = await fetch(origin + '/emulator/v1/projects/demo-foundation-auth/oobCodes').then(r => r.json());
  const verification = codes.oobCodes.find(item => item.email === email && item.requestType === 'VERIFY_EMAIL');
  assert.ok(verification);
  assert.equal((await send(identity + 'update' + key, { oobCode: verification.oobCode })).status, 200);
  const login = await send(identity + 'signInWithPassword' + key, { email, password, returnSecureToken: true });
  assert.equal(login.status, 200);
  const exchanged = await exchange((await login.json()).idToken);
  assert.equal(exchanged.status, 201);
  const { access,sessionId } = await exchanged.json();
  const profile = await mf.dispatchFetch('http://localhost/v1/me', { headers: { authorization: 'Bearer ' + access } });
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).email, email);
  const call=(path,method,token,body)=>mf.dispatchFetch('http://localhost'+path,
    {method,headers:{authorization:'Bearer '+token},...(body?{body:JSON.stringify(body)}:{})});
  const rotating=await call('/v1/session/refresh','POST',access);
  assert.equal(rotating.status,200);
  const rotated=await rotating.json();
  assert.equal(rotated.sessionId,sessionId);
  assert.equal((await call('/v1/me','GET',access)).status,401);
  assert.equal((await send(identity+'sendOobCode'+key,{requestType:'PASSWORD_RESET',email})).status,200);
  const allCodes=await fetch(origin+'/emulator/v1/projects/demo-foundation-auth/oobCodes').then(r=>r.json());
  const reset=allCodes.oobCodes.find(item=>item.email===email && item.requestType==='PASSWORD_RESET');
  assert.ok(reset);
  const newPassword=randomUUID();
  assert.equal((await send(identity+'resetPassword'+key,{oobCode:reset.oobCode,newPassword})).status,200);
  assert.equal((await send(identity+'signInWithPassword'+key,{email,password,returnSecureToken:true})).status,400);
  const fresh=await send(identity+'signInWithPassword'+key,{email,password:newPassword,returnSecureToken:true}).then(r=>r.json());
  const providerRefresh=await fetch(origin+'/securetoken.googleapis.com/v1/token'+key,{
    method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'refresh_token',refresh_token:fresh.refreshToken}),
  });
  assert.equal(providerRefresh.status,200);
  const refreshed=await exchange((await providerRefresh.json()).id_token);
  assert.equal(refreshed.status,201);
  const newSession=await refreshed.json();
  assert.equal((await call('/v1/me','DELETE',newSession.access,{idToken:fresh.idToken})).status,200);
  assert.equal((await call('/v1/me','GET',rotated.access)).status,401);
  assert.equal((await exchange(fresh.idToken)).status,403);
  const db=await mf.getD1Database('DB');
  for(let attempt=0;attempt<50;attempt++){
    const queued=await db.prepare('SELECT attempts,lease FROM provider_deletions').first();
    if(queued?.attempts===1&&queued.lease===null) break;
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  const failed=await db.prepare('SELECT attempts,lease,lease_until FROM provider_deletions').first();
  assert.deepEqual(failed,{attempts:1,lease:null,lease_until:0});
  assert.equal((await send(identity+'signInWithPassword'+key,{email,password:newPassword,returnSecureToken:true})).status,200);
  await db.prepare('UPDATE provider_deletions SET available=0').run();
  const scheduled=await (await mf.getWorker()).scheduled();
  const after=await db.prepare('SELECT attempts,lease IS NOT NULL leased FROM provider_deletions').first();
  assert.equal(after,null,JSON.stringify({scheduled,deletionRequests,after}));
  assert.equal(deletionRequests,2);
  assert.equal((await send(identity+'signInWithPassword'+key,{email,password:newPassword,returnSecureToken:true})).status,400);
  console.log('PASS Firebase Emulator signup, verification, password reset, token refresh, D1 session rotation and provider deletion with retry');
} finally {
  await mf.dispose();
}
