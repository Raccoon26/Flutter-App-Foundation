import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as pause } from 'node:timers/promises';
import { runtime } from './runtime.mjs';

const chrome = process.env.FOUNDATION_CHROME;
if (!chrome) throw new Error('Set FOUNDATION_CHROME to a Chromium executable');
const profile = await mkdtemp(join(tmpdir(), 'foundation-admin-'));
const enroll = randomBytes(32).toString('hex');
let mf, browser, socket;
const server = createServer(async (request, response) => {
  try {
    const { pathname } = new URL(request.url, origin);
    if (pathname.startsWith('/staff/')) {
      const upstream = await mf.dispatchFetch(origin + pathname, {
        method: request.method, headers: request.headers,
        ...(request.method === 'GET' ? {} : { body: request, duplex: 'half' }),
      });
      response.writeHead(upstream.status, Object.fromEntries(upstream.headers));
      response.end(Buffer.from(await upstream.arrayBuffer()));
    } else {
      const file = pathname === '/' ? 'index.html' : 'assets/' + basename(pathname);
      const type = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html';
      response.writeHead(200, { 'content-type': type });
      response.end(await readFile(join('dist/admin', file)));
    }
  } catch {
    response.end();
  }
});

async function until(probe, message, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const value = await probe();
      if (value) return value;
    } catch {
      if (browser && browser.exitCode !== null) throw new Error('Chromium exited');
    }
    await pause(120);
  }
  throw new Error(message);
}

let origin;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://localhost:' + server.address().port;
  mf = await runtime({ announcements:true, bindings: { ADMIN_ORIGIN: origin, ADMIN_ENROLL: enroll } });
  browser = spawn(chrome, ['--headless', '--disable-sync', '--disable-background-networking',
    '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'],
  { stdio: 'ignore' });
  const port = await until(async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0],
    'Chromium debugging endpoint unavailable', 45000);
  const tab = await until(async () => (await fetch('http://127.0.0.1:' + port + '/json/list').then(r => r.json()))
    .find(target => target.type === 'page'), 'Chromium page unavailable');
  socket = new WebSocket(tab.webSocketDebuggerUrl);
  await once(socket, 'open');
  const waiting = new Map();
  let serial = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    const pending = waiting.get(message.id);
    if (pending) {
      waiting.delete(message.id);
      if (message.error) pending.reject(new Error(message.error.message));
      else pending.resolve(message.result);
    }
  });
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    waiting.set(++serial, { resolve, reject });
    socket.send(JSON.stringify({ id: serial, method, params }));
  });
  const evaluate = async expression => (await cdp('Runtime.evaluate', {
    expression, returnByValue: true, userGesture: true,
  })).result.value;
  await cdp('WebAuthn.enable');
  await cdp('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal',
    hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await cdp('Page.navigate', { url: origin });
  await until(() => evaluate("!!document.querySelector('input[type=password]')"), 'Admin sign-in page unavailable');
  await evaluate(`(() => {
    document.querySelector('details').open = true;
    document.querySelector('input[type=password]').focus();
  })()`);
  await cdp('Input.insertText', { text: enroll });
  const button = label =>
    `[...document.querySelectorAll('button')].find(x=>x.textContent===${JSON.stringify(label)})`;
  const click = async label => {
    await until(() => evaluate(`(() => { const node = ${button(label)}; return !!node && !node.disabled; })()`),
      'Staff action is disabled');
    const { x, y } = await evaluate(`(() => {
      const node = ${button(label)};
      node.scrollIntoView({block:'center'});
      const rect = node.getBoundingClientRect();
      return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
    })()`);
    await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };
  await click('Enroll passkey');
  const status = await until(() => evaluate("document.querySelector('[role=status]').textContent"), 'Passkey enrollment produced no status');
  assert.match(status, /^Passkey enrolled/, 'Unexpected result from local staff enrollment');
  await click('Sign in with a passkey');
  assert.ok(await until(() => evaluate("document.body.innerText.includes('Storage and audit')"), 'Staff dashboard unavailable'));
  for(const [label,value] of [['Announcement title','Synthetic operations notice'],['Announcement text','Fixture content']]){
    await evaluate(`[...document.querySelectorAll('label')].find(label=>label.textContent===${JSON.stringify(label)}).control.focus()`);
    await cdp('Input.insertText',{text:value});
  }
  await click('Publish announcement');
  await until(()=>evaluate("document.body.innerText.includes('Synthetic operations notice')"),'Published announcement unavailable');
  const db=await mf.getD1Database('DB');
  assert.equal((await db.prepare('SELECT state FROM announcements').first()).state,'published');
  await click('Sign out');
  await until(() => evaluate("document.body.innerText.includes('Staff access')"), 'Sign-out did not restore staff sign-in');
  console.log('PASS Chromium virtual passkey enroll, sign-in, dashboard, announcement publication and sign-out');
} finally {
  socket?.close();
  if (browser && browser.exitCode === null) {
    const closed = once(browser, 'close');
    browser.kill();
    await closed;
  }
  server.close();
  await mf?.dispose();
  await rm(profile, { recursive: true, force: true });
}
