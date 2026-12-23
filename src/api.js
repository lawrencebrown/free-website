// /api/* for the editing page (public/admin/).
import { clean, FIXED, isPictureId, isSample, pageSlug, problems, slugify, tooBig } from '../public/admin/model.js';
import { build, cleanAnswers, pageDoc } from '../public/admin/setup.js';
import { hasKey, hasPassword, isSignedIn, keyMade, makeKey, MIN_PASSWORD, removeKey, signIn, signOut } from './auth.js';
import { toHtml } from './markdown.js';
import { page } from './render.js';
import * as store from './store.js';

const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
const fail = (status, error, extra) => json({ error, ...extra }, status);
const CONFLICT = 'This was changed in another tab or on another device. Reload the page to see the latest version.';
const MAX_PICTURE = 5 * 1024 * 1024;
const SIZES = ['small', 'large'];

/** What the Obsidian plugin's key can do: read, write and publish articles, and add pictures. */
const allowed = (method, name, id, action) => (name === 'items'
  ? ['GET', 'POST'].includes(method) && !id || ['GET', 'PUT'].includes(method) && !action || method === 'POST' && action === 'publish'
  : name === 'pictures' && !!id && ['GET', 'PUT', 'POST'].includes(method));

export async function handleApi(request, env, url) {
  const { method } = request;
  const [name, id, action] = url.pathname.slice('/api/'.length).split('/');
  const route = `${method} ${name}`;
  // Only this site's own pages can make changes. A key is never sent by a browser on its own, so it can't be misused that way.
  const byKey = request.headers.has('Authorization');
  // The browser sets both of these headers and a page can't change them. A preview link can put the site behind another
  // address, so its own requests don't match by Origin, but they are still marked as coming from the same place.
  const ownPage = request.headers.get('Origin') === url.origin || request.headers.get('Sec-Fetch-Site') === 'same-origin';
  if (!byKey && method !== 'GET' && !ownPage) return fail(403, 'This only works from the website’s own editing page. Open /admin/ and try again.');
  const body = async () => {
    const value = await request.json().catch(() => null);
    return value && typeof value === 'object' ? value : {};
  };

  if (route === 'POST login') {
    if (!hasPassword(env)) return fail(503, 'No password is set.', { setup: MIN_PASSWORD });
    if (Number(request.headers.get('Content-Length')) > 10_000) return fail(413, 'That password is too long.');
    const result = await signIn(env, request, (await body()).password);
    if (result === 'wait') return fail(429, 'Too many tries. Wait 15 minutes, then try again.');
    if (result === 'wrong') return fail(401, 'That password isn’t right.');
    return json({ ok: true }, 200, { 'Set-Cookie': result });
  }
  if (route === 'POST logout') return json({ ok: true }, 200, { 'Set-Cookie': await signOut(env, request) });
  if (!hasPassword(env)) return fail(503, 'No password is set.', { setup: MIN_PASSWORD });
  if (byKey) {
    if (!await hasKey(env, request)) return fail(401, 'This connection no longer works. Make a new connection code in Settings on your website.');
    if (!allowed(method, name, id, action)) return fail(403, 'Obsidian can’t do that. Use the editing page.');
  } else if (!await isSignedIn(env, request)) return fail(401, 'Sign in first.');

  const db = env.DB;
  const posts = items => (byKey ? items.filter(entry => entry.kind === 'post') : items);
  if (route === 'GET items' && !id) return json({ items: posts(await store.all(db)), name: (await store.get(db, 'settings')).live.name, setup: byKey ? undefined : await store.setupState(db) });
  if (route === 'POST items' && !id) {
    const { kind, title, id: chosen, start } = await body();
    if (!(byKey ? ['post'] : ['page', 'post']).includes(kind)) return fail(400, 'Choose a page or an article.');
    if (chosen !== undefined && !/^[\w-]{1,64}$/.test(chosen)) return fail(400, 'That id can’t be used.');
    const made = await store.create(db, kind, title, chosen, kind === 'page' && Object.hasOwn(pageDoc, start) ? pageDoc[start]() : undefined);
    return made.kind === kind ? json(made) : fail(400, 'That id can’t be used.');
  }
  if (name === 'items' && id) return item(request, env, id, action, body, byKey);

  if (route === 'POST order') {
    const { ids } = await body();
    if (!Array.isArray(ids) || ids.some(value => typeof value !== 'string')) return fail(400, 'That order can’t be read.');
    await store.reorder(db, ids);
    return json({ ok: true });
  }
  if (route === 'POST markdown') {
    const { texts } = await body();
    return json({ html: (Array.isArray(texts) ? texts.slice(0, 400) : []).map(text => toHtml(String(text))) });
  }
  if (name === 'pictures') return picture(request, env, id, action, body, byKey);
  if (route === 'GET key') return json({ made: await keyMade(env) });
  if (route === 'POST key') return json({ key: await makeKey(env) });
  if (route === 'DELETE key') return await removeKey(env) && json({ ok: true });

  if (route === 'GET setup') return json({ setup: await store.setupState(db), answers: await store.setupAnswers(db) });
  if (route === 'POST setup') {
    const { answers: sent, show } = await body();
    const answers = cleanAnswers(sent);
    if (id === 'skip') return await store.skipSetup(db) && json({ ok: true });
    const built = build(answers);
    if (id === 'preview') {
      const site = store.loadStarter('page', show === 'articles' ? 'articles' : '', store.liveItems(built));
      return json({ html: page(site, site.item, site.item.live, url.origin, { noindex: true }) });
    }
    if (!id) return await store.applySetup(db, built, answers) ? json({ ok: true }) : fail(409, 'You have already changed something on this site, so the setup would replace your words. Use Pages and Settings instead.');
  }
  if (route === 'GET export') return json(await store.exportAll(db));
  if (route === 'POST import') return restore(db, await body());
  return fail(404, 'Not found.');
}

