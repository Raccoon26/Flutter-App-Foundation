import {type Env,bearer,db,hash,json,object,rate,reject,text,token} from './support';
import {firebaseIdentity} from './firebase';
import {firebaseProject} from './provider-deletion';

export type Member = {id:string,email:string,name:string,status:string};
const sessionLifetime=60*60*1000;
const absoluteLifetime=24*sessionLifetime;

function loginMarker(email:string,firebaseUid?:string|null){
  return hash(firebaseUid ? 'firebase:'+firebaseUid : 'synthetic:'+email);
}

async function enforceLoginAllowed(env:Env,marker:string){
  if(await db(env,'SELECT marker FROM deleted_login WHERE marker=?',marker).first()){
    reject(403,'account_deleted');
  }
}

export async function member(request:Request,env:Env,checkTerms=true):Promise<Member> {
  const key=bearer(request);
  if (!key) return reject(401,'sign_in');
  const found=await db(env,'SELECT m.id,m.email,m.name,m.status FROM sessions s JOIN members m ON m.id=s.member WHERE s.hash=? AND s.expires>?',await hash(key),Date.now()).first<Member>();
  if (!found) return reject(401,'sign_in');
  if (found.status!=='active') return reject(403,'suspended');
  if(checkTerms && env.TERMS_VERSION && !await db(env,
    'SELECT 1 FROM terms_acceptance WHERE member=? AND version=?',found.id,env.TERMS_VERSION).first()) {
    return reject(403,'terms_required');
  }
  return found;
}

async function issue(env:Env, id:string, authenticatedAt?:number) {
  const access=token(), now=Date.now(), expires=now+sessionLifetime;
  const digest=await hash(access), sessionId=crypto.randomUUID();
  const [issued]=await env.DB.batch([
    db(env,`INSERT INTO sessions SELECT ?,id,? FROM members WHERE id=? AND status='active'
      AND (? IS NULL OR ? > COALESCE((SELECT after_auth FROM session_floor WHERE member=members.id),0))`,
      digest,expires,id,authenticatedAt??null,authenticatedAt??null),
    db(env,'INSERT INTO session_context SELECT hash,?,? FROM sessions WHERE hash=?',sessionId,now+absoluteLifetime,digest),
  ]);
  if(issued.meta.changes!==1) return reject(401,'reauthenticate');
  return json({access,expires,id,sessionId},201);
}

