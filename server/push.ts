import { postVisibility } from './community';
import { member, sessionContext } from './identity';
import { db,hash,json,object,rate,reject,text,type Env } from './support';

type PushMessage={token:string, kind:'token'|'fid', platform:'ios'|'android', notice:number, post:number};
type PushResult='sent'|'expired'|'retry'|'rejected';
export type PushSender=(message:PushMessage)=>Promise<PushResult>;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const encode=new TextEncoder();
const base64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes));
const binary=(value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));

export function fcmSender(project:string,oauth:()=>Promise<string>,send:typeof fetch=fetch):PushSender {
  if(!/^[a-z0-9-]{1,60}$/.test(project)) throw new Error('Invalid FCM project');
  return async message=>{
    const authorization=await oauth();
    if(!authorization) throw new Error('FCM requires scoped OAuth');
    const response=await send('https://fcm.googleapis.com/v1/projects/'+project+'/messages:send',{
      method:'POST',headers:{authorization:'Bearer '+authorization,'content-type':'application/json'},
      signal:AbortSignal.timeout(5000),
      body:JSON.stringify({message:{
        [message.kind]:message.token,data:{notice:String(message.notice),route:'/posts/'+message.post},
        ...(message.platform==='ios'?{apns:{headers:{'apns-push-type':'background','apns-priority':'5'},
          payload:{aps:{'content-available':1}}}}:{}),
      }}),
    });
    if(response.ok) return 'sent';
    const {error}=await response.json().catch(()=>({})) as {error?:{details?:{errorCode?:string}[]}};
    if(error?.details?.some(detail=>detail.errorCode==='UNREGISTERED')) return 'expired';
    return response.status===429||response.status>=500?'retry':'rejected';
  };
}

async function pushKey(env:Env) {
  if(env.PUSH!=='1'||!env.PUSH_STORAGE_KEY||!/^[0-9a-f]{64}$/.test(env.PUSH_STORAGE_KEY)) return reject(404,'not_found');
  const bytes=Uint8Array.from(env.PUSH_STORAGE_KEY.match(/../g)!,c=>parseInt(c,16));
  return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
}

export async function pushDevice(request:Request,env:Env,path:string) {
  const key=await pushKey(env);
  const {id:owner}=await member(request,env);
  const id=path.split('/').at(-1)!;
  if(!uuid.test(id)) return reject(404,'not_found');
  if(request.method==='DELETE'){
    await db(env,'DELETE FROM push_devices WHERE id=? AND member=?',id,owner).run();
    return json({removed:true});
  }
  if(request.method!=='PUT') return reject(404,'not_found');
  const session=await sessionContext(request,env,owner);
  const expected=request.headers.get('x-foundation-session');
  if(expected!==null&&expected!==session.id) return reject(409,'push_session_changed');
  await rate(env,'push:'+owner,15);
  const {token,platform,kind='token'}=await object(request);
  if(kind!=='token'&&kind!=='fid') return reject(400,'invalid_push_target');
  if(platform!=='ios'&&platform!=='android') return reject(400,'invalid_platform');
  const value=text(token,20,2048);
  if(kind==='fid'&&!/^[A-Za-z0-9_-]{22}$/.test(value)) return reject(400,'invalid_push_installation');
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode.encode(id+':'+owner)},key,encode.encode(value));
  const box=base64(iv)+'.'+base64(new Uint8Array(encrypted)),digest=await hash(value);
  const now=Date.now();
  try {
    const [,changed]=await env.DB.batch([
      db(env,`DELETE FROM push_devices WHERE (id=? OR token_hash=?) AND NOT EXISTS(
        SELECT 1 FROM push_device_sessions WHERE device=push_devices.id)`,id,digest),
      db(env,`INSERT INTO push_devices
        SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM session_context WHERE id=?)
        AND ((SELECT count(*) FROM push_devices WHERE member=? AND expires>?)<10
        OR EXISTS(SELECT 1 FROM push_devices WHERE id=? AND member=?))
        ON CONFLICT(id) DO UPDATE SET token_hash=excluded.token_hash,token_box=excluded.token_box,
        platform=excluded.platform,expires=excluded.expires WHERE push_devices.member=excluded.member`,
        id,owner,digest,box,platform,now+30*86400000,session.id,owner,now,id,owner),
      db(env,`INSERT INTO push_device_sessions SELECT ?,?,? WHERE changes()=1
        ON CONFLICT(device) DO UPDATE SET session=excluded.session,target_kind=excluded.target_kind`,id,session.id,kind),
    ]);
    if(!changed.meta.changes) return reject(409,'push_device_conflict');
  } catch {
    return reject(409,'push_device_conflict');
  }
  return json({registered:true});
}

export async function deliverPush(env:Env,sender:PushSender,now=Date.now()) {
  const key=await pushKey(env);
  const lease=crypto.randomUUID();
  const {results}=await db(env,`UPDATE push_outbox SET lease=?,lease_until=?,attempts=attempts+1
    WHERE (notice,device) IN (SELECT notice,device FROM push_outbox
    WHERE done=0 AND attempts<5 AND available<=? AND lease_until<=? ORDER BY available,notice LIMIT 10)
    RETURNING notice,device,attempts`,lease,now+120000,now,now).all<{notice:number,device:string,attempts:number}>();
  for(const ticket of results){
    const target=await db(env,`SELECT d.member,d.token_box,d.token_hash,d.platform,ps.target_kind,p.id post FROM push_devices d
      JOIN push_device_sessions ps ON d.id=ps.device
      JOIN session_context pc ON pc.id=ps.session JOIN sessions s ON s.hash=pc.hash
      JOIN members r ON r.id=d.member JOIN notifications n ON n.member=d.member
      JOIN posts p ON p.id=n.post JOIN members m ON m.id=p.member
      WHERE d.id=? AND n.id=? AND d.expires>? AND s.expires>? AND r.status='active'
      AND COALESCE((SELECT enabled FROM notification_settings WHERE member=d.member),1)=1
      AND ${postVisibility('d.member')}`,
      ticket.device,ticket.notice,now,now).first<{member:string,token_box:string,token_hash:string,platform:'ios'|'android',target_kind:'fid'|'token',post:number}>();
    let outcome:PushResult='rejected';
    if(target){
      try{
        const [iv,encrypted]=target.token_box.split('.').map(binary);
        const token=new TextDecoder().decode(await crypto.subtle.decrypt({
          name:'AES-GCM',iv,additionalData:encode.encode(ticket.device+':'+target.member),
        },key,encrypted));
        outcome=await sender({token,kind:target.target_kind,platform:target.platform,notice:ticket.notice,post:target.post});
      }catch{
        outcome='retry';
      }
    }
    if(outcome==='expired' && target){
      await db(env,'DELETE FROM push_devices WHERE id=? AND token_hash=?',ticket.device,target.token_hash).run();
    }
    await db(env,`UPDATE push_outbox SET done=?,lease=NULL,lease_until=0,available=?
      WHERE notice=? AND device=? AND lease=?`,outcome==='retry'&&ticket.attempts<5?0:1,
      now+60000*2**(ticket.attempts-1),ticket.notice,ticket.device,lease).run();
  }
  await env.DB.batch([
    db(env,`DELETE FROM push_devices WHERE expires<=? OR NOT EXISTS(
      SELECT 1 FROM push_device_sessions WHERE device=push_devices.id)`,now),
    db(env,'DELETE FROM push_outbox WHERE done=1 AND available<?',now-30*86400000),
  ]);
  return results.length;
}
