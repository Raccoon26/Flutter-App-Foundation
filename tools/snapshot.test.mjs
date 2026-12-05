import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,readFile,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {signedJournal,openArchive} from './archive.mjs';
import {sealSnapshot,restoreSnapshot} from './snapshot.mjs';

const digest=data=>createHash('sha256').update(data).digest('hex');
test('snapshot deduplicates bytes and recovery removes erased and revoked records from isolated output',async t=>{
  const base=await mkdtemp(join(tmpdir(),'foundation-snapshot-test-'));
  t.after(()=>rm(base,{recursive:true,force:true}));
  const databaseFile=join(base,'source.sqlite'),archive=join(base,'backup'),target=join(base,'restored');
  const scope='dev.foundation.snapshot',key=randomBytes(32),data=Buffer.from('synthetic media');
  const source=new DatabaseSync(databaseFile);
  for(const file of ['core','community','media','protected']) source.exec(await readFile(new URL('../server/'+file+'.sql',import.meta.url),'utf8'));
  source.exec("INSERT INTO members(id,email,name) VALUES ('a','a@example.invalid','A'),('b','b@example.invalid','B'); INSERT INTO sessions VALUES('session','b',1)");
  source.exec("INSERT INTO posts(member,request_key,body,tags,created) VALUES ('a','fixture','Synthetic','[]',1)");
  source.prepare("INSERT INTO media VALUES ('photo','a',1,?,'ready',1)").run(data.length);
  source.prepare("INSERT INTO protected_assets VALUES ('asset','master','fixture',?,1,?,'Test',1,0)").run(digest(data),data.length);
  source.close();
  await sealSnapshot(archive,key,scope,{databaseFile,readObject:async()=>data});
  assert.equal(Object.keys(await openArchive(archive,key,scope)).filter(slot=>slot.startsWith('object-')).length,1);
  const journal=signedJournal(key,scope,[{kind:'hide',id:'1'},{kind:'erase',id:'a'},{kind:'revoke_media',id:'asset'}]);
  await assert.rejects(restoreSnapshot(archive,target,key,scope,{journal,expectedJournalDigest:'old'}),/head/);
  await restoreSnapshot(archive,target,key,scope,{journal,expectedJournalDigest:digest(JSON.stringify(journal))});
  assert.deepEqual(await readdir(join(target,'objects')),[]);
  const restored=new DatabaseSync(join(target,'snapshot.sqlite'),{readOnly:true});
  try{
    assert.equal(restored.prepare('SELECT count(*) AS n FROM posts').get().n,0);
    assert.equal(restored.prepare('SELECT marker FROM deleted_login').get().marker,digest('synthetic:a@example.invalid'));
    assert.equal(restored.prepare('SELECT count(*) AS n FROM sessions').get().n,0);
    assert.equal(restored.prepare('SELECT revoked FROM protected_assets').get().revoked,1);
  }finally{restored.close();}
});
