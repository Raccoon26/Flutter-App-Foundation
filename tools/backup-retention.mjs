import { randomBytes } from 'node:crypto';
import { lstat, open, readdir, rename, rm, unlink } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { inspectArchive, openArchive } from './archive.mjs';
import { sealSnapshot } from './snapshot.mjs';

const namePattern=/^snapshot-(\d{13})-[a-f0-9]{16}$/;
const pendingPattern=/^\.retiring-(snapshot-\d{13}-[a-f0-9]{16})$/;

export async function rotateSnapshot(directory,key,scope,input,
  {maxAgeDays=30,keep=3,now=Date.now()}={}){
  const name='snapshot-'+now+'-'+randomBytes(8).toString('hex');
  if(!namePattern.test(name)) throw new Error('Invalid snapshot date');
  const path=join(directory,name);
  await sealSnapshot(path,key,scope,{...input,createdAt:now});
  const retention=await pruneSnapshots(directory,key,scope,{maxAgeDays,keep,now,dryRun:false});
  return {snapshot:path,retention};
}

/** Only remove correctly named, signed snapshots under the configured root. */
export async function pruneSnapshots(directory,key,scope,
  {maxAgeDays=30,keep=3,now=Date.now(),dryRun=true}={}){
  if(!Number.isSafeInteger(maxAgeDays)||maxAgeDays<1||maxAgeDays>3650||
    !Number.isSafeInteger(keep)||keep<1||keep>100||!Number.isSafeInteger(now)){
    throw new Error('Invalid retention policy');
  }
  const root=resolve(directory);
  if(!(await lstat(root)).isDirectory()) throw new Error('Expected a real snapshot directory');
  const lockPath=join(root,'.retention.lock');
  const lock=await open(lockPath,'wx',0o600);
  try{
    const directories=await readdir(root,{withFileTypes:true});
    const valid=[],pending=[];
    for(const entry of directories){
      if(!entry.isDirectory()) continue;
      const retiring=pendingPattern.exec(entry.name);
      const dated=namePattern.exec(retiring?.[1]??entry.name);
      if(!dated) continue;
      const path=join(root,entry.name);
      const manifest=await inspectArchive(path,key,scope);
      if(manifest.createdAt!==Number(dated[1])) throw new Error('Snapshot date mismatch');
      (retiring?pending:valid).push({path,name:entry.name,createdAt:manifest.createdAt});
    }
    valid.sort((a,b)=>b.createdAt-a.createdAt||a.name.localeCompare(b.name));
    const kept=valid.slice(0,keep);
    if(kept.length<keep) return {kept:kept.map(item=>item.name),eligible:[],removed:[]};
    const expired=valid.slice(keep).filter(item=>item.createdAt<now-maxAgeDays*86400000);
    if(!dryRun&&(expired.length||pending.length)){
      // Verify the retained contents before retiring another recovery copy.
      for(const item of kept) await openArchive(item.path,key,scope);
      for(const item of pending) await rm(item.path,{recursive:true});
      for(const item of expired){
        const staged=join(root,'.retiring-'+item.name);
        await rename(item.path,staged);
        await rm(staged,{recursive:true});
      }
    }
    const eligible=[...pending,...expired].map(item=>item.name);
    return {kept:kept.map(item=>item.name),eligible,removed:dryRun?[]:eligible};
  }finally{
    await lock.close();
    await unlink(lockPath);
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const {values}=parseArgs({options:{
    directory:{type:'string'},scope:{type:'string'},keep:{type:'string'},'max-age-days':{type:'string'},apply:{type:'boolean'},
  }});
  const raw=process.env.FOUNDATION_BACKUP_KEY_HEX??'';
  if(!values.directory||!values.scope||!/^[a-f0-9]{64}$/.test(raw)) throw new Error('Retention requires a directory, scope and protected key environment');
  const result=await pruneSnapshots(values.directory,Buffer.from(raw,'hex'),values.scope,{
    keep:Number(values.keep??3),maxAgeDays:Number(values['max-age-days']??30),dryRun:!values.apply,
  });
  process.stdout.write(JSON.stringify(result)+'\n');
}