async function item(request, env, id, action, body, byKey) {
  const db = env.DB;
  const found = await store.get(db, id);
  if (!found || (byKey && found.kind !== 'post')) return fail(404, 'This page no longer exists.');
  const { method } = request;
  if (method === 'GET' && !action) return json(found);
  if (method === 'GET' && action === 'history') return json({ versions: await store.history(db, id) });

  const sent = await body();
  const { rev } = sent;
  if (!Number.isInteger(rev)) return fail(400, 'Reload the page and try again.');
  const done = async ok => (ok ? json(await store.get(db, id)) : fail(409, CONFLICT, { conflict: true }));
  const fixed = id === 'settings' || id in FIXED;

  if (method === 'PUT' && !action) {
    const big = tooBig(sent.doc);
    if (big) return fail(413, big);
    const doc = clean(found.kind, sent.doc);
    if (JSON.stringify(doc).length > 900_000) return fail(413, 'This page is too long. Split it into two.');
    return done(await store.saveDraft(db, found, rev, doc));
  }
  if (method === 'POST' && action === 'publish') {
    const doc = found.draft ?? found.live;
    const checked = await store.checkWithSite(db, found, doc);
    const fix = [...problems(found.kind, doc), ...checked.problems];
    if (fix.length) return fail(422, fix.join(' '), { problems: fix });
    return await store.publish(db, found, rev, doc) ? json({ ...await store.get(db, id), notes: checked.notes, unlisted: checked.unlisted }) : done(false);
  }
  if (method === 'POST' && action === 'discard') return done(await store.discardDraft(db, found, rev));
  if (method === 'POST' && action === 'restore') {
    const doc = await store.version(db, id, Number(sent.n));
    return doc ? done(await store.saveDraft(db, found, rev, clean(found.kind, doc))) : fail(404, 'That version no longer exists.');
  }
  if (method === 'POST' && action === 'unpublish' && !fixed) return done(await store.unpublish(db, found, rev));
  if (method === 'DELETE' && !action && !fixed) {
    return await store.remove(db, found, rev) ? json({ ok: true }) : fail(409, CONFLICT, { conflict: true });
  }
  return fail(405, 'That can’t be done here.');
}

const isWebp = bytes => String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP';
const isJpeg = bytes => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

