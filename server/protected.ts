import {costGate} from './cost';
import { member, sessionContext } from './identity';
import { db, json, object, reject, type Env } from './support';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const digest=/^[a-f0-9]{64}$/;
const maxBytes=25*1024*1024;
const partBytes=512*1024;
const base64url=(value:Uint8Array)=>btoa(String.fromCharCode(...value))
  .replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');

type Asset = {
  id:string; object_key:string; etag:string; sha256:string; version:number;
  bytes:number; title:string; duration_ms:number; expires:number;
};

export async function protectedMedia(request:Request,env:Env,path:string) {
  const bucket=env.PROTECTED_BUCKET;
  if(env.PROTECTED_MEDIA!=='1' || !bucket || !env.MEDIA_SIGNING_KEY ||
    !env.MEDIA_KEY_ID || !env.MEDIA_ISSUER || !env.MEDIA_POLICY) return reject(404,'not_found');
  const route=/^\/v1\/protected\/([a-f0-9-]{36})\/(lease|bytes)$/.exec(path);
  if(!route || !uuid.test(route[1])) return reject(404,'not_found');
  const current=await member(request,env);
  const session=await sessionContext(request,env,current.id);
  await costGate(request,env,path);
  const now=Date.now();
  const asset=await db(env,`SELECT a.*,g.expires FROM protected_assets a
    JOIN protected_grants g ON a.id=g.asset WHERE a.id=? AND g.member=? AND a.revoked=0 AND g.expires>?`,
    route[1],current.id,now).first<Asset>();
  if(!asset || asset.bytes<1 || asset.bytes>maxBytes || !digest.test(asset.sha256)) return reject(404,'not_found');
  if(route[2]==='lease' && request.method==='POST'){
    const { install }=await object(request);
    if(typeof install!=='string'||!uuid.test(install)) return reject(400,'invalid_install');
    const expires=Math.min(now+72*3600000,asset.expires,session.absolute_expiry);
    const payload=new TextEncoder().encode(JSON.stringify({
      iss:env.MEDIA_ISSUER,policy:env.MEDIA_POLICY,kid:env.MEDIA_KEY_ID,scope:'audio-download',
      member:current.id,session:session.id,install,trackId:asset.id,contentId:asset.id,mediaId:asset.id,
      version:asset.version,sha256:asset.sha256,bytes:asset.bytes,mime:'audio/mp4',
      issuedAt:now,expiresAt:expires,rightsExpiresAt:asset.expires,
    }));
    const secret=Uint8Array.from(atob(env.MEDIA_SIGNING_KEY),c=>c.charCodeAt(0));
    const key=await crypto.subtle.importKey('pkcs8',secret,'Ed25519',false,['sign']);
    const signature=await crypto.subtle.sign('Ed25519',key,payload);
    return json({payload:base64url(payload),signature:base64url(new Uint8Array(signature)),
      title:asset.title,durationMs:asset.duration_ms});
  }
  if(route[2]!=='bytes'||request.method!=='GET') return reject(404,'not_found');
  const etag='"'+asset.sha256+'"';
  if(request.headers.get('if-match')!==etag) return reject(412,'media_version_changed');
  const range=/^bytes=(\d{1,8})-(\d{1,8})$/.exec(request.headers.get('range')??'');
  const offset=Number(range?.[1]),end=Number(range?.[2]),length=end-offset+1;
  if(!range||offset>end||end>=asset.bytes||length>partBytes) {
    return json({error:{code:'invalid_range'}},416,{'content-range':'bytes */'+asset.bytes});
  }
  const item=await bucket.get(asset.object_key,{range:{offset,length},onlyIf:{etagMatches:asset.etag}});
  if(!item || !('body' in item) || item.size!==asset.bytes) return reject(404,'not_found');
  return new Response(item.body,{status:206,headers:{
    'content-type':'audio/mp4','content-length':String(length),'content-range':`bytes ${offset}-${end}/${asset.bytes}`,
    'cache-control':'private, no-store', 'etag':etag, 'accept-ranges':'bytes', 'x-content-type-options':'nosniff',
  }});
}
