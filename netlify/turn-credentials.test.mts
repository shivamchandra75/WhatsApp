// Self-check with mocked Firebase/metered APIs. Run: node netlify/turn-credentials.test.mts
import assert from 'node:assert';
const fn = (await import('./functions/turn-credentials.ts')).default;
const calls: string[] = [];
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  calls.push(url);
  if (url.includes('accounts:lookup')) {
    const ok = JSON.parse(String(init!.body)).idToken === 'good';
    return new Response(JSON.stringify(ok ? { users: [{ localId: 'u1' }] } : {}), { status: ok ? 200 : 400 });
  }
  if (url.includes('/credential?')) { assert.equal(JSON.parse(String(init!.body)).label, 'u1'); return new Response(JSON.stringify({ apiKey: 'k1' })); }
  if (url.includes('/credentials?apiKey=k1')) return new Response(JSON.stringify([{ urls: 'turn:x:80', username: 'a', credential: 'b' }]));
  throw new Error('unexpected ' + url);
}) as typeof fetch;
const req = (h: Record<string, string> = {}) => new Request('https://x/.netlify/functions/turn-credentials', { headers: h });
assert.equal((await fn(req())).status, 500); // not configured
Object.assign(process.env, { METERED_APP_NAME: 'app', METERED_SECRET_KEY: 's', VITE_FIREBASE_API_KEY: 'f' });
assert.equal((await fn(req())).status, 401);
assert.equal((await fn(req({ authorization: 'Bearer bad' }))).status, 401);
assert.equal(calls.some(c => c.includes('metered')), false, 'no metered call for bad token');
const ok = await fn(req({ authorization: 'Bearer good' }));
assert.equal(ok.status, 200);
const body = await ok.json();
assert.equal(body.iceServers[0].urls, 'turn:x:80'); assert.ok(body.expiresAt > Date.now());
console.log('all function checks passed');
