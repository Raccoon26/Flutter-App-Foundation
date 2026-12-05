import {db,type Env} from './support';

export function firebaseProject(env:Env) {
  const value=env.DEV_MODE==='local'?env.FIREBASE_PROJECT??'demo-foundation-auth':env.FIREBASE_PROJECT;
  return value&&/^[a-z0-9][a-z0-9-]{1,62}$/.test(value)?value:null;
}

async function credential(env:Env){
  if(env.DEV_MODE==='local'){
    return env.FIREBASE_EMULATOR==='http://127.0.0.1:9099'?'owner':null;
  }
  const response=await env.FIREBASE_ADMIN_TOKEN_PROVIDER?.fetch('https://firebase-token.internal/token',{
    signal:AbortSignal.timeout(4000),
  });
  if(!response?.ok) return null;
  const {accessToken}=await response.json() as {accessToken?:unknown};
  return typeof accessToken==='string'&&/^[\x21-\x7e]{1,8192}$/.test(accessToken)?accessToken:null;
}

export async function deleteProviderAccounts(env:Env,now=Date.now()){
  const project=firebaseProject(env);
  if(!project||(env.DEV_MODE==='local'
    ? env.FIREBASE_EMULATOR!=='http://127.0.0.1:9099'
    : !env.FIREBASE_ADMIN_TOKEN_PROVIDER)) return;
  if(!await db(env,'SELECT 1 FROM provider_deletions WHERE project=? AND available<=? AND lease_until<=? LIMIT 1',
    project,now,now).first()) return;
  const access=await credential(env);
  if(!access) return;
  const local=env.DEV_MODE==='local';
  const base=local?env.FIREBASE_EMULATOR+'/identitytoolkit.googleapis.com':'https://identitytoolkit.googleapis.com';
  const lease=crypto.randomUUID();
  const {results}=await db(env,`UPDATE provider_deletions SET lease=?,lease_until=?,attempts=attempts+1
    WHERE id IN (SELECT id FROM provider_deletions WHERE project=? AND available<=? AND lease_until<=?
    ORDER BY available LIMIT 5) RETURNING id,uid,attempts`,lease,now+60_000,project,now,now)
    .all<{id:string,uid:string,attempts:number}>();
  for(const item of results){
    let deleted=false;
    try{
      const response=await fetch(base+'/v1/projects/'+project+'/accounts:delete',{
        method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+access},
        body:JSON.stringify({localId:item.uid}),signal:AbortSignal.timeout(5000),redirect:'manual',
      });
      const failure=response.status===400?await response.json() as {error?:{message?:string}}:null;
      deleted=response.ok||failure?.error?.message==='USER_NOT_FOUND';
    }catch{
      // The leased job remains retryable.
    }
    if(deleted){
      await db(env,'DELETE FROM provider_deletions WHERE id=? AND lease=?',item.id,lease).run();
    }else{
      const delay=60_000*2**Math.min(item.attempts-1,10);
      await db(env,'UPDATE provider_deletions SET available=?,lease=NULL,lease_until=0 WHERE id=? AND lease=?',
        now+delay,item.id,lease).run();
    }
  }
}
