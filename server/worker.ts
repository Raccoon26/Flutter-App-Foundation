import {community} from './community';
import {identity} from './identity';
import {admin} from './staff';
import {type Env,db,HttpError,json,reject} from './support';

async function sweep(env:Env) {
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
    const url=new URL(request.url), path=url.pathname;
    try {
      if(path==='/v1/ready' && request.method==='GET') return json({status:'ready'});
      if(path.startsWith('/staff/')) return await admin(request,env,path);
      if(path.startsWith('/v1/session')||path==='/v1/me'){
        const result=await identity(request,env,path);
        if(path==='/v1/me'&&request.method==='DELETE') ctx.waitUntil(sweep(env).catch(reportFailure));
        return result;
      }
      if(path.startsWith('/v1/')) return await community(request,env,url);
      return reject(404,'not_found');
    } catch(error) {
      if(error instanceof HttpError) return json({error:{code:error.code}},error.status);
      reportFailure();
      return json({error:{code:'unavailable'}},503);
    }
  },
  async scheduled(_controller:ScheduledController,env:Env){await sweep(env);},
};

function reportFailure(){console.error(JSON.stringify({event:'foundation_operation_failed'}));}
