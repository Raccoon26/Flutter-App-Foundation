import {db,json,object,reject,type Env} from './support';
import {role,type StaffActor} from './admin-actions';

const metrics=['worker_requests','d1_read_rows','d1_written_rows','r2_bytes',
  'r2_class_a','r2_class_b','media_requests','community_writes'] as const;

function day(value:unknown){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)) return reject(400,'invalid_day');
  const date=new Date(value+'T00:00:00Z');
  if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==value) return reject(400,'invalid_day');
  return value;
}

function usage(value:unknown){
  if(value===null||typeof value!=='object'||Array.isArray(value)) return reject(503,'invalid_provider_usage');
  const counts=value as Record<string,unknown>;
  if(!Object.keys(counts).length||Object.keys(counts).length>metrics.length) return reject(503,'invalid_provider_usage');
  for(const [metric,count] of Object.entries(counts)){
    if(!metrics.some(key=>key===metric)||typeof count!=='number'||!Number.isSafeInteger(count)||count<0) {
      return reject(503,'invalid_provider_usage');
    }
  }
  return counts as Record<string,number>;
}

export async function importProviderUsage(env:Env,period:string,actor?:string){
  if(!env.COST_PROVIDER||!env.COST_PROVIDER_NAME||!env.COST_USAGE_SCOPE||
    !/^[a-z0-9-]{1,32}$/.test(env.COST_PROVIDER_NAME)) return reject(404,'provider_usage_unavailable');
  const value=day(period);
  const provider=env.COST_PROVIDER_NAME,scope=env.COST_USAGE_SCOPE;
  const query=new URLSearchParams({day:value,scope});
  const response=await env.COST_PROVIDER.fetch('https://provider-usage.internal/daily?'+query,{
    signal:AbortSignal.timeout(4000),
  });
  if(!response.ok) return reject(503,'provider_usage_unavailable');
  const content=(await object(new Request('https://provider-usage.internal/result',{method:'POST',body:response.body})));
  if(content.day!==value||content.provider!==provider||content.scope!==scope) return reject(503,'invalid_provider_usage');
  const counts=usage(content.usage),now=Date.now();
  await env.DB.batch([
    db(env,`INSERT INTO provider_usage_daily VALUES (?,?,?,?)
      ON CONFLICT(provider,day) DO UPDATE SET captured=excluded.captured,payload=excluded.payload
      WHERE provider_usage_daily.captured<=excluded.captured`,provider,value,now,JSON.stringify({scope,counts})),
    db(env,"INSERT INTO audit(event,actor,target,at) VALUES ('provider_usage_imported',?,?,?)",actor??'system',provider+':'+value,now),
  ]);
  return {provider,day:value,captured:now};
}

export async function costReconciliation(request:Request,env:Env,actor:StaffActor){
  if(env.COST_CONTROL!=='1') return reject(404,'not_found');
  if(request.method==='POST'){
    role(actor,'owner');
    return json(await importProviderUsage(env,day((await object(request)).day),actor.id));
  }
  role(actor,'owner','approver','viewer');
  if(request.method!=='GET') return reject(404,'not_found');
  const requested=day(new URL(request.url).searchParams.get('day')??new Date().toISOString().slice(0,10));
  const provider=env.COST_PROVIDER_NAME;
  const observation=provider?await db(env,'SELECT captured,payload FROM provider_usage_daily WHERE provider=? AND day=?',
    provider,requested).first<{captured:number,payload:string}>():null;
  const payload=observation?JSON.parse(observation.payload) as {scope:string,counts:Record<string,number>}:null;
  const {results}=await db(env,'SELECT kind,total FROM daily_usage WHERE day=?',requested).all<{kind:string,total:number}>();
  const local=Object.fromEntries(results.map(row=>[row.kind,row.total]));
  const reported=payload?.scope===env.COST_USAGE_SCOPE?payload?.counts??{}:{};
  return json({day:requested,provider:provider??null,captured:observation?.captured??null,
    meters:metrics.map(metric=>({metric,local:local[metric]??null,provider:reported[metric]??null,
      delta:reported[metric]===undefined||local[metric]===undefined?null:reported[metric]-local[metric]})),
  });
}
