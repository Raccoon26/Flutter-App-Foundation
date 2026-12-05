import assert from 'node:assert/strict';
import test from 'node:test';
import jpeg from 'jpeg-js';
import {runtime} from '../tools/runtime.mjs';

async function suite(t,options={}){
  const mf=await runtime(options);
  t.after(()=>mf.dispose());
  return async (route,method='GET',access,body,headers={})=>{
    const response=await mf.dispatchFetch('http://127.0.0.1'+route,{
      method,headers:{...headers,...(access?{authorization:'Bearer '+access}:{}),
        ...(body instanceof Uint8Array?{'content-type':'image/jpeg'}:body?{'content-type':'application/json'}:{})},
      ...(body===undefined?{}:{body:body instanceof Uint8Array ? body : JSON.stringify(body)}),
    });
    return response;
  };
}
const signIn=async (request,name)=> {
  const response=await request('/v1/session/synthetic','POST',null,{email:name+'@example.invalid'});
  assert.equal(response.status,201);
  return response.json();
};
const post=async (request,user,body='A synthetic observation',key='stable-request-key')=>{
  const response=await request('/v1/posts','POST',user.access,{body,key,tags:['sky']});
  assert.equal(response.status,201);
  return (await response.json()).id;
};

test('minimal server applies no feature schema and disallows development authentication outside local mode',async t=>{
  const request=await suite(t,{community:false,photos:false,admin:false,bindings:{DEV_MODE:'locked'}});
  assert.equal((await request('/v1/ready')).status,200);
  assert.equal((await request('/v1/posts')).status,404);
  assert.equal((await request('/v1/session/synthetic','POST',null,{email:'a@example.invalid'})).status,404);
  assert.equal((await request('/staff/dashboard')).status,404);
});

test('D1 session rotation and separation from staff authorization',async t=>{
  const request=await suite(t), user=await signIn(request,'member');
  assert.equal((await request('/staff/dashboard','GET',user.access)).status,401);
  const response=await request('/v1/session/refresh','POST',user.access);
  assert.equal(response.status,200);
  const rotated=await response.json();
  assert.equal((await request('/v1/me','GET',user.access)).status,401);
  assert.equal((await request('/v1/me','GET',rotated.access)).status,200);
  assert.equal((await request('/v1/session','DELETE',rotated.access)).status,200);
  assert.equal((await request('/v1/me','GET',rotated.access)).status,401);
});

test('D1 post idempotency, tags, pagination, comments, likes and notification read',async t=>{
  const request=await suite(t), a=await signIn(request,'writer'), b=await signIn(request,'reader');
  const id=await post(request,a);
  assert.equal(await post(request,a),id);
  assert.equal((await request('/v1/posts','POST',a.access,{body:'changed',key:'stable-request-key'})).status,409);
  await post(request,a,'Another observation','another-key');
  const list=await (await request('/v1/posts?tag=sky&limit=1&q=observation','GET',b.access)).json();
  assert.equal(list.items.length,1);assert.ok(list.next);
  assert.equal((await request('/v1/posts/'+id,'PATCH',b.access,{body:'changed'})).status,403);
  const comment=await (await request('/v1/posts/'+id+'/comments','POST',b.access,{body:'Synthetic comment'})).json();
  assert.ok(comment.id);
  assert.equal((await request('/v1/posts/'+id+'/like','PUT',b.access)).status,200);
  const notices=await (await request('/v1/inbox','GET',a.access)).json();
  assert.equal(notices.items.length,1);
  assert.equal((await request('/v1/inbox/read','POST',b.access,{id:notices.items[0].id})).status,200);
  assert.equal((await (await request('/v1/inbox','GET',a.access)).json()).items[0].seen,0);
  assert.equal((await request('/v1/inbox/read','POST',a.access,{})).status,200);
  assert.equal((await (await request('/v1/inbox','GET',a.access)).json()).items[0].seen,1);
});

test('private collections and blocking are enforced at the API boundary',async t=>{
  const request=await suite(t), a=await signIn(request,'writer'), b=await signIn(request,'reader');
  const id=await post(request,a);
  const {id:folder}=await (await request('/v1/collections','POST',a.access,{title:'Personal'})).json();
  assert.equal((await request('/v1/posts/'+id+'/save','PUT',b.access,{folder})).status,403);
  assert.equal((await request('/v1/posts/'+id+'/report','POST',b.access,{reason:'Test report'})).status,201);
  assert.equal((await request('/v1/blocks','POST',b.access,{target:a.id})).status,200);
  assert.equal((await request('/v1/posts/'+id,'GET',b.access)).status,404);
  assert.equal((await (await request('/v1/posts','GET',b.access)).json()).items.length,0);
});

test('D1/R2 quarantine, budget reservation, gated reads and deletion',async t=>{
  const pixels=Buffer.alloc(24*24*4,180);
  const photo=jpeg.encode({width:24,height:24,data:pixels},80).data;
  const request=await suite(t,{bindings:{MEDIA_BUDGET:String(photo.length+15)}}), a=await signIn(request,'uploader'), b=await signIn(request,'reader');
  const id=await post(request,a), path='/v1/posts/'+id+'/photos';
  assert.equal((await request(path,'POST',a.access,Uint8Array.of(1,2,3))).status,422);
  assert.equal((await request(path,'POST',b.access,photo)).status,403);
  const key={'idempotency-key':'stable-photo-upload'};
  const response=await request(path,'POST',a.access,photo,key);
  assert.equal(response.status,201);
  const {id:media}=await response.json();
  assert.equal((await request(path,'POST',a.access,photo,key).then(r=>r.json())).id,media);
  const different=jpeg.encode({width:24,height:24,data:Buffer.alloc(24*24*4,210)},80).data;
  assert.equal((await request(path,'POST',a.access,different,key)).status,409);
  assert.equal((await request(path,'POST',a.access,photo)).status,503);
  assert.equal((await request('/v1/media/'+media)).status,401);
  assert.equal((await request('/v1/media/'+media,'GET',b.access)).status,200);
  assert.equal((await request('/v1/me','DELETE',a.access)).status,200);
  assert.equal((await request('/v1/media/'+media,'GET',b.access)).status,404);
  assert.equal((await request('/v1/session/synthetic','POST',null,{email:'uploader@example.invalid'})).status,403);
  assert.equal((await request('/v1/me','GET',a.access)).status,401);
});

test('staff cannot enroll with an ordinary session or cross origin',async t=>{
  const request=await suite(t,{bindings:{ADMIN_ORIGIN:'http://localhost:8790',ADMIN_RP_ID:'localhost',ADMIN_ENROLL:'a'.repeat(64)}});
  assert.equal((await request('/staff/enroll/start','POST',null,{enroll:'a'.repeat(64)},{origin:'https://example.invalid'})).status,403);
  assert.equal((await request('/staff/enroll/start','POST',null,{enroll:'b'.repeat(64)},{origin:'http://localhost:8790'})).status,403);
  const start=await request('/staff/enroll/start','POST',null,{enroll:'a'.repeat(64)},{origin:'http://localhost:8790'});
  assert.equal(start.status,200);
  assert.ok((await start.json()).options.challenge);
});