export async function sessionContext(request:Request,env:Env,owner:string) {
  const key=bearer(request);
  if(!key) return reject(401,'sign_in');
  const row=await db(env,`SELECT c.id,c.absolute_expiry FROM session_context c JOIN sessions s ON s.hash=c.hash
    WHERE s.hash=? AND s.member=? AND s.expires>? AND c.absolute_expiry>?`,await hash(key),owner,Date.now(),Date.now())
    .first<{id:string,absolute_expiry:number}>();
  return row ?? reject(401,'reauthenticate');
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
    if(env.DEV_MODE==='local' ? env.FIREBASE_EMULATOR!=='http://127.0.0.1:9099'
      : !env.FIREBASE_PROJECT || !env.FIREBASE_API_KEY) return reject(404,'not_found');
    await rate(env,'firebase-session',30);
    const input=await object(request);
    const account=await firebaseIdentity(env,text(input.idToken,10,8192));
    const uid=account.uid;
    const marker=await loginMarker(account.email,uid);
    await enforceLoginAllowed(env,marker);
    await db(env,'INSERT OR IGNORE INTO members(id,email,name,firebase_uid) SELECT ?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM deleted_login WHERE marker=?)',crypto.randomUUID(),account.email,account.email.split('@')[0],uid,marker).run();
    const found=await db(env,'SELECT id,status FROM members WHERE firebase_uid=?',uid).first<Member>();
    if(!found||found.status!=='active') return reject(403,'suspended');
    return issue(env,found.id,account.authenticatedAt);
  }
  const current=await member(request,env,false);
  if(path==='/v1/me/terms' && request.method==='GET'){
    const version=env.TERMS_VERSION ?? null;
    const accepted=version===null || Boolean(await db(env,
      'SELECT 1 FROM terms_acceptance WHERE member=? AND version=?',current.id,version).first());
    return json({version,accepted});
  }
  if(path==='/v1/me/terms' && request.method==='PUT'){
    const version=(await object(request)).version;
    if(!env.TERMS_VERSION || version!==env.TERMS_VERSION) return reject(409,'terms_version_changed');
    await db(env,'INSERT OR IGNORE INTO terms_acceptance VALUES (?,?,?)',current.id,env.TERMS_VERSION,Date.now()).run();
    return json({accepted:true,version});
  }
  if(path==='/v1/session/all' && request.method==='DELETE'){
    const digest=await hash(bearer(request)!);
    const now=Date.now();
    await env.DB.batch([
      db(env,`INSERT INTO session_floor SELECT member,? FROM sessions WHERE hash=? AND expires>?
        ON CONFLICT(member) DO UPDATE SET after_auth=MAX(after_auth,excluded.after_auth)`,Math.floor(now/1000),digest,now),
      db(env,'DELETE FROM sessions WHERE member IN (SELECT member FROM sessions WHERE hash=? AND expires>?)',digest,now),
    ]);
    return json({revoked:true});
  }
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
    const access=token(), now=Date.now(), previous=await hash(bearer(request)!);
    const row=await db(env,'SELECT id,absolute_expiry FROM session_context WHERE hash=?',previous).first<{id:string,absolute_expiry:number}>();
    const expires=Math.min(now+sessionLifetime,row?.absolute_expiry ?? now+sessionLifetime);
    const digest=await hash(access),sessionId=row?.id ?? crypto.randomUUID();
    const [changed]=await env.DB.batch([
      db(env,`UPDATE sessions SET hash=?,expires=? WHERE hash=? AND member=? AND expires>?
        AND EXISTS(SELECT 1 FROM members WHERE id=? AND status='active') AND ?>?`,
        digest,expires,previous,current.id,now,current.id,expires,now),
      db(env,'INSERT OR IGNORE INTO session_context SELECT hash,?,? FROM sessions WHERE hash=?',sessionId,now+absoluteLifetime,digest),
    ]);
    if(changed.meta.changes<1) return reject(401,'sign_in');
    return json({access,expires,id:current.id,sessionId});
  }
  if (path==='/v1/me' && request.method==='DELETE') {
    const oldHash=await hash(bearer(request)!);
    const identity=await db(env,'SELECT firebase_uid FROM members WHERE id=?',current.id).first<{firebase_uid:string|null}>();
    if(identity?.firebase_uid){
      const input=await object(request);
      const fresh=await firebaseIdentity(env,text(input.idToken,10,8192));
      if(fresh.uid!==identity.firebase_uid || Date.now()-fresh.authenticatedAt*1000>300000) {
        return reject(403,'recent_auth_required');
      }
    }
    const marker=await loginMarker(current.email,identity?.firebase_uid);
    const project=identity?.firebase_uid?firebaseProject(env):null;
    if(identity?.firebase_uid&&!project) return reject(503,'firebase_project_unavailable');
    // Media object names survive DB cascades in the durable outbox.
    const deletion=await env.DB.batch([
      ...(env.MEDIA ? [db(env,"INSERT OR IGNORE INTO outbox SELECT id,'delete_media',id FROM media WHERE member=? AND EXISTS (SELECT 1 FROM sessions WHERE hash=? AND member=?)",current.id,oldHash,current.id)] : []),
      ...(project&&identity?.firebase_uid?[db(env,`INSERT OR IGNORE INTO provider_deletions(id,project,uid,available)
        SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM sessions WHERE hash=? AND member=?)`,
        marker,project,identity.firebase_uid,Date.now(),oldHash,current.id)]:[]),
      db(env,'INSERT OR IGNORE INTO deleted_login SELECT ? WHERE EXISTS (SELECT 1 FROM sessions WHERE hash=? AND member=?)',marker,oldHash,current.id),
      db(env,"INSERT INTO audit(event,actor,target,at) SELECT 'account_deleted','member',id,? FROM members WHERE id=? AND EXISTS (SELECT 1 FROM sessions WHERE hash=? AND member=?)",Date.now(),current.id,oldHash,current.id),
      db(env,'DELETE FROM members WHERE id=? AND EXISTS (SELECT 1 FROM sessions WHERE hash=? AND member=?)',current.id,oldHash,current.id),
    ]);
    if(!deletion.at(-1)?.meta.changes) return reject(401,'sign_in');
    return json({deleted:true,...(project?{providerDeletion:'queued'}:{})});
  }
  return reject(404,'not_found');
}
