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

async function staffSession(db,role,age=0){
    const id=randomUUID(),credential=randomUUID(),access=randomBytes(32).toString('hex');
    await db.batch([
      db.prepare('INSERT INTO staff_key VALUES (?,?,0)').bind(credential,'fixture'),
      db.prepare('INSERT INTO staff_accounts(id,credential,role) VALUES (?,?,?)').bind(id,credential,role),
      db.prepare('INSERT INTO staff_session VALUES (?,?)').bind(hash(access),Date.now()+900000),
      db.prepare('INSERT INTO staff_session_actor VALUES (?,?,?)').bind(hash(access),id,Date.now()-age),
    ]);
    return access;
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
  const root=await staffSession(db,'owner'),other=await staffSession(db,'approver'),readOnly=await staffSession(db,'viewer');
  const support=await staffSession(db,'support'),oldApprover=await staffSession(db,'approver',350000);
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
  assert.equal((await request('/v1/session','DELETE',member.access)).status,200);
  const stale=await db.prepare('SELECT session FROM push_device_sessions WHERE device=?').bind(device).first();
  assert.equal(stale,null);
  assert.equal((await request('/v1/push/devices/'+device,'PUT',sender.access,{token,platform:'ios'},
    {'x-foundation-session':member.sessionId})).status,409);
  const fid='a'.repeat(22);
  assert.equal((await request('/v1/push/devices/'+device,'PUT',sender.access,{token:fid,platform:'ios',kind:'fid'},
    {'x-foundation-session':sender.sessionId})).status,200);
  const revived=await signIn('pushowner');
  const second=await request('/v1/posts','POST',sender.access,{body:'Second',key:'push-fid-key'}).then(r=>r.json());
  assert.equal((await request('/v1/posts/'+second.id+'/comments','POST',revived.access,{body:'Reply'})).status,201);
  await worker.scheduled();
  assert.equal(sends.length,2);
  assert.equal(sends[1].body.message.fid,fid);
  assert.equal(sends[1].body.message.token,undefined);
});

test('announcement publication, scheduled visibility, moderation and provider usage import',async t=>{
  const today=new Date().toISOString().slice(0,10);
  let providerScope='fixture';
  const {db,request,signIn}=await setup(t,{announcements:true,
    bindings:{COST_CONTROL:'1',COST_PROVIDER_NAME:'fixture',COST_USAGE_SCOPE:'fixture'},
    services:{COST_PROVIDER:request=>{
      const url=new URL(request.url);
      return Response.json({day:url.searchParams.get('day'),provider:'fixture',scope:providerScope,
        usage:{community_writes:4,worker_requests:20,d1_read_rows:11,r2_bytes:9}});
    }},
  });
  const viewer=await signIn('reader2');
  const owner=await staffSession(db,'owner'),moderator=await staffSession(db,'moderator');
  const title='Fixture announcement',body='Fixture text';
  const drafted=await request('/staff/announcements','POST',owner,{title,body});
  assert.equal(drafted.status,201);
  const {id,revision}=await drafted.json();
  const url='/staff/announcements/'+id, memberUrl='/v1/announcements';
  const list=async()=> (await request(memberUrl,'GET',viewer.access).then(r=>r.json())).items;
  assert.deepEqual(await list(),[]);
  const publish={title,body,revision,state:'published',publishAt:Date.now()+60000};
  assert.equal((await request(url,'PUT',moderator,publish)).status,403);
  assert.equal((await request(url,'PUT',owner,publish)).status,200);
  assert.deepEqual(await list(),[]);
  assert.equal((await request(url,'PUT',owner,publish)).status,409);
  assert.equal((await request(url,'PUT',owner,{...publish,revision:1,publishAt:0})).status,200);
  assert.equal((await list())[0].id,id);
  assert.equal((await request(url,'PUT',owner,{title,body,revision:2,state:'withdrawn'})).status,200);
  assert.deepEqual(await list(),[]);
  const post=await request('/v1/posts','POST',viewer.access,{body,key:'moderation-request'}).then(r=>r.json());
  const comment=await request('/v1/posts/'+post.id+'/comments','POST',viewer.access,{body}).then(r=>r.json());
  assert.equal((await request('/staff/moderation','POST',moderator,{kind:'comment',id:comment.id})).status,200);
  assert.deepEqual((await request('/v1/posts/'+post.id+'/comments','GET',viewer.access).then(r=>r.json())).items,[]);
  const cost='/staff/cost/reconciliation';
  assert.equal((await request(cost,'POST',moderator,{day:today})).status,403);
  assert.equal((await request(cost,'POST',owner,{day:'2026-02-30'})).status,400);
  assert.equal((await request(cost,'POST',owner,{day:today})).status,200);
  const {meters}=await request(cost+'?day='+today,'GET',owner).then(r=>r.json());
  assert.deepEqual(meters.find(row=>row.metric==='community_writes'),
    {metric:'community_writes',local:2,provider:4,delta:2});
  assert.equal(meters.find(row=>row.metric==='d1_read_rows').delta,null);
  providerScope='foreign';
  assert.equal((await request(cost,'POST',owner,{day:today})).status,503);
});
