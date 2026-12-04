import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {sealArchive,openArchive,signedJournal,reapply} from './archive.mjs';

test('multi-chunk encrypted archive detects tampering and namespace changes',async t=>{
  const privateDir=await mkdtemp(join(tmpdir(),'foundation-archive-'));
  t.after(()=>rm(privateDir,{recursive:true,force:true}));
  const folder=join(privateDir,'backup');
  const key=randomBytes(32);
  const sample=randomBytes(300000);
  await sealArchive(folder,key,'dev.foundation.test',{'media.bin':sample});
  const result=await openArchive(folder,key,'dev.foundation.test');
  assert.deepEqual(result['media.bin'],sample);
  await assert.rejects(openArchive(folder,key,'dev.foundation.other'),/signature/);
  const path=join(folder,'0-1');
  const changed=await readFile(path);changed[15]^=8;await writeFile(path,changed);
  await assert.rejects(openArchive(folder,key,'dev.foundation.test'));
});

test('a signed restore ledger reapplies hidden, deleted and revoked state',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'foundation-recovery-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,'copy.sqlite'),db=new DatabaseSync(path), key=randomBytes(32),scope='dev.foundation.test';
  const source=new URL('../server/',import.meta.url);
  for(const file of ['core','community']) db.exec(await readFile(new URL(file+'.sql',source),'utf8'));
  db.exec("INSERT INTO members(id,email,name) VALUES('m','m@example.invalid','Synthetic'),('n','n@example.invalid','Synthetic2'); INSERT INTO posts(member,request_key,body,tags,created) VALUES('m','k','Test','[]',1); INSERT INTO sessions VALUES('secret','m',0)");
  db.close();
  const ledger=signedJournal(key,scope,[{kind:'hide',id:'1'},{kind:'erase',id:'n'},{kind:'revoke',id:'m'}]);
  reapply(path,key,scope,ledger);
  const restored=new DatabaseSync(path);
  try{
    assert.equal(restored.prepare('SELECT hidden FROM posts').get().hidden,1);
    assert.equal(restored.prepare('SELECT count(*) hits FROM members').get().hits,1);
    assert.equal(restored.prepare('SELECT count(*) hits FROM sessions').get().hits,0);
  } finally{restored.close();}
});
