import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {access,mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {sealArchive} from './archive.mjs';
import {pruneSnapshots} from './backup-retention.mjs';

test('retention plans and applies only to signed expired snapshots keeping verified restorable backups',async t=>{
  const root=await mkdtemp(join(tmpdir(),'foundation-retention-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const key=randomBytes(32),scope='dev.fixture.retention',now=1_800_000_000_000;
  const make=async(days,suffix)=>{
    const createdAt=now-days*86400000;
    const name='snapshot-'+createdAt+'-'+suffix.repeat(16);
    await sealArchive(join(root,name),key,scope,{'fixture.bin':Buffer.from('synthetic')},{createdAt});
    return name;
  };
  await mkdir(join(root,'keep-manually'));
  const newest=await make(1,'a'), old=await make(92,'b');
  const policy={now,keep:1,maxAgeDays:30};
  assert.deepEqual(await pruneSnapshots(root,key,scope,policy),{kept:[newest],eligible:[old],removed:[]});
  await access(join(root,old));
  assert.deepEqual((await pruneSnapshots(root,key,scope,{...policy,dryRun:false})).removed,[old]);
  await assert.rejects(access(join(root,old)));
  await access(join(root,'keep-manually'));
  const another=await make(60,'c');
  await writeFile(join(root,newest,'0-0'),Buffer.of(1,2,3));
  await assert.rejects(pruneSnapshots(root,key,scope,{...policy,dryRun:false}));
  await access(join(root,another));
});
