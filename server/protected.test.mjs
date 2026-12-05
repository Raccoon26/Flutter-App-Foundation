import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync, randomUUID, verify} from 'node:crypto';
import test from 'node:test';
import {runtime} from '../tools/runtime.mjs';

test('private R2 parts require live rights and leases bind the signed account and installation', async t => {
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const mf=await runtime({community:false,photos:false,admin:false,protectedMedia:true,bindings:{
    MEDIA_SIGNING_KEY:privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),
    MEDIA_ISSUER:'foundation-test',MEDIA_POLICY:'test-v1',MEDIA_KEY_ID:'fixture',
  }});
  t.after(()=>mf.dispose());
  const id=randomUUID(),install=randomUUID();
  const raw=Buffer.from('synthetic range test');
  const sha256=createHash('sha256').update(raw).digest('hex');
  const bucket=await mf.getR2Bucket('PROTECTED_BUCKET'), object=await bucket.put('track-fixture',raw);
  const db=await mf.getD1Database('DB');
  const request=(path,options={})=>mf.dispatchFetch('http://localhost'+path,options);
  const login=async name => {
    const response=await request('/v1/session/synthetic',{method:'POST',body:JSON.stringify({email:name+'@example.invalid'})});
    assert.equal(response.status,201);
    return response.json();
  };
  const a=await login('allowed'),b=await login('denied');
  await db.prepare('INSERT INTO protected_assets VALUES (?,?,?,?,?,?,?,?,0)')
    .bind(id,'track-fixture',object.etag,sha256,1,raw.length,'Fixture',300).run();
  await db.prepare('INSERT INTO protected_grants VALUES (?,?,?)').bind(id,a.id,Date.now()+60000).run();
  const lease=who=>request('/v1/protected/'+id+'/lease',{method:'POST',headers:{authorization:'Bearer '+who.access},body:JSON.stringify({install})});
  assert.equal((await lease(b)).status,404);
  const issued=await lease(a);
  assert.equal(issued.status,200);
  const envelope=await issued.json(), payload=Buffer.from(envelope.payload,'base64url');
  assert.ok(verify(null,payload,publicKey,Buffer.from(envelope.signature,'base64url')));
  const claims=JSON.parse(payload);
  assert.equal(claims.member,a.id);
  assert.equal(claims.session,a.sessionId);
  assert.equal(claims.install,install);
  assert.equal(claims.expiresAt,claims.rightsExpiresAt);
  const part=(range,tag='"'+sha256+'"')=>request('/v1/protected/'+id+'/bytes',{headers:{authorization:'Bearer '+a.access,range,'if-match':tag}});
  assert.equal((await part('bytes=0-1,3-4')).status,416);
  assert.equal((await part('bytes=0-3','"stale"')).status,412);
  const first=await part('bytes=0-3');
  assert.equal(first.status,206);
  assert.equal(first.headers.get('content-range'),'bytes 0-3/'+raw.length);
  assert.deepEqual(Buffer.from(await first.arrayBuffer()),raw.subarray(0,4));
  const last=await part('bytes=4-'+(raw.length-1));
  assert.deepEqual(Buffer.from(await last.arrayBuffer()),raw.subarray(4));
  await db.prepare('UPDATE protected_assets SET revoked=1 WHERE id=?').bind(id).run();
  assert.equal((await lease(a)).status,404);
  assert.equal((await part('bytes=0-3')).status,404);
});
