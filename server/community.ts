import {costGate} from './cost';
import {type Env,bytes,db,integer,json,object,rate,reject,text} from './support';
import {member} from './identity';
import {inspectPhoto} from './photo-format';

export const postVisibility = (viewer:'?1'|'d.member') => `p.hidden=0 AND m.status='active'
  AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.member=${viewer} AND b.target=p.member) OR (b.target=${viewer} AND b.member=p.member))
  AND NOT EXISTS(SELECT 1 FROM hidden_posts h WHERE h.member=${viewer} AND h.post=p.id)
  AND NOT EXISTS(SELECT 1 FROM muted_members h WHERE h.member=${viewer} AND h.target=p.member)`;
const visible=postVisibility('?1');
const authorJoin='posts p JOIN members m ON m.id=p.member';

export async function community(request:Request,env:Env,url:URL) {
  if(env.COMMUNITY!=='1') return reject(404,'not_found');
  const {id:owner}=await member(request,env);
  const path=url.pathname, method=request.method;
  await costGate(request,env,path);
  if(method!=='GET') await rate(env,owner,60);
  if(path==='/v1/posts' && method==='GET'){
    const limit=integer(url.searchParams.get('limit'),15,30);
    const ascending=url.searchParams.get('order')==='oldest';
    const cursor=integer(url.searchParams.get(ascending?'after':'before'),ascending?0:Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER);
    const q=(url.searchParams.get('q')??'').normalize('NFC').trim().slice(0,100);
    const tag=(url.searchParams.get('tag')??'').normalize('NFC').trim().slice(0,40);
    const board=url.searchParams.get('board')??'';
    if(board) checkBoard(env,board);
    const {results}=await db(env,`SELECT p.id,p.body,p.member,p.tags,p.created,m.name,
      COALESCE(d.board,'general') board,COALESCE(d.revision,0) revision,
      (SELECT count(*) FROM likes WHERE post=p.id) likes,
      EXISTS(SELECT 1 FROM likes WHERE post=p.id AND member=?1) liked
      FROM ${authorJoin} LEFT JOIN post_details d ON d.post=p.id WHERE ${visible}
      AND p.id ${ascending?'>':'<'} ? AND instr(lower(p.body),lower(?))>0
      AND (?='' OR EXISTS(SELECT 1 FROM json_each(p.tags) WHERE value=?))
      AND (?='' OR COALESCE(d.board,'general')=?)
      ORDER BY p.id ${ascending?'ASC':'DESC'} LIMIT ?`,owner,cursor,q,tag,tag,board,board,limit+1).all<{id:number}>();
    return json({items:results.slice(0,limit),next:results.length>limit?results[limit-1].id:null});
  }
  if(path==='/v1/posts' && method==='POST'){
    const input=await object(request),body=text(input.body,1,3000);
    const key=text(request.headers.get('idempotency-key')??input.key,8,100);
    const board=checkBoard(env,input.board??'general');
    const tags=Array.isArray(input.tags)?[...new Set(input.tags.slice(0,8).map(t=>text(t,1,40)))]:[];
    const value=JSON.stringify(tags);
    const [created]=await env.DB.batch([
      db(env,'INSERT OR IGNORE INTO posts(member,request_key,body,tags,created) VALUES (?,?,?,?,?)',owner,key,body,value,Date.now()),
      db(env,`INSERT OR IGNORE INTO post_details SELECT id,?,0,body,tags FROM posts
        WHERE member=? AND request_key=? AND (changes()=1 OR ?='general')`,board,owner,key,board),
    ]);
    const saved=await db(env,`SELECT p.id,p.hidden,COALESCE(d.board,'general') board,
      COALESCE(d.request_body,p.body) body,COALESCE(d.request_tags,p.tags) tags
      FROM posts p LEFT JOIN post_details d ON d.post=p.id WHERE p.member=? AND p.request_key=?`,owner,key)
      .first<{id:number,body:string,tags:string,board:string,hidden:number}>();
    if(!saved || saved.body!==body || saved.tags!==value || saved.board!==board) return reject(409,'idempotency_conflict');
    if(!created.meta.changes && saved.hidden) return reject(410,'deleted_post');
    return json({id:saved.id},201);
  }
  const muted=/^\/v1\/mutes\/([a-f0-9-]{36})$/.exec(path);
  if(muted && (method==='PUT'||method==='DELETE')){
    if(muted[1]===owner) return reject(400,'invalid_target');
    if(method==='PUT'){
      const target=await db(env,'SELECT id FROM members WHERE id=? AND status=\'active\'',muted[1]).first();
      if(!target) return reject(404,'not_found');
      await db(env,'INSERT OR IGNORE INTO muted_members VALUES (?,?)',owner,muted[1]).run();
    } else await db(env,'DELETE FROM muted_members WHERE member=? AND target=?',owner,muted[1]).run();
    return json({muted:method==='PUT'});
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
    const {results}=await db(env,`SELECT n.id,n.kind,n.post,n.seen FROM ${authorJoin} JOIN notifications n ON p.id=n.post WHERE n.member=?1 AND ${visible} ORDER BY n.id DESC LIMIT 40`,owner).all();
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
    const saved=await db(env,`SELECT s.post,s.folder FROM ${authorJoin} JOIN saved s ON p.id=s.post WHERE s.member=?1 AND ${visible} LIMIT 100`,owner).all();
    return json({folders:folders.results,items:saved.results});
  }
  const media=/^\/v1\/media\/([0-9a-f-]{36})$/.exec(path);
  if(media && method==='GET' && env.MEDIA){
    const key=media[1];
    const ready=await db(env,`SELECT x.id FROM ${authorJoin} JOIN media x ON p.id=x.post WHERE x.id=?2 AND x.state='ready' AND ${visible}`,owner,key).first();
    if(!ready) return reject(404,'not_found');
    const file=await env.MEDIA.get(key);
    if(!file) return reject(404,'not_found');
    return new Response(file.body,{headers:{'content-type':'image/jpeg','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }
  const match=/^\/v1\/posts\/(\d+)(?:\/(comments|like|report|save|photos|hide))?(?:\/(\d+))?$/.exec(path);
  if(!match) return reject(404,'not_found');
  const post=integer(match[1],0,Number.MAX_SAFE_INTEGER), action=match[2], comment=match[3];
  if(comment && action!=='comments') return reject(404,'not_found');
  if(action==='hide' && method==='DELETE'){
    await db(env,'DELETE FROM hidden_posts WHERE member=? AND post=?',owner,post).run();
    return json({hidden:false});
  }
  const row=await db(env,`SELECT p.member,p.body,COALESCE(d.revision,0) revision
    FROM ${authorJoin} LEFT JOIN post_details d ON d.post=p.id WHERE p.id=?2 AND ${visible}`,owner,post)
    .first<{member:string,body:string,revision:number}>();
  if(!row) return reject(404,'not_found');
  if(action==='hide' && method==='PUT'){
    await db(env,'INSERT OR IGNORE INTO hidden_posts VALUES (?,?)',owner,post).run();
    return json({hidden:true});
  }
  if(!action && (method==='PATCH'||method==='DELETE')){
    if(row.member!==owner) return reject(403,'forbidden');
    if(method==='DELETE'){
      await env.DB.batch([
        db(env,'UPDATE posts SET hidden=1 WHERE id=? AND member=?',post,owner),
        db(env,"INSERT INTO audit(event,actor,target,at) VALUES ('post_hidden','member',?,?)",String(post),Date.now()),
      ]);
      return json({deleted:true});
    }
    const body=text((await object(request)).body,1,3000);
    const expected=request.headers.get('if-match');
    if(expected!==null && expected!=='"'+row.revision+'"') return reject(412,'stale_revision');
    const [,changed]=await env.DB.batch([
      db(env,`INSERT INTO post_details SELECT id,'general',1,body,tags FROM posts WHERE id=? AND member=? AND hidden=0
        ON CONFLICT(post) DO UPDATE SET revision=revision+1 WHERE revision=?`,post,owner,row.revision),
      db(env,'UPDATE posts SET body=? WHERE id=? AND member=? AND hidden=0 AND changes()=1',body,post,owner),
    ]);
    if(!changed.meta.changes) return reject(412,'stale_revision');
    return json({id:post,body,revision:row.revision+1},200,{etag:'"'+(row.revision+1)+'"'});
  }
  if(!action && method==='GET') return json({id:post,body:row.body,revision:row.revision},200,{etag:'"'+row.revision+'"'});
  if(action==='comments' && comment && (method==='PATCH'||method==='DELETE')){
    const id=integer(comment,0,Number.MAX_SAFE_INTEGER);
    const owned=await db(env,'SELECT member FROM comments WHERE id=? AND post=?',id,post).first<{member:string}>();
    if(!owned || owned.member!==owner) return reject(404,'not_found');
    if(method==='DELETE'){
      await db(env,'INSERT OR IGNORE INTO hidden_comments VALUES (?)',id).run();
      return json({deleted:true});
    }
    const body=text((await object(request)).body,1,1400);
    const updated=await db(env,'UPDATE comments SET body=? WHERE id=? AND NOT EXISTS(SELECT 1 FROM hidden_comments WHERE comment=?) RETURNING id',body,id,id).first();
    if(!updated) return reject(404,'not_found');
    return json({id,body});
  }
  if(action==='comments' && !comment && method==='GET'){
    const {results}=await db(env,`SELECT c.id,c.body,c.member,c.parent,m.name FROM comments c JOIN members m ON m.id=c.member
      WHERE c.post=? AND NOT EXISTS(SELECT 1 FROM hidden_comments WHERE comment=c.id) AND m.status='active' AND NOT EXISTS(SELECT 1 FROM blocks b WHERE (b.member=? AND b.target=c.member) OR (b.target=? AND b.member=c.member)) ORDER BY c.id LIMIT 100`,post,owner,owner).all();
    return json({items:results});
  }
  if(action==='comments' && !comment && method==='POST'){
    const input=await object(request), body=text(input.body,1,1400);
    const parent=input.parent == null ? null : integer(input.parent,0,Number.MAX_SAFE_INTEGER);
    if(parent && !await db(env,'SELECT id FROM comments WHERE id=? AND post=? AND NOT EXISTS(SELECT 1 FROM hidden_comments WHERE comment=?)',parent,post,parent).first()) return reject(400,'invalid_parent');
    const results=await env.DB.batch([
      db(env,'INSERT INTO comments(post,member,parent,body) VALUES (?,?,?,?) RETURNING id',post,owner,parent,body),
      db(env,"INSERT INTO notifications(member,kind,post) SELECT ?,'comment',? WHERE ?<>? AND COALESCE((SELECT enabled FROM notification_settings WHERE member=?),1)=1 RETURNING id",row.member,post,owner,row.member,row.member),
      ...(env.PUSH==='1'?[db(env,`INSERT OR IGNORE INTO push_outbox(notice,device,available)
        SELECT n.id,d.id,? FROM notifications n JOIN push_devices d ON n.member=d.member
        WHERE n.id=last_insert_rowid() AND changes()=1 AND d.expires>?`,Date.now(),Date.now())]:[]),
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
      const requestKey=request.headers.get('idempotency-key');
      const uploadKey=requestKey===null?null:text(requestKey,8,100);
      const digest=uploadKey===null?null:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
        byte=>byte.toString(16).padStart(2,'0')).join('');
      const key=crypto.randomUUID();
      const memberCap=integer(env.MEDIA_MEMBER_CAP,budget,budget);
      const [reserved]=await env.DB.batch([
        db(env,`INSERT INTO media SELECT ?,?,?,?,'reserved',?
          WHERE (SELECT COALESCE(sum(bytes),0) FROM media)+?<=?
          AND (SELECT COALESCE(sum(bytes),0) FROM media WHERE member=?)+?<=?
          AND (SELECT count(*) FROM media WHERE post=?)<12
          AND NOT EXISTS(SELECT 1 FROM media_requests WHERE member=? AND post=? AND request_key=?)`,
          key,owner,post,data.byteLength,Date.now(),data.byteLength,budget,owner,data.byteLength,memberCap,post,
          owner,post,uploadKey),
        ...(uploadKey===null?[]:[db(env,'INSERT INTO media_requests SELECT ?,?,?,?,? WHERE changes()=1',owner,post,uploadKey,digest,key)]),
      ]);
      if(!reserved.meta.changes){
        const saved=uploadKey===null?null:await db(env,`SELECT r.sha,m.id,m.state FROM media_requests r
          JOIN media m ON m.id=r.media WHERE r.member=? AND r.post=? AND r.request_key=?`,
          owner,post,uploadKey).first<{id:string,sha:string,state:string}>();
        if(saved){
          if(saved.sha!==digest) return reject(409,'idempotency_conflict');
          if(saved.state!=='ready') return json({error:{code:'upload_in_progress'}},409,{'retry-after':'2'});
          return json({id:saved.id},201);
        }
        return reject(503,'cost_limited');
      }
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

function checkBoard(env:Env,value:unknown) {
  const board=text(value,1,40);
  const configured=(env.COMMUNITY_BOARDS??'general').split(',');
  if(!/^[a-z][a-z0-9_-]*$/.test(board)||!configured.includes(board)) return reject(400,'invalid_board');
  return board;
}
