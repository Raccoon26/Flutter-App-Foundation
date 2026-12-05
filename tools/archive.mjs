import {createCipheriv,createDecipheriv,createHash,createHmac,hkdfSync,randomBytes,timingSafeEqual} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdir,lstat,readFile,writeFile,rm} from 'node:fs/promises';
import {resolve,relative,join,isAbsolute} from 'node:path';

const chunkSize=262144;
const sha256=(value)=>createHash('sha256').update(value).digest('hex');
const safeName=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}$/;
const maxArchive=256*1024*1024;
const json=(v)=>Buffer.from(JSON.stringify(v));
function keyFor(root,scope,role) {
  if(!(root instanceof Uint8Array)||root.length!==32||!safeName.test(scope)) throw new Error('Invalid archive key or scope');
  return Buffer.from(hkdfSync('sha256',root,Buffer.from(scope),role,32));
}
function sign(root,scope,role,value){return createHmac('sha256',keyFor(root,scope,role)).update(value).digest();}
function strictEqual(a,b){return a.length===b.length&&timingSafeEqual(a,b);}

export function signedJournal(root,scope,events){
  const payload=json(events);
  return {payload:payload.toString('base64'),signature:sign(root,scope,'recover',payload).toString('hex')};
}

export async function sealArchive(folder,root,scope,files,{createdAt=Date.now()}={}){
  const id=randomBytes(16).toString('hex');
  const key=keyFor(root,scope,'seal:'+id);
  const manifest={id,scope,createdAt,files:[]};
  let total=0;
  await mkdir(folder,{mode:0o700});
  try{
    for(const [name,data] of Object.entries(files)){
      if(!safeName.test(name)||!(data instanceof Uint8Array)||total+data.length>maxArchive) throw new Error('Invalid archive entry');
      total+=data.length;
      const file={name,size:data.length,sha:sha256(data),parts:[]};
      for(let offset=0;offset<data.length;offset+=chunkSize){
        const slot=manifest.files.length+'-'+file.parts.length;
        const nonce=randomBytes(12);
        const cipher=createCipheriv('aes-256-gcm',key,nonce);
        cipher.setAAD(json([scope,id,name,slot,file.size]));
        const sealed=Buffer.concat([nonce,cipher.update(data.subarray(offset,offset+chunkSize)),cipher.final(),cipher.getAuthTag()]);
        await writeFile(join(folder,slot),sealed,{flag:'wx',mode:0o600});
        file.parts.push(slot);
      }
      manifest.files.push(file);
    }
    const payload=json(manifest);
    await writeFile(join(folder,'manifest.json'),json({payload:payload.toString('base64'),signature:sign(root,scope,'manifest',payload).toString('hex')}),{flag:'wx',mode:0o600});
  }catch(error){
    await rm(folder,{recursive:true,force:true});
    throw error;
  }
}

async function checkedRead(folder,name,max){
  if(!safeName.test(name)) throw new Error('Unsafe archive entry');
  const file=resolve(folder,name), rel=relative(resolve(folder),file);
  if(isAbsolute(rel)||rel.startsWith('..')) throw new Error('Unsafe archive entry');
  const stat=await lstat(file);
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>max) throw new Error('Invalid archive entry');
  return readFile(file);
}

export async function inspectArchive(folder,root,scope){
  const summary=JSON.parse(await checkedRead(folder,'manifest.json',1024*1024));
  const payload=Buffer.from(summary.payload,'base64');
  if(!strictEqual(sign(root,scope,'manifest',payload),Buffer.from(summary.signature,'hex'))) throw new Error('Invalid archive signature');
  const manifest=JSON.parse(payload);
  if(manifest.scope!==scope||!/^[0-9a-f]{32}$/.test(manifest.id)||!Array.isArray(manifest.files)) throw new Error('Invalid archive metadata');
  return manifest;
}