// The browser resizes a picture, sends each size (PUT), then its details (POST).
async function picture(request, env, id, action, body, byKey) {
  const { method } = request;
  if (method === 'GET' && !id) return json({ pictures: await store.pictures(env.DB) });
  if (!id || isSample(id) || !isPictureId(id)) return fail(400, 'That isn’t a picture.');
  if (method === 'GET' && !action) {
    const found = await store.pictureOf(env.DB, id);
    return found ? json(found) : fail(404, 'That picture isn’t here.');
  }
  // Obsidian can add pictures but not change ones that are already here.
  if (byKey && await store.pictureOf(env.DB, id)) return fail(409, 'That picture is already here.');
  if (method === 'PUT' && SIZES.includes(action)) {
    if (Number(request.headers.get('Content-Length')) > MAX_PICTURE) return fail(413, 'That picture is too big.');
    const bytes = new Uint8Array(await request.arrayBuffer());
    const type = isWebp(bytes) ? 'image/webp' : isJpeg(bytes) ? 'image/jpeg' : null;
    if (!type || bytes.length > MAX_PICTURE) return fail(400, 'That picture couldn’t be read. Try a JPEG or PNG.');
    try {
      await env.PICTURES.put(`${id}/${action}`, bytes, { metadata: { type } });
    } catch (error) {
      console.error(error);
      return fail(503, 'Cloudflare couldn’t keep a picture just now. The free plan takes about 500 new pictures a day, so if you have added a lot, carry on tomorrow. If not, try again in a minute.');
    }
    return json({ ok: true });
  }
  if (method === 'POST' && !action) {
    const { name, alt, w, h } = await body();
    if (![w, h].every(n => Number.isInteger(n) && n > 0 && n <= 10000)) return fail(400, 'That picture couldn’t be read.');
    const entry = { id, w, h, name: String(name ?? '').slice(0, 200), alt: String(alt ?? '').slice(0, 300) };
    await store.addPicture(env.DB, entry);
    return json(entry);
  }
  if (method === 'DELETE' && !action) {
    const uses = await store.usesOf(env.DB, id);
    if (uses.length) return fail(409, `This picture is used in ${uses.join(', ')}. Take it out there first.`);
    await store.removePicture(env.DB, id);
    await Promise.all(SIZES.map(size => env.PICTURES.delete(`${id}/${size}`)));
    return json({ ok: true });
  }
  return fail(405, 'That can’t be done here.');
}

async function restore(db, backup) {
  const bad = why => fail(400, `This backup can’t be used: ${why} Nothing was changed.`);
  if (backup.format !== 'free-website-1' || !Array.isArray(backup.items)) return bad('it isn’t a file from this site’s Download a backup.');
  const seen = new Set();
  const addresses = new Set();
  const items = [];
  for (const [index, entry] of backup.items.entries()) {
    const { id, kind } = entry ?? {};
    if (typeof id !== 'string' || !/^[\w-]{1,64}$/.test(id) || seen.has(id)) return bad('a page is repeated or has no id.');
    if (!['page', 'post', 'settings'].includes(kind) || (kind === 'settings') !== (id === 'settings')) return bad('it has a page of an unknown kind.');
    if (id in FIXED && kind !== 'page') return bad('the home or articles page is damaged.');
    seen.add(id);
    const live = entry.live ? clean(kind, entry.live) : null;
    const draft = entry.draft ? clean(kind, entry.draft) : null;
    if (!live && !draft) return bad('a page is empty.');
    let slug = null;
    if (kind !== 'settings' && (live || entry.slug)) {
      // A second page with the same long title has a number after the usual longest address. Keep it.
      const kept = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(entry.slug) ? entry.slug.slice(0, 200) : slugify(entry.slug);
      slug = FIXED[id] ?? (kept.length > 72 ? kept : kept && pageSlug(kind, kept));
      if ((!slug && id !== 'home') || addresses.has(`${kind}/${slug}`)) return bad('two pages have the same address.');
      addresses.add(`${kind}/${slug}`);
    }
    const when = value => (Number.isNaN(Date.parse(value)) ? new Date().toISOString() : new Date(value).toISOString());
    const published = live && when(entry.published);
    // The feed and the list of articles need a date.
    if (kind === 'post' && live && !live.date) live.date = published.slice(0, 10);
    items.push({ id, kind, pos: index, draft, live, slug, updated: when(entry.updated), published });
  }
  for (const id of ['settings', ...Object.keys(FIXED)]) {
    if (!items.some(entry => entry.id === id && entry.live)) return bad(`the ${id} page is missing.`);
  }
  const redirects = (Array.isArray(backup.redirects) ? backup.redirects : [])
    .filter(entry => /^\/[a-z0-9/-]+\/$/.test(entry?.path) && seen.has(entry.item)).map(({ path, item }) => ({ path, item }));
  await store.importAll(db, items, redirects);
  return json({ ok: true });
}
