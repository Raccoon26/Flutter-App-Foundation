import { runtime } from './runtime.mjs';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile, readFile } from 'node:fs/promises';

const folder = '.local/worker';
await mkdir(folder, { recursive:true, mode:0o700 });
const localKey = async (name) => {
  const path = `${folder}/${name}`;
  await writeFile(path, randomBytes(32).toString('hex'), {mode:0o600,flag:'wx'}).catch(error => {
    if(error.code!=='EEXIST') throw error;
  });
  return readFile(path, 'utf8');
};
const mf=await runtime({folder,port:Number(process.env.FOUNDATION_PORT??8787),bindings:{
  ADMIN_ORIGIN:'http://127.0.0.1:8790', ADMIN_RP_ID:'127.0.0.1',
  ADMIN_ENROLL:await localKey('admin-enroll.key'),
  ...(process.env.FOUNDATION_FIREBASE_EMULATOR==='1' ? {FIREBASE_EMULATOR:'http://127.0.0.1:9099'} : {}),
}});
console.log(`Local-only Foundation API ${await mf.ready}`);
for (const event of ['SIGINT','SIGTERM']) process.once(event, async () => {
  await mf.dispose();
  process.exitCode=0;
});
