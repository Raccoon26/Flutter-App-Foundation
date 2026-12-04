import {type Env,bytes,db,integer,json,object,rate,reject,text} from './support';
import {member} from './identity';
import {inspectPhoto} from './photo-format';

const visible = 'p.hidden=0 AND m.status=\'active\' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.member=? AND b.target=p.member) OR (b.target=? AND b.member=p.member))';
const authorJoin='posts p JOIN members m ON m.id=p.member';

export async function community(request:Request,env:Env,url:URL) {
  if(env.COMMUNITY!=='1') return reject(404,'not_found');
  const {id:owner}=await member(request,env);
  const path=url.pathname, method=request.method;
  if(method!=='GET') await rate(env,owner,60);
  if(path==='/v1/posts' && method==='GET'){
    const limit=integer(url.searchParams.get('limit'),15,30);
    const cursor=integer(url.searchParams.get('before'),Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER);
    const q=(url.searchParams.get('q')??'').trim().slice(0,100);
    const tag=(url.searchParams.get('tag')??'').trim().slice(0,40);
    const {results}=await db(env,`SELECT p.id,p.body,p.member,p.tags,p.created,m.name,
      (SELECT count(*) FROM likes WHERE post=p.id) likes,
      EXISTS(SELECT 1 FROM likes WHERE post=p.id AND member=?) liked
      FROM ${authorJoin} WHERE ${visible} AND p.id<? AND instr(lower(p.body),lower(?))>0
      AND (?='' OR EXISTS(SELECT 1 FROM json_each(p.tags) WHERE value=?))
      ORDER BY p.id DESC LIMIT ?`,owner,owner,owner,cursor,q,tag,tag,limit+1).all<{id:number}>();
    return json({items:results.slice(0,limit),next:results.length>limit?results[limit-1].id:null});
  }
  if(path==='/v1/posts' && method==='POST'){
    const input=await object(request),body=text(input.body,1,3000),key=text(input.key,8,100);
    const tags=Array.isArray(input.tags)?[...new Set(input.tags.slice(0,8).map(t=>text(t,1,40)))]:[];
    const value=JSON.stringify(tags);
    await db(env,'INSERT OR IGNORE INTO posts(member,request_key,body,tags,created) VALUES (?,?,?,?,?)',owner,key,body,value,Date.now()).run();
    const saved=await db(env,'SELECT id,body,tags FROM posts WHERE member=? AND request_key=?',owner,key).first<{id:number,body:string,tags:string}>();
    if(!saved || saved.body!==body || saved.tags!==value) return reject(409,'idempotency_conflict');
    return json({id:saved.id},201);
  }
  if(path==='/v1/blocks' && method==='POST'){
    const target=text((await object(request)).target,1,64);
    if(target===owner) return reject(400,'invalid_target');
    const row=await db(env,'SELECT id FROM members WHERE id=?',target).first();
    if(!row) return reject(404,'not_found');
    await db(env,'INSERT OR IGNORE INTO blocks VALUES (?,?)',owner,target).run();
    return json({blocked:true});
  }
  if(path==='/v1/inbox' && method==='GET'){
    const {results}=await db(env,`SELECT n.id,n.kind,n.post,n.seen FROM ${authorJoin} JOIN notifications n ON p.id=n.post WHERE n.member=? AND ${visible} ORDER BY n.id DESC LIMIT 40`,owner,owner,owner).all();
    return json({items:results});
  }
  if(path==='/v1/inbox/read' && method==='POST'){
    const id=(await object(request)).id;
    if(id==null) await db(env,'UPDATE notifications SET seen=1 WHERE member=?',owner).run();
    else await db(env,'UPDATE notifications SET seen=1 WHERE member=? AND id=?',owner,integer(id,0,Number.MAX_SAFE_INTEGER)).run();
    return json({read:true});
  }
  if(path==='/v1/inbox/settings' && method==='PUT'){
    const enabled=(await object(request)).enabled;
    if(typeof enabled!=='boolean') return reject(400,'invalid_setting');
    await db(env,'INSERT INTO notification_settings VALUES (?,?) ON CONFLICT(member) DO UPDATE SET enabled=excluded.enabled',owner,Number(enabled)).run();
    return json({enabled});
  }
  if(path==='/v1/collections' && method==='POST'){
    const id=crypto.randomUUID(), title=text((await object(request)).title,1,80);
    await db(env,'INSERT INTO collections VALUES (?,?,?)',id,owner,title).run();
    return json({id,title},201);
  }
  if(path==='/v1/collections' && method==='GET'){
    const folders=await db(env,'SELECT id,title FROM collections WHERE member=? LIMIT 100',owner).all();
    const saved=await db(env,`SELECT s.post,s.folder FROM ${authorJoin} JOIN saved s ON p.id=s.post WHERE s.member=? AND ${visible} LIMIT 100`,owner,owner,owner).all();
    return json({folders:folders.results,items:saved.results});
  }
  const media=/^\/v1\/media\/([0-9a-f-]{36})$/.exec(path);
  if(media && method==='GET' && env.MEDIA){
    const key=media[1];
    const ready=await db(env,`SELECT x.id FROM ${authorJoin} JOIN media x ON p.id=x.post WHERE x.id=? AND x.state='ready' AND ${visible}`,key,owner,owner).first();
    if(!ready) return reject(404,'not_found');
    const file=await env.MEDIA.get(key);
    if(!file) return reject(404,'not_found');
    return new Response(file.body,{headers:{'content-type':'image/jpeg','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }
  const match=/^\/v1\/posts\/(\d+)(?:\/(comments|like|report|save|photos))?$/.exec(path);
  if(!match) return reject(404,'not_found');
  const post=integer(match[1],0,Number.MAX_SAFE_INTEGER), action=match[2];
  const row=await db(env,`SELECT p.member,p.body FROM ${authorJoin} WHERE p.id=? AND ${visible}`,post,owner,owner).first<{member:string,body:string}>();
  if(!row) return reject(404,'not_found');
  if(!action && method==='PATCH'){
    if(row.member!==owner) return reject(403,'forbidden');
    const body=text((await object(request)).body,1,3000);
    await db(env,'UPDATE posts SET body=? WHERE id=? AND member=?',body,post,owner).run();
    return json({id:post,body});
  }
  if(!action && method==='GET') return json({id:post,body:row.body});
  if(action==='comments' && method==='GET'){
    const {results}=await db(env,`SELECT c.id,c.body,c.member,c.parent,m.name FROM comments c JOIN members m ON m.id=c.member
      WHERE c.post=? AND m.status='active' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.member=? AND b.target=c.member) OR (b.target=? AND b.member=c.member)) ORDER BY c.id LIMIT 100`,post,owner,owner).all();
    return json({items:results});
  }
  if(action==='comments' && method==='POST'){
    const input=await object(request), body=text(input.body,1,1400);
    const parent=input.parent == null ? null : integer(input.parent,0,Number.MAX_SAFE_INTEGER);
    if(parent && !await db(env,'SELECT id FROM comments WHERE id=? AND post=?',parent,post).first()) return reject(400,'invalid_parent');
    const results=await env.DB.batch([
      db(env,'INSERT INTO comments(post,member,parent,body) VALUES (?,?,?,?) RETURNING id',post,owner,parent,body),
      db(env,"INSERT INTO notifications(member,kind,post) SELECT ?,'comment',? WHERE ?<>? AND COALESCE((SELECT enabled FROM notification_settings WHERE member=?),1)=1",row.member,post,owner,row.member,row.member),
    ]);
    return json({id:(results[0].results[0] as {id:number}).id},201);
  }
  if(action==='like' && (method==='PUT'||method==='DELETE')){
    await (method==='PUT'?db(env,'INSERT OR IGNORE INTO likes VALUES (?,?)',owner,post):db(env,'DELETE FROM likes WHERE member=? AND post=?',owner,post)).run();
    return json({liked:method==='PUT'});
  }
  if(action==='report' && method==='POST'){
    const reason=text((await object(request)).reason,1,500);
    await db(env,'INSERT INTO reports(member,post,reason) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM reports WHERE member=? AND post=? AND state=\'open\')',owner,post,reason,owner,post).run();
    return json({reported:true},201);
  }
  if(action==='save' && (method==='PUT'||method==='DELETE')){
    if(method==='DELETE') await db(env,'DELETE FROM saved WHERE member=? AND post=?',owner,post).run();
    else {
      const requested=(await object(request)).folder;
      const folder=requested==null?null:text(requested,1,64);
      if(folder&&!await db(env,'SELECT id FROM collections WHERE id=? AND member=?',folder,owner).first()) return reject(403,'forbidden');
      await db(env,'INSERT INTO saved VALUES (?,?,?) ON CONFLICT(member,post) DO UPDATE SET folder=excluded.folder',owner,post,folder).run();
    }
    return json({saved:method==='PUT'});
  }
  if(action==='photos' && env.MEDIA && env.PHOTOS==='1'){
    if(method==='GET'){
      const {results}=await db(env,"SELECT id FROM media WHERE post=? AND state='ready' ORDER BY created LIMIT 12",post).all();
      return json({items:results});
    }
    if(method==='POST'){
      if(row.member!==owner) return reject(403,'forbidden');
      if(request.headers.get('content-type')!=='image/jpeg') return reject(415,'jpeg_required');
      const cap=integer(env.MEDIA_ITEM_CAP,1_000_000,6_000_000);
      const size=integer(env.MEDIA_DIMENSION,2048,4096);
      const budget=integer(env.MEDIA_BUDGET,8_388_608,1_000_000_000);
      const data=await bytes(request,cap);
      if(!inspectPhoto(data,'gallery',[size,cap])) return reject(422,'photo_quarantined');
      const key=crypto.randomUUID();
      const reserved=await db(env,`INSERT INTO media SELECT ?,?,?,?,'reserved',?
        WHERE (SELECT COALESCE(sum(bytes),0) FROM media)+?<=?
        AND (SELECT count(*) FROM media WHERE post=?)<12 RETURNING id`,
        key,owner,post,data.byteLength,Date.now(),data.byteLength,budget,post).first();
      if(!reserved) return reject(503,'cost_limited');
      try {
        await env.MEDIA.put(key,data);
        const changed=await db(env,"UPDATE media SET state='ready' WHERE id=? AND state='reserved' RETURNING id",key).first();
        if(!changed) { await env.MEDIA.delete(key); return reject(409,'reservation_revoked'); }
      } catch(error) {
        await env.DB.batch([
          db(env,"INSERT OR IGNORE INTO outbox VALUES (?,'delete_media',?)",key,key),
          db(env,'DELETE FROM media WHERE id=?',key),
        ]);
        throw error;
      }
      return json({id:key},201);
    }
  }
  return reject(404,'not_found');
}
