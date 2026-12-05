import {db,object,json,reject,text,hash,token,type Env} from './support';

export type StaffActor={id:string,role:string,authenticated:number};

export function role(actor:StaffActor,...allowed:string[]) {
  if(!allowed.includes(actor.role)) return reject(403,'staff_forbidden');
}

export function recent(actor:StaffActor){
  if(Date.now()-actor.authenticated>300000) return reject(403,'staff_recent_passkey_required');
}

export async function adminActions(request:Request,env:Env,path:string,actor:StaffActor) {
  const method=request.method,now=Date.now();
  if(path==='/staff/invitations' && method==='POST'){
    role(actor,'owner');
    recent(actor);
    const requested=(await object(request)).role;
    if(requested!=='approver'&&requested!=='moderator'&&requested!=='support'&&requested!=='viewer') {
      return reject(400,'invalid_role');
    }
    const invite=token(),expires=now+600000;
    await db(env,'INSERT INTO staff_invites VALUES (?,?,?,?)',await hash(invite),requested,expires,actor.id).run();
    return json({invite,expires},201);
  }

  if(path==='/staff/approvals' && method==='GET'){
    role(actor,'owner','approver');
    const {results}=await db(env,`SELECT id,action,target,requested_by,expires FROM staff_approvals
      WHERE applied IS NULL AND expires>? ORDER BY expires LIMIT 50`,now).all();
    return json({items:results,actor:actor.id});
  }
  if(path==='/staff/approvals' && method==='POST'){
    role(actor,'owner');
    recent(actor);
    const {action,target}=await object(request);
    const value=text(target,1,64);
    if(action==='restore_member'){
      if(!await db(env,"SELECT 1 FROM members WHERE id=? AND status='suspended'",value).first()) return reject(404,'not_found');
    } else if(action==='revoke_media' && env.PROTECTED_MEDIA==='1'){
      if(!await db(env,'SELECT 1 FROM protected_assets WHERE id=? AND revoked=0',value).first()) return reject(404,'not_found');
    } else if(action!=='emergency_mode'||!['normal','restricted'].includes(value)){
      return reject(400,'invalid_action');
    }
    const id=crypto.randomUUID();
    await env.DB.batch([
      db(env,'INSERT INTO staff_approvals(id,action,target,requested_by,expires) VALUES (?,?,?,?,?)',id,action,value,actor.id,now+900000),
      db(env,"INSERT INTO audit(event,actor,target,at) VALUES ('approval_requested',?,?,?)",actor.id,id,now),
    ]);
    return json({id},201);
  }
  const approval=/^\/staff\/approvals\/([a-f0-9-]{36})$/.exec(path);
  if(approval && method==='POST'){
    role(actor,'owner','approver');
    recent(actor);
    const id=approval[1];
    const pending=await db(env,`SELECT action,target,requested_by FROM staff_approvals
      WHERE id=? AND expires>? AND applied IS NULL`,id,now).first<{action:string,target:string,requested_by:string}>();
    if(!pending) return reject(404,'not_found');
    if(pending.requested_by===actor.id) return reject(403,'independent_approval_required');
    const effect=pending.action==='restore_member'
      ? db(env,"UPDATE members SET status='active' WHERE id=? AND status='suspended' AND changes()=1",pending.target)
      : pending.action==='revoke_media' && env.PROTECTED_MEDIA==='1'
        ? db(env,'UPDATE protected_assets SET revoked=1 WHERE id=? AND revoked=0 AND changes()=1',pending.target)
        : pending.action==='emergency_mode'
          ? db(env,"INSERT INTO operation_settings SELECT 'mode',? WHERE changes()=1 ON CONFLICT(name) DO UPDATE SET value=excluded.value",pending.target)
          : reject(409,'action_unavailable');
    const [confirmed]=await env.DB.batch([
      db(env,`UPDATE staff_approvals SET approved_by=?,applied=? WHERE id=? AND requested_by<>?
        AND expires>? AND applied IS NULL`,actor.id,now,id,actor.id,now),
      effect,
      db(env,`INSERT INTO audit(event,actor,target,at) SELECT ?,?,?,? FROM staff_approvals
        WHERE id=? AND applied=? AND approved_by=?`,pending.action,actor.id,pending.target,now,id,now,actor.id),
    ]);
    if(!confirmed.meta.changes) return reject(409,'approval_closed');
    return json({applied:true});
  }
  return reject(404,'not_found');
}
