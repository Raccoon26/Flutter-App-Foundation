import {type Env,bearer,db,hash,json,object,rate,reject,text,token} from './support';

export type Member = {id:string,email:string,name:string,status:string};
const sessionLifetime=60*60*1000;

function loginMarker(email:string,firebaseUid?:string|null){
  return hash(firebaseUid ? 'firebase:'+firebaseUid : 'synthetic:'+email);
}

async function enforceLoginAllowed(env:Env,marker:string){
  if(await db(env,'SELECT marker FROM deleted_login WHERE marker=?',marker).first()){
    reject(403,'account_deleted');
  }
}

export async function member(request:Request,env:Env):Promise<Member> {
  const key=bearer(request);
  if (!key) return reject(401,'sign_in');
  const found=await db(env,'SELECT m.id,m.email,m.name,m.status FROM sessions s JOIN members m ON m.id=s.member WHERE s.hash=? AND s.expires>?',await hash(key),Date.now()).first<Member>();
  if (!found) return reject(401,'sign_in');
  if (found.status!=='active') return reject(403,'suspended');
  return found;
}

async function issue(env:Env, id:string) {
  const access=token(),expires=Date.now()+sessionLifetime;
  await db(env,'INSERT INTO sessions VALUES (?,?,?)',await hash(access),id,expires).run();
  return json({access,expires,id},201);
}

export async function identity(request:Request,env:Env,path:string) {
  if (path==='/v1/session/synthetic' && request.method==='POST') {
    if (env.DEV_MODE!=='local') return reject(404,'not_found');
    await rate(env,'synthetic-session',30);
    const {email:value}=await object(request);
    const email=text(value,5,100).toLowerCase();
    if (!/^[a-z0-9._+-]+@example\.invalid$/.test(email)) return reject(400,'synthetic_email_required');
    const marker=await loginMarker(email);
    await enforceLoginAllowed(env,marker);
    const id=crypto.randomUUID();
    await db(env,'INSERT OR IGNORE INTO members(id,email,name) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM deleted_login WHERE marker=?)',id,email,email.split('@')[0],marker).run();
    const found=await db(env,'SELECT id,status FROM members WHERE email=? AND firebase_uid IS NULL',email).first<Member>();
    if (!found || found.status!=='active') return reject(403,'suspended');
    return issue(env,found.id);
  }
  if (path==='/v1/session/firebase' && request.method==='POST') {
    if (env.DEV_MODE!=='local'||env.FIREBASE_EMULATOR!=='http://127.0.0.1:9099') return reject(404,'not_found');
    await rate(env,'firebase-session',30);
    const input=await object(request);
    const firebase=await fetch(env.FIREBASE_EMULATOR+'/identitytoolkit.googleapis.com/v1/accounts:lookup?key=foundation-emulator',{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({idToken:text(input.idToken,10,8192)}),
      signal:AbortSignal.timeout(4000),
    });
    if(!firebase.ok) return reject(401,'firebase_identity_invalid');
    const account=(await firebase.json() as {users?:{localId:string,email:string,emailVerified:boolean,disabled?:boolean}[]}).users?.[0];
    if(!account?.emailVerified || account.disabled || !/^[^@]+@example\.invalid$/.test(account.email)) return reject(403,'verified_synthetic_identity_required');
    const uid=text(account.localId,1,128);
    const marker=await loginMarker(account.email,uid);
    await enforceLoginAllowed(env,marker);
    await db(env,'INSERT OR IGNORE INTO members(id,email,name,firebase_uid) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM deleted_login WHERE marker=?)',crypto.randomUUID(),account.email,account.email.split('@')[0],uid,marker).run();
    const found=await db(env,'SELECT id,status FROM members WHERE firebase_uid=?',uid).first<Member>();
    if(!found||found.status!=='active') return reject(403,'suspended');
    return issue(env,found.id);
  }
  const current=await member(request,env);
  if (path==='/v1/me' && request.method==='GET') return json(current);
  if (path==='/v1/me' && request.method==='PATCH') {
    const name=text((await object(request)).name,1,60);
    await db(env,'UPDATE members SET name=? WHERE id=?',name,current.id).run();
    return json({...current,name});
  }
  if (path==='/v1/session' && request.method==='DELETE') {
    await db(env,'DELETE FROM sessions WHERE member=? AND hash=?',current.id,await hash(bearer(request)!)).run();
    return json({revoked:true});
  }
  if(path==='/v1/session/refresh' && request.method==='POST'){
    const access=token(),expires=Date.now()+sessionLifetime;
    const changed=await db(env,'UPDATE sessions SET hash=?,expires=? WHERE hash=? AND member=? AND expires>? RETURNING member',await hash(access),expires,await hash(bearer(request)!),current.id,Date.now()).first();
    if (!changed) return reject(401,'sign_in');
    return json({access,expires,id:current.id});
  }
  if (path==='/v1/me' && request.method==='DELETE') {
    const oldHash=await hash(bearer(request)!);
    const identity=await db(env,'SELECT firebase_uid FROM members WHERE id=?',current.id).first<{firebase_uid:string|null}>();
    const marker=await loginMarker(current.email,identity?.firebase_uid);
    // Media object names survive DB cascades in the durable outbox.
    await env.DB.batch([
      ...(env.MEDIA ? [db(env,"INSERT OR IGNORE INTO outbox SELECT id,'delete_media',id FROM media WHERE member=? AND EXISTS (SELECT 1 FROM sessions WHERE hash=? AND member=?)",current.id,oldHash,current.id)] : []),
      db(env,'INSERT OR IGNORE INTO deleted_login SELECT ? WHERE EXISTS (SELECT 1 FROM sessions WHERE hash=? AND member=?)',marker,oldHash,current.id),
      db(env,"INSERT INTO audit(event,actor,target,at) SELECT 'account_deleted','member',id,? FROM members WHERE id=? AND EXISTS (SELECT 1 FROM sessions WHERE hash=? AND member=?)",Date.now(),current.id,oldHash,current.id),
      db(env,'DELETE FROM members WHERE id=? AND EXISTS (SELECT 1 FROM sessions WHERE hash=? AND member=?)',current.id,oldHash,current.id),
    ]);
    return json({deleted:true});
  }
  return reject(404,'not_found');
}
