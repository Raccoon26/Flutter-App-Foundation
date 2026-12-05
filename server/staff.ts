import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import {type Env,bearer,db,fixedEqual,hash,integer,json,object,rate,reject,text,token} from './support';

import {adminActions,recent,role,type StaffActor} from './admin-actions';

import {deleteProviderAccounts} from './provider-deletion';
import {memberServices} from './member-services';
import {announcements} from './announcements';
import {moderation} from './moderation';
import {costReconciliation} from './cost-reconciliation';
import {costDashboard} from './cost';

const b64=(value:Uint8Array)=>btoa(String.fromCharCode(...value));
const binary=(value:string)=>Uint8Array.from(atob(value), c=>c.charCodeAt(0));
const staffExpiry=15*60*1000;

export async function admin(request:Request,env:Env,path:string) {
  if(env.ADMIN!=='1'||!env.ADMIN_ORIGIN||!env.ADMIN_RP_ID) return reject(404,'not_found');
  const origin=env.ADMIN_ORIGIN, rpID=env.ADMIN_RP_ID;
  const method=request.method;
  if(method!=='GET'&&request.headers.get('origin')!==origin) return reject(403,'invalid_origin');
  if(path==='/staff/enroll/start' && method==='POST'){
    await rate(env,'staff-start',20);
    const {enroll,invite}=await object(request);
    let kind='enroll', identity='owner';
    if(typeof invite==='string' && /^[0-9a-f]{64}$/.test(invite)){
      const digest=await hash(invite);
      if(!await db(env,'SELECT 1 FROM staff_invites WHERE hash=? AND expires>?',digest,Date.now()).first()) return reject(403,'invite_required');
      kind='invite:'+digest;
      identity=crypto.randomUUID();
    }else{
      if(typeof enroll!=='string'||enroll.length!==64||!env.ADMIN_ENROLL||!await fixedEqual(enroll,env.ADMIN_ENROLL)) return reject(403,'enrollment_required');
      if(await db(env,'SELECT id FROM staff_key LIMIT 1').first()) return reject(409,'already_enrolled');
    }
    const options=await generateRegistrationOptions({
      rpName:'Foundation Admin',rpID,userName:'foundation-'+identity,
      userID:new TextEncoder().encode(identity), attestationType:'none',
      authenticatorSelection:{residentKey:'preferred',userVerification:'required'},
    });
    const id=crypto.randomUUID();
    await db(env,'INSERT INTO challenges VALUES (?,?,?,?)',id,options.challenge,kind,Date.now()+120_000).run();
    return json({id,options});
  }
  if(path==='/staff/enroll/finish' && method==='POST'){
    const input=await object(request);
    const saved=await db(env,`DELETE FROM challenges WHERE id=? AND expires>?
      AND (kind='enroll' OR kind LIKE 'invite:%') RETURNING value,kind`,
      text(input.id,1,64),Date.now()).first<{value:string,kind:string}>();
    if(!saved) return reject(401,'challenge_expired');
    const info=await verifyRegistrationResponse({
      response:input.response as RegistrationResponseJSON,
      expectedChallenge:saved.value,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true,
    }).catch(()=>null);
    if(!info?.verified||!info.registrationInfo) return reject(401,'passkey_verification_failed');
    const key=info.registrationInfo.credential;
    if(saved.kind==='enroll'){
      const [inserted]=await env.DB.batch([
        db(env,'INSERT INTO staff_key SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM staff_key)',key.id,b64(key.publicKey),key.counter),
        db(env,"INSERT INTO staff_accounts(id,credential,role) SELECT ?,?,'owner' WHERE changes()=1",crypto.randomUUID(),key.id),
      ]);
      if(!inserted.meta.changes) return reject(409,'already_enrolled');
    }else{
      const digest=saved.kind.slice('invite:'.length),now=Date.now();
      const [inserted]=await env.DB.batch([
        db(env,'INSERT INTO staff_key SELECT ?,?,? FROM staff_invites WHERE hash=? AND expires>?',key.id,b64(key.publicKey),key.counter,digest,now),
        db(env,'INSERT INTO staff_accounts(id,credential,role) SELECT ?,?,role FROM staff_invites WHERE hash=? AND changes()=1',crypto.randomUUID(),key.id,digest),
        db(env,'DELETE FROM staff_invites WHERE hash=? AND changes()=1',digest),
      ]);
      if(!inserted.meta.changes) return reject(403,'invite_required');
    }
    return json({enrolled:true});
  }
  if(path==='/staff/login/start' && method==='POST'){
    await rate(env,'staff-start',20);
    const keys=await db(env,'SELECT credential id FROM staff_accounts WHERE active=1 LIMIT 100').all<{id:string}>();
    if(keys.results.length===0) return reject(404,'staff_unavailable');
    const options=await generateAuthenticationOptions({rpID,allowCredentials:keys.results,userVerification:'required'});
    const id=crypto.randomUUID();
    await db(env,'INSERT INTO challenges VALUES (?,?,?,?)',id,options.challenge,'login',Date.now()+120_000).run();
    return json({id,options});
  }
  if(path==='/staff/login/finish' && method==='POST'){
    const input=await object(request);
    const saved=await challenge(env,input.id,'login');
    const response=input.response as AuthenticationResponseJSON;
    if(!response||typeof response.id!=='string') return reject(400,'invalid_passkey');
    const key=await db(env,`SELECT k.public_key,k.counter,a.id actor FROM staff_key k JOIN staff_accounts a
      ON k.id=a.credential WHERE k.id=? AND a.active=1`,response.id).first<{public_key:string,counter:number,actor:string}>();
    if(!key) return reject(401,'passkey_verification_failed');
    const verified=await verifyAuthenticationResponse({response,expectedRPID:rpID,expectedOrigin:origin,expectedChallenge:saved.value,
      requireUserVerification:true,credential:{id:response.id,publicKey:binary(key.public_key),counter:key.counter},
    }).catch(()=>null);
    if(!verified?.verified) return reject(401,'passkey_verification_failed');
    const update=await db(env,'UPDATE staff_key SET counter=? WHERE id=? AND counter=? RETURNING id',verified.authenticationInfo.newCounter,response.id,key.counter).first();
    if(!update) return reject(409,'stale_counter');
    const access=token();
    const digest=await hash(access), now=Date.now();
    await env.DB.batch([
      db(env,'INSERT INTO staff_session VALUES (?,?)',digest,now+staffExpiry),
      db(env,'INSERT INTO staff_session_actor VALUES (?,?,?)',digest,key.actor,now),
    ]);
    return json({access});
  }
  const access=bearer(request);
  if(!access) return reject(401,'staff_sign_in');
  const digest=await hash(access);
  const actor=await db(env,`SELECT a.id,a.role,s.authenticated FROM staff_session_actor s
    JOIN staff_session t ON s.hash=t.hash JOIN staff_accounts a ON a.id=s.actor
    WHERE s.hash=? AND t.expires>? AND a.active=1`,digest,Date.now()).first<StaffActor>();
  if(!actor) return reject(401,'staff_sign_in');
  if(path==='/staff/session'&&method==='DELETE'){
    await db(env,'DELETE FROM staff_session WHERE hash=?',digest).run();
    return json({revoked:true});
  }
  if(path==='/staff/dashboard'&&method==='GET'){
    const q=(new URL(request.url).searchParams.get('q')??'').slice(0,100).normalize('NFC');
    const members=['owner','moderator','support'].includes(actor.role)
      ? await db(env,'SELECT id,name,status FROM members WHERE instr(lower(name),lower(?))>0 ORDER BY name LIMIT 100',q).all()
      : {results:[]};
    const reports=env.COMMUNITY==='1'&&['owner','moderator'].includes(actor.role)?await db(env,'SELECT id,post,reason,state FROM reports ORDER BY id DESC LIMIT 100').all():{results:[]};
    const storage=env.MEDIA?await db(env,'SELECT count(*) objects,COALESCE(sum(bytes),0) bytes FROM media').first():null;
    const audits=['owner','approver'].includes(actor.role)
      ? await db(env,'SELECT event,target,at FROM audit ORDER BY id DESC LIMIT 30').all() : {results:[]};
    return json({members:members.results,reports:reports.results,storage,audit:audits.results,role:actor.role,cost:await costDashboard(env), capabilities:{
      announcements:env.ANNOUNCEMENTS==='1', moderation:env.COMMUNITY==='1',
      support:env.MEMBER_SERVICES==='1',
      providerDeletion:!!env.FIREBASE_PROJECT||!!env.FIREBASE_EMULATOR,
    }});
  }
  if(path==='/staff/suspend'&&method==='POST'){
    role(actor,'owner','moderator');
    const id=text((await object(request)).member,1,64);
    await env.DB.batch([
      db(env,"UPDATE members SET status='suspended' WHERE id=?",id),
      db(env,'DELETE FROM sessions WHERE member=?',id),
      db(env,"INSERT INTO audit(event,actor,target,at) VALUES ('member_suspended',?,?,?)",actor.id,id,Date.now()),
    ]);
    return json({suspended:true});
  }
  if(path==='/staff/hide'&&method==='POST'&&env.COMMUNITY==='1'){
    role(actor,'owner','moderator');
    const id=integer((await object(request)).post,0,Number.MAX_SAFE_INTEGER);
    await env.DB.batch([
      db(env,'UPDATE posts SET hidden=1 WHERE id=?',id),
      db(env,"UPDATE reports SET state='resolved' WHERE post=?",id),
      db(env,"INSERT INTO audit(event,actor,target,at) VALUES ('post_hidden',?,?,?)",actor.id,String(id),Date.now()),
    ]);
    return json({hidden:true});
  }
  if(path==='/staff/announcements'||path.startsWith('/staff/announcements/')) return announcements(request,env,path,actor);
  if(path==='/staff/provider-deletions/retry'&&method==='POST'){
    role(actor,'owner');
    recent(actor);
    await deleteProviderAccounts(env);
    return json({processed:true});
  }
  if(path==='/staff/provider-deletions'&&method==='GET'){
    role(actor,'owner');
    return json(await db(env,`SELECT count(*) pending,
      COALESCE(sum(CASE WHEN attempts>0 THEN 1 ELSE 0 END),0) retrying FROM provider_deletions`).first());
  }
  if(path==='/staff/cost/reconciliation') return costReconciliation(request,env,actor);
  if(path==='/staff/moderation') return moderation(request,env,path,actor);
  if(path.startsWith('/staff/support/')) return memberServices(request,env,path,actor);
  return adminActions(request,env,path,actor);
}

async function challenge(env:Env,id:unknown,kind:string){
  const saved=await db(env,'DELETE FROM challenges WHERE id=? AND kind=? AND expires>? RETURNING value',text(id,1,64),kind,Date.now()).first<{value:string}>();
  return saved??reject(401,'challenge_expired');
}
