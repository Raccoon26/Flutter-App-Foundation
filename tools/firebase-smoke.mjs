import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { runtime } from './runtime.mjs';

const origin = 'http://127.0.0.1:9099';
const identity = origin + '/identitytoolkit.googleapis.com/v1/accounts:';
const key = '?key=foundation-emulator';
const send = (url, body) => fetch(url, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
const email = randomUUID() + '@example.invalid';
const password = randomUUID();
const signUp = await send(identity + 'signUp' + key, { email, password, returnSecureToken: true });
assert.equal(signUp.status, 200);
const initial = await signUp.json();
const mf = await runtime({ community: false, photos: false, admin: false, bindings: { FIREBASE_EMULATOR: origin } });
const exchange = async idToken => mf.dispatchFetch('http://localhost/v1/session/firebase', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ idToken }),
});
try {
  assert.equal((await exchange(initial.idToken)).status, 403);
  const request = await send(identity + 'sendOobCode' + key, {
    requestType: 'VERIFY_EMAIL', idToken: initial.idToken,
  });
  assert.equal(request.status, 200);
  const codes = await fetch(origin + '/emulator/v1/projects/demo-foundation-auth/oobCodes').then(r => r.json());
  const verification = codes.oobCodes.find(item => item.email === email && item.requestType === 'VERIFY_EMAIL');
  assert.ok(verification);
  assert.equal((await send(identity + 'update' + key, { oobCode: verification.oobCode })).status, 200);
  const login = await send(identity + 'signInWithPassword' + key, { email, password, returnSecureToken: true });
  assert.equal(login.status, 200);
  const exchanged = await exchange((await login.json()).idToken);
  assert.equal(exchanged.status, 201);
  const { access } = await exchanged.json();
  const profile = await mf.dispatchFetch('http://localhost/v1/me', { headers: { authorization: 'Bearer ' + access } });
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).email, email);
  console.log('PASS Firebase Emulator signup, verification and D1 session handoff');
} finally {
  await mf.dispose();
}
