import {createHash,generateKeyPairSync,randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {runtime} from './runtime.mjs';

const [app,device,fixtureFile]=process.argv.slice(2);
if(!app||!device||!fixtureFile) throw new Error('Expected generated app, simulator/emulator selector and synthetic AAC');
const android=device.startsWith('emulator-');
const fixture=await readFile(fixtureFile);
const asset=randomUUID();
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const mf=await runtime({community:false,photos:false,admin:false,protectedMedia:true,bindings:{
  MEDIA_SIGNING_KEY:privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),
  MEDIA_ISSUER:'fixture',MEDIA_POLICY:'fixture',MEDIA_KEY_ID:'fixture',
}});
const db=await mf.getD1Database('DB');
const object=await (await mf.getR2Bucket('PROTECTED_BUCKET')).put(asset,fixture);
await db.prepare('INSERT INTO protected_assets VALUES (?,?,?,?,?,?,?,?,0)')
  .bind(asset,asset,object.etag,createHash('sha256').update(fixture).digest('hex'),1,fixture.length,'Synthetic AAC',10000).run();
const control=createServer(async (request,response)=>{
  const finish=(status,value)=>{
    response.writeHead(status,{'content-type':'application/json'});
    response.end(JSON.stringify(value));
  };
  try{
    if(request.method!=='POST') return finish(405,{});
    if(request.url==='/allow'){
      let raw='';
      for await(const part of request){
        raw+=part;
        if(raw.length>300) return finish(413,{});
      }
      const {member}=JSON.parse(raw);
      await db.batch([
        db.prepare('UPDATE protected_assets SET revoked=0 WHERE id=?').bind(asset),
        db.prepare('INSERT OR REPLACE INTO protected_grants VALUES (?,?,?)').bind(asset,member,Date.now()+60000),
      ]);
    }else if(request.url==='/revoke'){
      await db.prepare('UPDATE protected_assets SET revoked=1 WHERE id=?').bind(asset).run();
    }else return finish(404,{});
    finish(200,{ok:true});
  }catch{
    finish(500,{});
  }
});
try{
  control.listen(0,'127.0.0.1');
  await once(control,'listening');
  const accessHost=android?'10.0.2.2':'127.0.0.1';
  const apiPort=(await mf.ready).port;
  const child=spawn(process.env.FLUTTER_BIN||'flutter',[
    'test','--no-pub','integration_test/protected_playback_test.dart','-d',device,
    '--dart-define=PROTECTED_FIXTURE_API=http://'+accessHost+':'+apiPort,
    '--dart-define=PROTECTED_FIXTURE_CONTROL=http://'+accessHost+':'+control.address().port,
    '--dart-define=PROTECTED_FIXTURE_KEY='+publicKey.export({format:'jwk'}).x,
    '--dart-define=PROTECTED_FIXTURE_TRACK='+asset,
  ],{cwd:resolve(app),stdio:'inherit'});
  const [code]=await once(child,'exit');
  process.exitCode=code??1;
}finally{
  control.closeAllConnections();
  control.close();
  await mf.dispose();
}
