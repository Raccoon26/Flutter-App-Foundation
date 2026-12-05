import { db,integer,reject,type Env } from './support';

export async function costGate(request:Request,env:Env,path:string) {
  if(env.COST_CONTROL!=='1') return;
  // Identity, support, moderation, and reads of rights metadata stay available.
  const media=request.method==='GET' && (/^\/v1\/media\//.test(path)||/^\/v1\/protected\/.*\/bytes$/.test(path));
  const communityWrite=env.COMMUNITY==='1' && !['GET','DELETE'].includes(request.method)
    && /^\/v1\/posts(?:\/?\d*(?:\/(?:comments|like|photos)(?:\/\d+)?)?)$/.test(path);
  if(!media&&!communityWrite) return;
  const day=new Date().toISOString().slice(0,10);
  const kind=media?'media_requests':'community_writes';
  const limit=integer(media?env.DAILY_MEDIA_REQUESTS:env.DAILY_COMMUNITY_WRITES,10000,100000000);
  const counted=await db(env,`INSERT INTO daily_usage SELECT ?,?,1 WHERE COALESCE(
    (SELECT value FROM operation_settings WHERE name='mode'),'normal')='normal'
    ON CONFLICT(day,kind) DO UPDATE SET total=total+1 WHERE total<? RETURNING total`,
    day,kind,limit).first();
  if(!counted) return reject(503,'cost_limited');
}

export async function costDashboard(env:Env) {
  if(env.COST_CONTROL!=='1') return null;
  const day=new Date().toISOString().slice(0,10);
  const {results}=await db(env,'SELECT kind,total FROM daily_usage WHERE day=?',day).all<{kind:string,total:number}>();
  const mode=await db(env,"SELECT value FROM operation_settings WHERE name='mode'").first<{value:string}>();
  const limits={
    media_requests:integer(env.DAILY_MEDIA_REQUESTS,10000,100000000),
    community_writes:integer(env.DAILY_COMMUNITY_WRITES,10000,100000000),
  };
  return {day,mode:mode?.value??'normal',usage:Object.entries(limits).map(([kind,limit])=>{
    const total=results.find(entry=>entry.kind===kind)?.total??0;
    return {kind,total,limit,warning:total>=limit*0.8};
  })};
}