export async function openArchive(folder,root,scope){
  const manifest=await inspectArchive(folder,root,scope);
  const key=keyFor(root,scope,'seal:'+manifest.id), result=Object.create(null);
  let total=0;
  for(const [fileIndex,file] of manifest.files.entries()){
    if(!safeName.test(file.name)||Object.hasOwn(result,file.name)||!Number.isSafeInteger(file.size)||file.size<0||total+file.size>maxArchive||file.parts.length!==Math.ceil(file.size/chunkSize)) throw new Error('Invalid archive manifest');
    const parts=[];
    for(const [index,slot] of file.parts.entries()){
      if(slot!==fileIndex+'-'+index) throw new Error('Invalid chunk order');
      const sealed=await checkedRead(folder,slot,chunkSize+28);
      if(sealed.length<28) throw new Error('Truncated archive');
      const decipher=createDecipheriv('aes-256-gcm',key,sealed.subarray(0,12));
      decipher.setAAD(json([scope,manifest.id,file.name,slot,file.size]));
      decipher.setAuthTag(sealed.subarray(-16));
      parts.push(Buffer.concat([decipher.update(sealed.subarray(12,-16)),decipher.final()]));
    }
    const combined=Buffer.concat(parts);
    if(combined.length!==file.size||(file.sha!==undefined&&sha256(combined)!==file.sha)) throw new Error('Truncated archive');
    result[file.name]=combined;total+=file.size;
  }
  return result;
}

/** Apply a verified post-snapshot ledger to an isolated restored database. */
export function reapply(dbFile,root,scope,journal,{firebaseProject}={}){
  if(firebaseProject!==undefined&&!/^[a-z0-9][a-z0-9-]{1,62}$/.test(firebaseProject)){
    throw new Error('Invalid provider project');
  }
  const payload=Buffer.from(journal.payload,'base64');
  if(payload.length>1024*1024||!strictEqual(sign(root,scope,'recover',payload),Buffer.from(journal.signature,'hex'))) throw new Error('Invalid journal');
  const events=JSON.parse(payload);
  if(!Array.isArray(events)) throw new Error('Invalid journal');
  const db=new DatabaseSync(dbFile);
  try{
    db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
    const hasTable=name=>Boolean(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name));
    const protect=hasTable('protected_assets')?db.prepare('UPDATE protected_assets SET revoked=1 WHERE id=?'):null;
    const eraseMarker=hasTable('deleted_login')?db.prepare('INSERT OR IGNORE INTO deleted_login VALUES (?)'):null;
    const credentials=eraseMarker?db.prepare('SELECT email,firebase_uid FROM members WHERE id=?'):null;
    const statement={
      erase:db.prepare('DELETE FROM members WHERE id=?'),
      hide:hasTable('posts')?db.prepare('UPDATE posts SET hidden=1 WHERE id=?'):null,
      suspend:db.prepare("UPDATE members SET status='suspended' WHERE id=?"),
      revoke:db.prepare('DELETE FROM sessions WHERE member=?'),
    };
    for(const record of events){
      if(!['erase','hide','suspend','revoke','revoke_media'].includes(record.kind)||typeof record.id!=='string'||record.id.length>64) throw new Error('Invalid journal event');
      if(record.kind==='revoke_media'){
        if(!protect) throw new Error('Missing protected asset schema');
        protect.run(record.id);
        continue;
      }
      if(record.kind==='erase'&&eraseMarker){
        const account=credentials.get(record.id);
        const marker=record.marker??(account?sha256(account.firebase_uid?'firebase:'+account.firebase_uid:'synthetic:'+account.email):null);
        if(typeof marker!=='string'||!/^[0-9a-f]{64}$/.test(marker)) throw new Error('Missing deletion marker');
        eraseMarker.run(marker);
        if(firebaseProject&&account?.firebase_uid&&hasTable('provider_deletions')){
          db.prepare('INSERT OR IGNORE INTO provider_deletions(id,project,uid,available) VALUES (?,?,?,0)')
            .run(marker,firebaseProject,account.firebase_uid);
        }
      }
      if(!statement[record.kind]) throw new Error('Missing journal schema');
      statement[record.kind].run(record.id);
      if(record.kind==='suspend') statement.revoke.run(record.id);
    }
    db.exec('COMMIT');
  }catch(error){db.exec('ROLLBACK');throw error;}
  finally{db.close();}
}
