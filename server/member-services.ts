import { member } from './identity';
import { role, type StaffActor } from './admin-actions';
import { db, json, object, rate, reject, text, type Env } from './support';

export async function memberServices(request:Request,env:Env,path:string,staff?:StaffActor) {
  if(env.MEMBER_SERVICES!=='1') return reject(404,'not_found');
  const method=request.method, prefix=staff?'/staff/support':'/v1/support', now=Date.now();
  if(staff) role(staff,'owner','support');
  if(path===prefix+'/faq'){
    if(method==='GET'){
      return json({items:(await db(env,`SELECT id,question,answer,published FROM faq
        ${staff?'':'WHERE published=1'} ORDER BY id LIMIT 100`).all()).results});
    }
    if(staff?.role==='owner'&&method==='PUT'){
      const body=await object(request);
      const id=text(body.id,1,64);
      if(typeof body.published!=='boolean') return reject(400,'invalid_status');
      await db(env,`INSERT INTO faq VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET
        question=excluded.question,answer=excluded.answer,published=excluded.published`,
        id,text(body.question,1,160),text(body.answer,1,5000),Number(body.published)).run();
      return json({id});
    }
    return reject(404,'not_found');
  }

  const owner=staff?null:(await member(request,env,false)).id;
  if(path===prefix+'/tickets' && method==='GET'){
    const {results}=await db(env,`SELECT id,subject,created FROM support_tickets
      WHERE (? IS NULL OR member=?) ORDER BY created DESC,id DESC LIMIT 100`,owner,owner).all();
    return json({items:results});
  }
  if(path===prefix+'/tickets' && method==='POST' && owner){
    await rate(env,'support:'+owner,6);
    const input=await object(request),id=crypto.randomUUID();
    await env.DB.batch([
      db(env,'INSERT INTO support_tickets VALUES (?,?,?,?)',id,owner,text(input.subject,1,160),now),
      db(env,"INSERT INTO support_messages(ticket,actor,body,created) VALUES (?,'member',?,?)",id,text(input.body,1,5000),now),
    ]);
    return json({id},201);
  }
  const id=path.startsWith(prefix+'/tickets/')?path.slice(prefix.length+9):'';
  if(!/^[0-9a-f-]{36}$/.test(id) || !await db(env,
    'SELECT 1 FROM support_tickets WHERE id=? AND (? IS NULL OR member=?)',id,owner,owner).first()){
    return reject(404,'not_found');
  }
  if(method==='GET'){
    return json({items:(await db(env,'SELECT id,actor,body,created FROM support_messages WHERE ticket=? ORDER BY id LIMIT 100',id).all()).results});
  }
  if(method==='POST' && staff){
    await rate(env,'support-reply:'+staff.id,30);
    const body=text((await object(request)).body,1,5000);
    await env.DB.batch([
      db(env,"INSERT INTO support_messages(ticket,actor,body,created) VALUES (?,'staff',?,?)",id,body,now),
      db(env,"INSERT INTO audit(event,actor,target,at) VALUES ('support_reply',?,?,?)",staff.id,id,now),
    ]);
    return json({replied:true},201);
  }
  return reject(404,'not_found');
}
