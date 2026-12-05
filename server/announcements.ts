import {role,recent,type StaffActor} from './admin-actions';
import {member} from './identity';
import {db,json,object,reject,text,type Env} from './support';

export async function announcements(request:Request,env:Env,path:string,actor?:StaffActor){
  if(env.ANNOUNCEMENTS!=='1') return reject(404,'not_found');
  const now=Date.now(),method=request.method;
  const root=actor?'/staff/announcements':'/v1/announcements';
  if(!actor){
    await member(request,env);
    if(path!==root||method!=='GET') return reject(404,'not_found');
    const {results}=await db(env,`SELECT id,title,body,publish_at FROM announcements
      WHERE state='published' AND publish_at<=? ORDER BY publish_at DESC,id DESC LIMIT 50`,now).all();
    return json({items:results});
  }
  if(path===root && method==='GET'){
    role(actor,'owner','moderator');
    const {results}=await db(env,`SELECT id,title,body,state,publish_at,revision FROM announcements
      ORDER BY created DESC,id DESC LIMIT 50`).all();
    return json({items:results});
  }
  role(actor,'owner');
  recent(actor);
  if(path===root&&method==='POST'){
    const input=await object(request),id=crypto.randomUUID();
    await env.DB.batch([
      db(env,"INSERT INTO announcements VALUES (?,?,?,'draft',0,?,0)",id,text(input.title,1,160),text(input.body,1,5000),now),
      db(env,"INSERT INTO audit(event,actor,target,at) VALUES ('announcement_created',?,?,?)",actor.id,id,now),
    ]);
    return json({id,revision:0},201);
  }
  const target=/^\/staff\/announcements\/([0-9a-f-]{36})$/.exec(path);
  if(!target||method!=='PUT') return reject(404,'not_found');
  const id=target[1],input=await object(request);
  const state=input.state;
  if(state!=='draft'&&state!=='published'&&state!=='withdrawn') return reject(400,'invalid_state');
  const revision=input.revision;
  if(typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<0) return reject(400,'invalid_revision');
  const requested=input.publishAt??now;
  if(typeof requested!=='number'||!Number.isSafeInteger(requested)||requested<0||requested>now+366*86400000){
    return reject(400,'invalid_publish_time');
  }
  const [result]=await env.DB.batch([
    db(env,`UPDATE announcements SET title=?,body=?,state=?,publish_at=?,revision=revision+1
      WHERE id=? AND revision=?`,text(input.title,1,160),text(input.body,1,5000),state,state==='published'?requested:0,id,revision),
    db(env,'INSERT INTO audit(event,actor,target,at) SELECT ?,?,?,? WHERE changes()=1','announcement_'+state,actor.id,id,now),
  ]);
  if(result.meta.changes!==1) return reject(409,'stale_announcement');
  return json({id,revision:revision+1});
}
