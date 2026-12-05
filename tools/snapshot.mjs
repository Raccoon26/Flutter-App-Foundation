import {createHash} from 'node:crypto';
import {DatabaseSync,backup} from 'node:sqlite';
import {mkdir,mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sealArchive,openArchive,reapply} from './archive.mjs';

const digest=value=>createHash('sha256').update(value).digest('hex');
const json=value=>Buffer.from(JSON.stringify(value));

function hasTable(db,name){
  return Boolean(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name));
}
function assets(db){
  const community=hasTable(db,'media')?db.prepare("SELECT 'photo' kind,id AS key,bytes,NULL sha FROM media WHERE state='ready'").all():[];
  const protectedMedia=hasTable(db,'protected_assets')?db.prepare("SELECT 'protected' kind,object_key AS key,bytes,sha256 sha FROM protected_assets WHERE revoked=0").all():[];
  return [...community,...protectedMedia];
}

function verifyDatabase(db){
  if(db.prepare('PRAGMA quick_check').get().quick_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get()){
    throw new Error('Restored database failed SQLite validation');
  }
}

/** Quiesce application writes and object replacement while taking a snapshot. */
export async function sealSnapshot(folder,key,scope,{databaseFile,readObject,createdAt=Date.now()}){
  const temp=await mkdtemp(join(tmpdir(),'foundation-snapshot-'));
  const file=join(temp,'snapshot.sqlite');
  try{
    const source=new DatabaseSync(databaseFile,{readOnly:true});
    try{await backup(source,file);}finally{source.close();}
    const frozen=new DatabaseSync(file,{readOnly:true});
    let entries;
    try{verifyDatabase(frozen);entries=assets(frozen);}finally{frozen.close();}
    const files={'snapshot.sqlite':await readFile(file)};
    const index=[];
    let storedBytes=files['snapshot.sqlite'].length;
    for(const row of entries){
      const content=await readObject(row.kind,row.key);
      if(!(content instanceof Uint8Array)||content.length!==row.bytes) throw new Error('Missing snapshot object');
      const sha=digest(content);
      if(row.sha!==null&&sha!==row.sha) throw new Error('Snapshot object digest mismatch');
      const slot='object-'+sha;
      if(!Object.hasOwn(files,slot)){
        storedBytes+=content.byteLength;
        if(storedBytes>256*1024*1024) throw new Error('Snapshot exceeds archive capacity');
        files[slot]=content;
      }
      index.push({kind:row.kind,key:row.key,sha,bytes:row.bytes});
    }
    files['objects.json']=json(index);
    await sealArchive(folder,key,scope,files,{createdAt});
  }finally{await rm(temp,{recursive:true,force:true});}
}

/** A trusted operator supplies the newest separately stored journal digest. */
export async function restoreSnapshot(archive,destination,key,scope,{journal,expectedJournalDigest,firebaseProject}){
  if(!expectedJournalDigest||digest(json(journal))!==expectedJournalDigest) throw new Error('Journal head mismatch');
  const contents=await openArchive(archive,key,scope);
  const index=JSON.parse(contents['objects.json']);
  for(const row of index){
    const data=contents['object-'+row.sha];
    if(!data||data.length!==row.bytes||digest(data)!==row.sha) throw new Error('Corrupt snapshot object');
  }
  await mkdir(destination,{mode:0o700});
  try{
    const file=join(destination,'snapshot.sqlite');
    await writeFile(file,contents['snapshot.sqlite'],{mode:0o600,flag:'wx'});
    reapply(file,key,scope,journal,{firebaseProject});
    const db=new DatabaseSync(file);
    let retained;
    try{
      for(const table of ['sessions','staff_session','challenges','staff_invites','staff_approvals','push_devices','job_leases']){
        if(hasTable(db,table)) db.exec('DELETE FROM '+table);
      }
      verifyDatabase(db);
      retained=assets(db);
    }finally{db.close();}
    const slots=new Set();
    const restored=[];
    await mkdir(join(destination,'objects'),{mode:0o700});
    for(const asset of retained){
      const record=index.find(row=>row.kind===asset.kind&&row.key===asset.key&&row.bytes===asset.bytes);
      if(!record||(asset.sha!==null&&record.sha!==asset.sha)) throw new Error('Restored database references a missing object');
      if(!slots.has(record.sha)){
        await writeFile(join(destination,'objects',record.sha),contents['object-'+record.sha],{mode:0o600,flag:'wx'});
        slots.add(record.sha);
      }
      restored.push(record);
    }
    await writeFile(join(destination,'restore.json'),json({journal:expectedJournalDigest,objects:restored}),{mode:0o600,flag:'wx'});
  }catch(error){
    await rm(destination,{recursive:true,force:true});
    throw error;
  }
}
