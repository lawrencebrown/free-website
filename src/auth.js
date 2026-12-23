// Sign-in with one password, kept in the ADMIN_PASSWORD secret.
// A session is a random token in a cookie. The database keeps only a hash of it, keyed with the
// password, so changing the password signs everyone out.
const COOKIE = '__Host-session';
const DAYS = 30;
const WINDOW = 15 * 60_000;
const TRIES = 10;
export const MIN_PASSWORD = 12;

const encoder = new TextEncoder();
const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
async function keyed(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encoder.encode(value)));
}

export const hasPassword = env => typeof env.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.length >= MIN_PASSWORD;

/** Whose tries to count together. One home or phone has a whole block of IPv6 addresses, so count the block. */
export function network(ip) {
  if (!ip.includes(':')) return ip;
  const [start, end] = ip.toLowerCase().split('::').map(part => part.split(':').filter(Boolean));
  const groups = end ? [...start, ...Array(Math.max(8 - start.length - end.length, 0)).fill('0'), ...end] : start;
  return `${groups.slice(0, 4).map(group => group.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

/** Returns a cookie, 'wrong' or 'wait'. */
export async function signIn(env, request, password) {
  const ip = network(request.headers.get('CF-Connecting-IP') ?? 'local');
  const at = Date.now();
  // Count this try before checking it, so many at once can't slip past the limit.
  // Tries past the limit aren't written down. Otherwise someone could use up the day's free database writes.
  const [, , tries] = await env.DB.batch([
    env.DB.prepare('DELETE FROM attempts WHERE at < ?').bind(at - WINDOW),
    env.DB.prepare('INSERT INTO attempts (ip, at) SELECT ?1, ?2 WHERE (SELECT count(*) FROM attempts WHERE ip = ?1) <= ?3').bind(ip, at, TRIES),
    env.DB.prepare('SELECT count(*) AS n FROM attempts WHERE ip = ?').bind(ip)
  ]);
  if (tries.results[0].n > TRIES) return 'wait';
  // Comparing keyed hashes takes the same time however much of the password is right.
  const salt = crypto.randomUUID();
  if (await keyed(salt, String(password ?? '')) !== await keyed(salt, env.ADMIN_PASSWORD)) return 'wrong';

  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.batch([
    env.DB.prepare('DELETE FROM attempts WHERE ip = ?').bind(ip),
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(at),
    env.DB.prepare('INSERT INTO sessions (hash, expires) VALUES (?, ?)').bind(await keyed(env.ADMIN_PASSWORD, token), at + DAYS * 86_400_000)
  ]);
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DAYS * 86_400}`;
}

const tokenOf = request => request.headers.get('Cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f]{64})(?:;|$)`))?.[1];

export async function isSignedIn(env, request) {
  const token = tokenOf(request);
  if (!token || !hasPassword(env)) return false;
  return !!await env.DB.prepare('SELECT 1 FROM sessions WHERE hash = ? AND expires > ?')
    .bind(await keyed(env.ADMIN_PASSWORD, token), Date.now()).first();
}

export async function signOut(env, request) {
  const token = tokenOf(request);
  if (token && hasPassword(env)) {
    await env.DB.prepare('DELETE FROM sessions WHERE hash = ?').bind(await keyed(env.ADMIN_PASSWORD, token)).run();
  }
  return `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}
