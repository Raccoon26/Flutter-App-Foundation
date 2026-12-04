import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import {type Env,bearer,db,fixedEqual,hash,integer,json,object,rate,reject,text,token} from './support';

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
    const secret=(await object(request)).enroll;
    if(typeof secret!=='string'||secret.length!==64||!env.ADMIN_ENROLL||!await fixedEqual(secret,env.ADMIN_ENROLL)) return reject(403,'enrollment_required');
    if(await db(env,'SELECT id FROM staff_key LIMIT 1').first()) return reject(409,'already_enrolled');
    const options=await generateRegistrationOptions({
      rpName:'Foundation Admin',rpID,userName:'foundation-admin',
      userID:new TextEncoder().encode('owner'), attestationType:'none',
      authenticatorSelection:{residentKey:'preferred',userVerification:'required'},
    });
    const id=crypto.randomUUID();
    await db(env,'INSERT INTO challenges VALUES (?,?,?,?)',id,options.challenge,'enroll',Date.now()+120_000).run();
    return json({id,options});
  }
  if(path==='/staff/enroll/finish' && method==='POST'){
    const input=await object(request);
    const saved=await challenge(env,input.id,'enroll');
    const info=await verifyRegistrationResponse({
      response:input.response as RegistrationResponseJSON,
      expectedChallenge:saved.value,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true,
    }).catch(()=>null);
    if(!info?.verified||!info.registrationInfo) return reject(401,'passkey_verification_failed');
    const key=info.registrationInfo.credential;
    const inserted=await db(env,'INSERT INTO staff_key SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM staff_key) RETURNING id',
      key.id,b64(key.publicKey),key.counter).first();
    if(!inserted) return reject(409,'already_enrolled');
    return json({enrolled:true});
  }
  if(path==='/staff/login/start' && method==='POST'){
    await rate(env,'staff-start',20);
    const keys=await db(env,'SELECT id FROM staff_key').all<{id:string}>();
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
    const key=await db(env,'SELECT public_key,counter FROM staff_key WHERE id=?',response.id).first<{public_key:string,counter:number}>();
    if(!key) return reject(401,'passkey_verification_failed');
    const verified=await verifyAuthenticationResponse({response,expectedRPID:rpID,expectedOrigin:origin,expectedChallenge:saved.value,
      requireUserVerification:true,credential:{id:response.id,publicKey:binary(key.public_key),counter:key.counter},
    }).catch(()=>null);
    if(!verified?.verified) return reject(401,'passkey_verification_failed');
    const update=await db(env,'UPDATE staff_key SET counter=? WHERE id=? AND counter=? RETURNING id',verified.authenticationInfo.newCounter,response.id,key.counter).first();
    if(!update) return reject(409,'stale_counter');
    const access=token();
    await db(env,'INSERT INTO staff_session VALUES (?,?)',await hash(access),Date.now()+staffExpiry).run();
    return json({access});
  }
  const access=bearer(request);
  if(!access) return reject(401,'staff_sign_in');
  const digest=await hash(access);
  if(!await db(env,'SELECT hash FROM staff_session WHERE hash=? AND expires>?',digest,Date.now()).first()) return reject(401,'staff_sign_in');
  if(path==='/staff/session'&&method==='DELETE'){
    await db(env,'DELETE FROM staff_session WHERE hash=?',digest).run();
    return json({revoked:true});
  }
  if(path==='/staff/dashboard'&&method==='GET'){
    const members=await db(env,'SELECT id,name,status FROM members ORDER BY name LIMIT 100').all();
    const reports=env.COMMUNITY==='1'?await db(env,'SELECT id,post,reason,state FROM reports ORDER BY id DESC LIMIT 100').all():{results:[]};
    const storage=env.MEDIA?await db(env,'SELECT count(*) objects,COALESCE(sum(bytes),0) bytes FROM media').first():null;
    const audits=await db(env,'SELECT event,target,at FROM audit ORDER BY id DESC LIMIT 30').all();
    return json({members:members.results,reports:reports.results,storage,audit:audits.results});
  }
  if(path==='/staff/suspend'&&method==='POST'){
    const id=text((await object(request)).member,1,64);
    await env.DB.batch([
      db(env,"UPDATE members SET status='suspended' WHERE id=?",id),
      db(env,'DELETE FROM sessions WHERE member=?',id),
      db(env,"INSERT INTO audit(event,actor,target,at) VALUES ('member_suspended','staff',?,?)",id,Date.now()),
    ]);
    return json({suspended:true});
  }
  if(path==='/staff/hide'&&method==='POST'&&env.COMMUNITY==='1'){
    const id=integer((await object(request)).post,0,Number.MAX_SAFE_INTEGER);
    await env.DB.batch([
      db(env,'UPDATE posts SET hidden=1 WHERE id=?',id),
      db(env,"UPDATE reports SET state='resolved' WHERE post=?",id),
      db(env,"INSERT INTO audit(event,actor,target,at) VALUES ('post_hidden','staff',?,?)",String(id),Date.now()),
    ]);
    return json({hidden:true});
  }
  return reject(404,'not_found');
}

async function challenge(env:Env,id:unknown,kind:string){
  const saved=await db(env,'DELETE FROM challenges WHERE id=? AND kind=? AND expires>? RETURNING value',text(id,1,64),kind,Date.now()).first<{value:string}>();
  return saved??reject(401,'challenge_expired');
}
