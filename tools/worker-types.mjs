import { generateRuntimeTypes } from '@cloudflare/runtime-types';
import { mkdir, writeFile } from 'node:fs/promises';
const date='2026-11-30';
const result=await generateRuntimeTypes({compatibilityDate:date});
await mkdir('dist',{recursive:true});
await writeFile('dist/cloudflare.d.ts',result.runtimeHeader+'\n'+result.runtimeTypes);
