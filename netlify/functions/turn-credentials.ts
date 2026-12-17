// Returns short-lived metered.ca TURN servers to signed-in users only,
// so the metered secret key never reaches the browser.
// Env (Netlify): METERED_APP_NAME, METERED_SECRET_KEY (secret), VITE_FIREBASE_API_KEY.

// Calls longer than this lose TURN relay: metered cuts credentials off hard at expiry.
const EXPIRY_SECONDS = 6 * 60 * 60;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Validates a Firebase ID token via the Auth REST API; returns the uid or null.
async function verifyFirebaseUser(idToken: string): Promise<string | null> {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${process.env.VITE_FIREBASE_API_KEY}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }) },
  );
  if (!res.ok) return null;
  const data = await res.json();
  return data.users?.[0]?.localId ?? null;
}

export default async (req: Request) => {
  const { METERED_APP_NAME: app, METERED_SECRET_KEY: secret } = process.env;
  if (!app || !secret || !process.env.VITE_FIREBASE_API_KEY) {
    return json({ error: 'TURN service not configured' }, 500);
  }

  const idToken = req.headers.get('authorization')?.replace(/^Bearer /, '');
  const uid = idToken ? await verifyFirebaseUser(idToken) : null;
  if (!uid) return json({ error: 'Unauthorized' }, 401);

  const base = `https://${app}.metered.live/api/v1/turn`;
  const created = await fetch(`${base}/credential?secretKey=${encodeURIComponent(secret)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiryInSeconds: EXPIRY_SECONDS, label: uid }),
  });
  if (!created.ok) return json({ error: 'Could not create TURN credential' }, 502);
  const { apiKey } = await created.json();

  const servers = await fetch(`${base}/credentials?apiKey=${encodeURIComponent(apiKey)}`);
  if (!servers.ok) return json({ error: 'Could not fetch TURN servers' }, 502);

  return json({ iceServers: await servers.json(), expiresAt: Date.now() + EXPIRY_SECONDS * 1000 });
};
