import {announcements} from './announcements';
import {community} from './community';
import {identity} from './identity';
import {deleteProviderAccounts} from './provider-deletion';
import {protectedMedia} from './protected';
import {deliverPush,fcmSender,pushDevice} from './push';
import {memberServices} from './member-services';
import {importProviderUsage} from './cost-reconciliation';
import {admin} from './staff';
import {type Env,db,HttpError,json,reject} from './support';

async function sweep(env:Env) {
  const lease=crypto.randomUUID(),now=Date.now();
  if(!await db(env,`INSERT INTO job_leases VALUES ('sweep',?,?) ON CONFLICT(name)
    DO UPDATE SET token=excluded.token,expires=excluded.expires WHERE job_leases.expires<? RETURNING token`,
    lease,now+120000,now).first()) return;
  try{
    await sweepOnce(env);
  }finally{
    await db(env,"DELETE FROM job_leases WHERE name='sweep' AND token=?",lease).run();
  }
}

async function sweepOnce(env:Env) {
  await env.DB.batch([
    db(env,'DELETE FROM rate WHERE window<?',Math.floor(Date.now()/60000)-15),
    db(env,'DELETE FROM sessions WHERE expires<?',Date.now()),
    ...(env.MEDIA ? [
      db(env,"INSERT OR IGNORE INTO outbox SELECT id,'delete_media',id FROM media WHERE state='reserved' AND created<?",Date.now()-900000),
      db(env,"DELETE FROM media WHERE state='reserved' AND created<?",Date.now()-900000),
    ] : []),
  ]);
  if(!env.MEDIA) return;
  const {results}=await db(env,"SELECT id,payload FROM outbox WHERE kind='delete_media' LIMIT 30").all<{id:string,payload:string}>();
  for(const row of results){
    await env.MEDIA.delete(row.payload);
    await db(env,'DELETE FROM outbox WHERE id=?',row.id).run();
  }
}

export default {
  async fetch(request:Request,env:Env,ctx:ExecutionContext):Promise<Response>{
    const url=new URL(request.url), path=url.pathname, requestId=crypto.randomUUID();
    try {
      if(path==='/v1/ready' && request.method==='GET') return json({status:'ready'});
      if(path.startsWith('/staff/')) return await admin(request,env,path);
      if(path.startsWith('/v1/session')||(path==='/v1/me'||path.startsWith('/v1/me/terms'))){
        const result=await identity(request,env,path);
        if(path==='/v1/me'&&request.method==='DELETE') ctx.waitUntil(Promise.all([sweep(env),deleteProviderAccounts(env)]).catch(reportFailure));
        return result;
      }
      if(path==='/v1/announcements') return await announcements(request,env,path);
      if(path.startsWith('/v1/support/')) return await memberServices(request,env,path);
      if(path.startsWith('/v1/push/devices/')) return await pushDevice(request,env,path);
      if(path.startsWith('/v1/protected/')) return await protectedMedia(request,env,path);
      if(path.startsWith('/v1/')) return await community(request,env,url);
      return reject(404,'not_found');
    } catch(error) {
      if(error instanceof HttpError) return json({error:{code:error.code,requestId}},error.status,{'x-request-id':requestId,...(error.status===429?{'retry-after':'60'}:{})});
      reportFailure();
      return json({error:{code:'unavailable',requestId}},503,{'x-request-id':requestId,'retry-after':'2'});
    }
  },
  async scheduled(controller:ScheduledController,env:Env){
    if(env.COST_CONTROL==='1'&&env.COST_RECONCILE_DAILY==='1'&&env.COST_PROVIDER){
      const day=new Date(controller.scheduledTime-86400000).toISOString().slice(0,10);
      const imported=await db(env,'SELECT 1 FROM provider_usage_daily WHERE provider=? AND day=?',
        env.COST_PROVIDER_NAME??'',day).first();
      if(!imported) await importProviderUsage(env,day).catch(reportFailure);
    }
    await Promise.all([sweep(env),deleteProviderAccounts(env)]);
    if(env.DEV_MODE==='local' && env.PUSH_TEST==='1'){
      await deliverPush(env,fcmSender('fixture',async()=>'fixture-oauth'));
    }else if(env.PUSH==='1' && env.FCM_PROJECT && env.FCM_TOKEN_PROVIDER && env.DEV_MODE!=='local'){
      const provider=env.FCM_TOKEN_PROVIDER;
      await deliverPush(env,fcmSender(env.FCM_PROJECT,async()=>{
        const response=await provider.fetch('https://fcm-token.internal/token',{signal:AbortSignal.timeout(4000)});
        if(!response.ok) throw new Error('FCM credentials unavailable');
        const token=(await response.json() as {accessToken?:unknown}).accessToken;
        if(typeof token!=='string'||!token||token.length>8192) throw new Error('Invalid FCM credential');
        return token;
      }));
    }
  },
};

function reportFailure(){console.error(JSON.stringify({event:'foundation_operation_failed'}));}
