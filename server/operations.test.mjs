import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import test from 'node:test';
import { runtime } from '../tools/runtime.mjs';

const origin='http://localhost:8790';
const hash=value=>createHash('sha256').update(value).digest('hex');

async function setup(t,options={}){
  const mf=await runtime(options);
  t.after(()=>mf.dispose());
  const db=await mf.getD1Database('DB');
  const request=(path,method='GET',access,body,headers={})=>mf.dispatchFetch(origin+path,{
    method,headers:{origin,...(access?{authorization:'Bearer '+access}:{}),...headers},
    ...(body?{body:JSON.stringify(body)}:{}),
  });
  const signIn=async name=>{
    const result=await request('/v1/session/synthetic','POST',null,{email:name+'@example.invalid'});
    assert.equal(result.status,201);
    return result.json();
  };
  return {mf,db,request,signIn};
}

test('boards, optimistic revisions, Japanese search and actor-specific visibility',async t=>{
  const {request,signIn}=await setup(t,{bindings:{COMMUNITY_BOARDS:'general,sky'}});
  const a=await signIn('actor'), b=await signIn('reader');
  const message={body:'星空で望遠鏡を使う',tags:['観測'],board:'sky'};
  const key={'idempotency-key':'board-request'};
  const posted=await request('/v1/posts','POST',a.access,message,key);
  assert.equal(posted.status,201);
  const {id}=await posted.json(),path='/v1/posts/'+id;
  assert.equal((await request('/v1/posts?board=sky&q=%E6%9C%9B%E9%81%A0%E9%8F%A1','GET',b.access).then(r=>r.json())).items.length,1);
  assert.equal((await request(path,'PATCH',a.access,{body:'星空を観察'},{'if-match':'"0"'})).status,200);
  assert.equal((await request(path,'PATCH',a.access,{body:'stale'},{'if-match':'"0"'})).status,412);
  assert.equal((await request('/v1/posts','POST',a.access,message,key).then(r=>r.json())).id,id);
  assert.equal((await request(path+'/hide','PUT',b.access)).status,200);
  assert.equal((await request(path,'GET',b.access)).status,404);
  assert.equal((await request(path,'GET',a.access)).status,200);
  assert.equal((await request(path+'/hide','DELETE',b.access)).status,200);
  const comment=await request(path+'/comments','POST',b.access,{body:'Question'}).then(r=>r.json());
  assert.equal((await request(path+'/comments/'+comment.id,'PATCH',a.access,{body:'Denied'})).status,404);
  assert.equal((await request(path+'/comments/'+comment.id,'DELETE',b.access)).status,200);
  assert.equal((await request(path+'/comments','GET',a.access).then(r=>r.json())).items.length,0);
  assert.equal((await request(path,'DELETE',a.access)).status,200);
  assert.equal((await request('/v1/posts?board=sky','GET',b.access).then(r=>r.json())).items.length,0);
});

