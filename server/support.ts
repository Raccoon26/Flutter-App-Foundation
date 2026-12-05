export interface Env {
  DB: D1Database;
  MEDIA?: R2Bucket;
  DEV_MODE?: string;
  COMMUNITY?: string;
  COMMUNITY_BOARDS?: string;
  PHOTOS?: string;
  PUSH?: string;
  PUSH_TEST?: string;
  FCM_PROJECT?: string;
  FCM_TOKEN_PROVIDER?: Fetcher;
  PUSH_STORAGE_KEY?: string;
  ADMIN?: string;
  MEMBER_SERVICES?: string;
  ANNOUNCEMENTS?: string;
  COST_CONTROL?: string;
  COST_PROVIDER?: Fetcher;
  COST_PROVIDER_NAME?: string;
  COST_USAGE_SCOPE?: string;
  COST_RECONCILE_DAILY?: string;
  DAILY_MEDIA_REQUESTS?: string;
  DAILY_COMMUNITY_WRITES?: string;
  ADMIN_ORIGIN?: string;
  ADMIN_RP_ID?: string;
  ADMIN_ENROLL?: string;
  FIREBASE_EMULATOR?: string;
  FIREBASE_PROJECT?: string;
  FIREBASE_API_KEY?: string;
  FIREBASE_ADMIN_TOKEN_PROVIDER?: Fetcher;
  TERMS_VERSION?: string;
  PROTECTED_MEDIA?: string;
  MEDIA_SIGNING_KEY?: string;
  MEDIA_KEY_ID?: string;
  MEDIA_ISSUER?: string;
  MEDIA_POLICY?: string;
  PROTECTED_BUCKET?: R2Bucket;
  MEDIA_BUDGET?: string;
  MEDIA_ITEM_CAP?: string;
  MEDIA_MEMBER_CAP?: string;
  MEDIA_DIMENSION?: string;
}

export class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) { super(code); }
}

export const json = (body: unknown, status = 200, headers?: HeadersInit) =>
  Response.json(body, {status, headers: {'cache-control':'no-store', ...headers}});

export function reject(status: number, code: string): never {
  throw new HttpError(status, code);
}

export function db(env:Env, sql:string, ...args:(number|string|null)[]) {
  return env.DB.prepare(sql).bind(...args);
}

export function text(value: unknown, min: number, max: number) {
  if (typeof value !== 'string') return reject(400,'invalid_text');
  const normalized=value.trim().normalize('NFC');
  if (normalized.length < min || normalized.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(normalized)) {
    return reject(400,'invalid_text');
  }
  return normalized;
}

export function integer(value:unknown, fallback:number, maximum:number) {
  if (value == null) return fallback;
  const number=Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > maximum) return reject(400,'invalid_number');
  return number;
}

export async function bytes(request:Request, limit:number):Promise<ArrayBuffer> {
  const declared=request.headers.get('content-length');
  if (declared && Number(declared)>limit) return reject(413,'too_large');
  const reader=request.body?.getReader();
  if (!reader) return reject(400,'empty_body');
  const output=new Uint8Array(limit);
  let total=0;
  try {
    while (true) {
      const {value,done}=await reader.read();
      if (done) return output.buffer.slice(0,total);
      if (total+value.length>limit) {
        await reader.cancel();
        return reject(413,'too_large');
      }
      output.set(value,total);
      total+=value.length;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function object(request:Request):Promise<Record<string,unknown>> {
  const raw=await bytes(request,16_384);
  try {
    const parsed:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    if (!parsed || Array.isArray(parsed) || typeof parsed!=='object') return reject(400,'invalid_json');
    return parsed as Record<string,unknown>;
  } catch {
    return reject(400,'invalid_json');
  }
}

export const token = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), c => c.toString(16).padStart(2,'0')).join('');
export const hash = async (value:string) => {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), c=>c.toString(16).padStart(2,'0')).join('');
};
export const bearer = (r:Request) => /^Bearer ([0-9a-f]{64})$/.exec(r.headers.get('authorization')??'')?.[1];
export const fixedEqual = async (a:string,b:string) => {
  const h1=new TextEncoder().encode(await hash(a)), h2=new TextEncoder().encode(await hash(b));
  const subtle = crypto.subtle as typeof crypto.subtle & {timingSafeEqual(a: Uint8Array,b: Uint8Array): boolean};
  return subtle.timingSafeEqual(h1,h2);
};

export async function rate(env:Env, owner:string, limit:number) {
  const now=Math.floor(Date.now()/60_000);
  const row=await db(env,
    'INSERT INTO rate VALUES (?, ?, 1) ON CONFLICT(owner,window) DO UPDATE SET count=count+1 WHERE count<? RETURNING count',
    owner,now,limit).first();
  if (!row) reject(429,'rate_limited');
}
