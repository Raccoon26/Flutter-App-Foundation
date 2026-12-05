import { HttpError, type Env, reject } from './support';

type Account = {
  localId: string;
  email: string;
  emailVerified: boolean;
  disabled?: boolean;
  validSince?: string;
};

function decode(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error('Invalid base64url');
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
}

function segment(value: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(decode(value)));
}

const keysEndpoint = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

export async function firebaseIdentity(env: Env, idToken: string) {
  const local = env.DEV_MODE === 'local';
  if (local ? env.FIREBASE_EMULATOR !== 'http://127.0.0.1:9099'
    : !env.FIREBASE_PROJECT || !env.FIREBASE_API_KEY) {
    return reject(404, 'not_found');
  }
  const project = local ? (env.FIREBASE_PROJECT ?? 'demo-foundation-auth') : env.FIREBASE_PROJECT!;
  const parts = idToken.split('.');
  const now = Math.floor(Date.now() / 1000);
  let claims: Record<string, unknown>;
  try {
    if (parts.length !== 3) throw new Error('Invalid JWT');
    const header = segment(parts[0]);
    claims = segment(parts[1]);
    if (claims.aud !== project || claims.iss !== 'https://securetoken.google.com/' + project ||
      typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128 ||
      typeof claims.exp !== 'number' || !Number.isSafeInteger(claims.exp) || claims.exp <= now ||
      typeof claims.iat !== 'number' || !Number.isSafeInteger(claims.iat) || claims.iat > now ||
      typeof claims.auth_time !== 'number' || !Number.isSafeInteger(claims.auth_time) ||
      claims.auth_time <= 0 || claims.auth_time > claims.iat) throw new Error('Invalid JWT claims');

    if (local) {
      if (header.alg !== 'none' || parts[2] !== '') throw new Error('Invalid emulator token');
    } else {
      if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('Invalid JWT algorithm');
      const response = await fetch(keysEndpoint, { signal: AbortSignal.timeout(4000) });
      if (!response.ok) return reject(503, 'firebase_keys_unavailable');
      const { keys } = await response.json() as { keys: (JsonWebKey & { kid?: string })[] };
      const jwk = keys.find(key => key.kid === header.kid && key.kty === 'RSA');
      if (!jwk) throw new Error('Unknown JWT key');
      const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
      if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, decode(parts[2]),
        new TextEncoder().encode(parts[0] + '.' + parts[1]))) throw new Error('Invalid JWT signature');
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    return reject(401, 'firebase_identity_invalid');
  }

  const api = new URL('https://identitytoolkit.googleapis.com/v1/accounts:lookup');
  api.searchParams.set('key', local ? 'foundation-emulator' : env.FIREBASE_API_KEY!);
  const target = local ? env.FIREBASE_EMULATOR + '/' + api.host + api.pathname + api.search : api.href;
  const result = await fetch(target, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken }), signal: AbortSignal.timeout(4000),
  });
  if (!result.ok) return reject(result.status >= 500 ? 503 : 401, 'firebase_identity_invalid');
  const account = (await result.json() as { users?: Account[] }).users?.[0];
  if (!account?.emailVerified || account.disabled || account.localId !== claims.sub ||
    typeof account.email !== 'string' || (local && !/^[^@]+@example\.invalid$/.test(account.email)) ||
    (account.validSince && (!/^\d+$/.test(account.validSince) || claims.auth_time < Number(account.validSince)))) {
    return reject(403, local ? 'verified_synthetic_identity_required' : 'verified_identity_required');
  }
  return { uid: account.localId, email: account.email.toLowerCase(), authenticatedAt: claims.auth_time };
}