test('staff roles, approval independence, reauthentication, support and protected cost paths',async t=>{
  const {db,request,signIn}=await setup(t,{memberServices:true,bindings:{COST_CONTROL:'1',DAILY_COMMUNITY_WRITES:'1'}});
  const staff=async(role,age=0)=>{
    const id=randomUUID(),credential=randomUUID(),access=randomBytes(32).toString('hex');
    await db.batch([
      db.prepare('INSERT INTO staff_key VALUES (?,?,0)').bind(credential,'fixture'),
      db.prepare('INSERT INTO staff_accounts(id,credential,role) VALUES (?,?,?)').bind(id,credential,role),
      db.prepare('INSERT INTO staff_session VALUES (?,?)').bind(hash(access),Date.now()+900000),
      db.prepare('INSERT INTO staff_session_actor VALUES (?,?,?)').bind(hash(access),id,Date.now()-age),
    ]);
    return access;
  };
  const root=await staff('owner'),other=await staff('approver'),readOnly=await staff('viewer');
  const support=await staff('support'),oldApprover=await staff('approver',350000);
  const a=await signIn('customer'),b=await signIn('separate');
  assert.equal((await request('/v1/posts','POST',null,{body:'Denied',key:'anonymous'})).status,401);
  assert.equal((await request('/v1/posts','POST',a.access,{body:'First',key:'first-request'})).status,201);
  assert.equal((await request('/v1/posts','POST',a.access,{body:'Capped',key:'capped-request'})).status,503);
  assert.equal((await request('/staff/suspend','POST',readOnly,{member:a.id})).status,403);
  const opened=await request('/v1/support/tickets','POST',a.access,{subject:'Fixture',body:'Help needed'});
  assert.equal(opened.status,201);
  const {id:ticket}=await opened.json();
  assert.equal((await request('/v1/support/tickets/'+ticket,'GET',b.access)).status,404);
  assert.equal((await request('/staff/support/tickets/'+ticket,'POST',readOnly,{body:'Denied'})).status,403);
  assert.equal((await request('/staff/support/tickets/'+ticket,'POST',support,{body:'Reply'})).status,201);
  assert.equal((await request('/v1/support/tickets/'+ticket,'GET',a.access).then(r=>r.json())).items.length,2);
  assert.equal((await request('/staff/suspend','POST',root,{member:a.id})).status,200);
  const openedApproval=await request('/staff/approvals','POST',root,{action:'restore_member',target:a.id});
  assert.equal(openedApproval.status,201);
  const {id}=await openedApproval.json(),approval='/staff/approvals/'+id;
  assert.equal((await request(approval,'POST',root)).status,403);
  assert.equal((await request(approval,'POST',oldApprover)).status,403);
  assert.equal((await request(approval,'POST',other)).status,200);
  assert.equal((await request(approval,'POST',other)).status,404);
  assert.equal((await db.prepare('SELECT status FROM members WHERE id=?').bind(a.id).first()).status,'active');
  assert.equal((await request('/v1/me','GET',b.access)).status,200);
});

test('FCM v1 synthetic APNs contract retries and filters hidden targets',async t=>{
  const sends=[];
  const {mf,db,request,signIn}=await setup(t,{push:true,bindings:{PUSH_STORAGE_KEY:randomBytes(32).toString('hex'),PUSH_TEST:'1'},async outbound(request){
    sends.push({url:request.url,auth:request.headers.get('authorization'),body:await request.json()});
    return Response.json({error:{status:'UNAVAILABLE'}},{status:503});
  }});
  const member=await signIn('pushowner'),sender=await signIn('reply'),device=randomUUID();
  const token='fixture-push-token-value-for-ios';
  assert.equal((await request('/v1/push/devices/'+device,'PUT',member.access,{token,platform:'ios'})).status,200);
  assert.equal((await request('/v1/push/devices/'+device,'PUT',sender.access,{token,platform:'ios'})).status,409);
  const record=await db.prepare('SELECT token_box FROM push_devices WHERE id=?').bind(device).first();
  assert.ok(!record.token_box.includes(token));
  const post=await request('/v1/posts','POST',member.access,{body:'Test',key:'push-fixture-key'}).then(r=>r.json());
  assert.equal((await request('/v1/posts/'+post.id+'/comments','POST',sender.access,{body:'Test'})).status,201);
  const worker=await mf.getWorker();
  await worker.scheduled();
  assert.equal(sends.length,1);
  assert.match(sends[0].url,/^https:\/\/fcm.googleapis.com\/v1\/projects\/fixture\/messages:send$/);
  assert.equal(sends[0].auth,'Bearer fixture-oauth');
  assert.equal(sends[0].body.message.token,token);
  assert.equal(sends[0].body.message.apns.payload.aps['content-available'],1);
  await worker.scheduled();
  assert.equal(sends.length,1);
  await db.prepare('UPDATE push_outbox SET available=0').run();
  assert.equal((await request('/v1/posts/'+post.id,'DELETE',member.access)).status,200);
  await worker.scheduled();
  assert.equal(sends.length,1);
  assert.equal((await db.prepare('SELECT done FROM push_outbox').first()).done,1);
});
