import {role,type StaffActor} from './admin-actions';
import {db,integer,json,object,reject,text,type Env} from './support';

export async function moderation(request:Request,env:Env,path:string,actor:StaffActor){
  role(actor,'owner','moderator');
  if(env.COMMUNITY!=='1') return reject(404,'not_found');
  if(path==='/staff/moderation'&&request.method==='GET'){
    const [posts,comments,media]=await Promise.all([
      db(env,'SELECT id,body,hidden FROM posts ORDER BY id DESC LIMIT 75').all(),
      db(env,`SELECT c.id,c.post,c.body,h.comment IS NOT NULL AS hidden FROM comments c
        LEFT JOIN hidden_comments h ON h.comment=c.id ORDER BY c.id DESC LIMIT 75`).all(),
      env.PHOTOS==='1'&&env.MEDIA
        ? db(env,'SELECT id,post,state,bytes FROM media ORDER BY created DESC LIMIT 75').all()
        : Promise.resolve({results:[]}),
    ]);
    return json({posts:posts.results,comments:comments.results,media:media.results});
  }
  if(path!=='/staff/moderation'||request.method!=='POST') return reject(404,'not_found');
  const input=await object(request);
  const kind=input.kind;
  let change:D1PreparedStatement;
  let id:string|number;
  if(kind==='comment'){
    id=integer(input.id,0,Number.MAX_SAFE_INTEGER);
    change=db(env,'INSERT OR IGNORE INTO hidden_comments SELECT id FROM comments WHERE id=?',id);
  }else if(kind==='media'&&env.PHOTOS==='1'&&env.MEDIA){
    id=text(input.id,1,64);
    change=db(env,"UPDATE media SET state='hidden' WHERE id=? AND state='ready'",id);
  }else if(kind==='report'){
    id=integer(input.id,0,Number.MAX_SAFE_INTEGER);
    change=db(env,"UPDATE reports SET state='resolved' WHERE id=? AND state='open'",id);
  }else{
    return reject(400,'invalid_moderation_kind');
  }
  const [result]=await env.DB.batch([
    change,
    db(env,'INSERT INTO audit(event,actor,target,at) SELECT ?,?,?,? WHERE changes()=1',
      kind+'_moderated',actor.id,String(id),Date.now()),
  ]);
  if(!result.meta.changes) return reject(404,'moderation_target_unavailable');
  return json({updated:true});
}
