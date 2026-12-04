import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFile } from 'node:fs/promises';

export async function runtime({ port=0, folder=false, community=true, photos=true, admin=true, bindings={} } = {}) {
  if (photos && !community) throw new Error('The photo-post API requires Community');
  const mf = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    scriptPath: 'dist/worker.mjs',
    compatibilityDate: '2026-11-30',
    host: '127.0.0.1', port,
    d1Databases: { DB: 'foundation-local-db' }, resourcePersistencePath:folder || undefined,
    ...(photos ? { r2Buckets: { MEDIA: 'foundation-local-media' } } : {}),
    bindings: { DEV_MODE:'local', COMMUNITY:community?'1':'0', PHOTOS:photos?'1':'0', ADMIN:admin?'1':'0',
      ADMIN_ORIGIN:'http://localhost:8790', ADMIN_RP_ID:'localhost',
      MEDIA_BUDGET:'8388608', MEDIA_DIMENSION:'2048', MEDIA_ITEM_CAP:'1000000', ...bindings },
    outboundService: async (request) => {
      const target = new URL(request.url);
      if (bindings.FIREBASE_EMULATOR === 'http://127.0.0.1:9099' && target.origin === bindings.FIREBASE_EMULATOR) {
        return globalThis.fetch(new Request(request.url, {method:request.method,headers:request.headers,body:request.body,duplex:'half'}));
      }
      return new Response('Network disabled',{status:403});
    },
  }));
  try {
    const db=await mf.getD1Database('DB');
    for (const name of ['core', ...(community?['community']:[]), ...(photos?['media']:[]), ...(admin?['admin']:[])]) {
      const sql=await readFile(new URL(`../server/${name}.sql`,import.meta.url),'utf8');
      await db.batch(sql.split(';').map(statement=>statement.trim()).filter(Boolean).map(statement=>db.prepare(statement)));
    }
    return mf;
  } catch(error) {
    await mf.dispose();
    throw error;
  }
}
