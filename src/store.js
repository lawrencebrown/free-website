// The site's content in D1. A page, an article or the settings is one row in `items`:
// `draft` is what the owner is working on (null when there is nothing unpublished),
// `live` is what visitors see (null when it isn't published).
import { clean, FIXED, isEmpty, pageSlug } from '../public/admin/model.js';
import { build, FIRST } from '../public/admin/setup.js';
import { toHtml } from './markdown.js';
import { starter } from './starter.js';

const TABLES = [
  `CREATE TABLE IF NOT EXISTS items (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, pos INTEGER NOT NULL DEFAULT 0, rev INTEGER NOT NULL DEFAULT 1,
    draft TEXT, live TEXT, slug TEXT, updated TEXT NOT NULL, published TEXT, mark TEXT)`,
  'CREATE UNIQUE INDEX IF NOT EXISTS items_address ON items (kind, slug)',
  'CREATE TABLE IF NOT EXISTS history (n INTEGER PRIMARY KEY AUTOINCREMENT, item TEXT NOT NULL, doc TEXT NOT NULL, at TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS history_item ON history (item, n)',
  'CREATE TABLE IF NOT EXISTS redirects (path TEXT PRIMARY KEY, item TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS pictures (id TEXT PRIMARY KEY, name TEXT NOT NULL, alt TEXT NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL, at TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS attempts (ip TEXT NOT NULL, at INTEGER NOT NULL)',
  // Without these, a flood of wrong passwords could use up the day's free database reads.
  'CREATE INDEX IF NOT EXISTS attempts_ip ON attempts (ip, at)',
  'CREATE INDEX IF NOT EXISTS attempts_at ON attempts (at)',
  'CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)'
];

const now = () => new Date().toISOString();
const INSERT = `INSERT INTO items (rev, id, kind, pos, draft, live, slug, updated, published)
  SELECT coalesce(value->>'rev', 1), value->>'id', value->>'kind', value->>'pos', value->>'draft', value->>'live', value->>'slug', value->>'updated', value->>'published'
  FROM json_each(?1)`;
const KEEP_LIVE = 'INSERT INTO history (item, doc, at) SELECT id, live, updated FROM items WHERE live IS NOT NULL';

/** Content from setup.js, live, as rows. They share one time, which is how untouched() knows nobody has edited them. */
export const liveItems = (built, at = now()) => built.map(({ id, kind, doc }, pos) => ({
  id, kind, pos, draft: null, live: clean(kind, doc), slug: kind === 'settings' ? null : doc.slug, updated: at, published: at
}));
const starterItems = () => liveItems(starter());
const forInsert = items => JSON.stringify(items.map(item => ({
  ...item, draft: item.draft && JSON.stringify(item.draft), live: item.live && JSON.stringify(item.live)
})));

let ready = false;
/**
 * Create the tables and the starter content the first time. Safe to call on every request.
 * Two first visits at once each do it: one request must not wait for another's database call.
 */
export async function prepare(db) {
  if (ready) return;
  await db.batch([
    ...TABLES.map(sql => db.prepare(sql)),
    db.prepare(`${INSERT} WHERE NOT EXISTS (SELECT 1 FROM meta WHERE key = 'started')`).bind(forInsert(starterItems())),
    db.prepare(`${KEEP_LIVE} AND NOT EXISTS (SELECT 1 FROM meta WHERE key = 'started')`),
    db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('started', ?)").bind(now())
  ]);
  ready = true;
}

const parse = row => row && { ...row, draft: JSON.parse(row.draft ?? 'null'), live: JSON.parse(row.live ?? 'null') };
export const pathOf = (kind, slug) => (kind === 'post' ? `/articles/${slug}/` : slug ? `/${slug}/` : '/');

// ---- What visitors see

const MENU = "SELECT id, slug, live->>'title' AS title FROM items WHERE kind = 'page' AND live IS NOT NULL AND live->>'inMenu' = 1 ORDER BY pos, id";
// With a limit of 0 the database doesn't read any articles.
const POSTS = `SELECT id, slug, live->>'title' AS title, live->>'date' AS date, live->>'description' AS description, live->'picture' AS picture
  FROM items WHERE kind = 'post' AND live IS NOT NULL ORDER BY live->>'date' DESC, published DESC, id
  LIMIT CASE WHEN ?1 OR EXISTS (SELECT 1 FROM items WHERE kind = ?2 AND slug = ?3
  AND (id = 'articles' OR live LIKE '%"type":"articles"%' OR live LIKE '%"type":"featured"%' OR live LIKE '%"type":"preview"%')) THEN 500 ELSE 0 END`;

/** Everything needed to draw one address: { settings, menu, posts, item }, and `fresh` on a home page nobody has set up yet.
 * Reading every article counts towards the day's free limit, so `posts` is empty when the page shows none, unless `allPosts`. */
export async function load(db, kind, slug, allPosts = false) {
  const [settings, menu, posts, item, state] = await db.batch([
    db.prepare("SELECT live FROM items WHERE id = 'settings'"), db.prepare(MENU), db.prepare(POSTS).bind(allPosts ? 1 : 0, kind, slug),
    db.prepare('SELECT * FROM items WHERE kind = ? AND slug = ? AND live IS NOT NULL').bind(kind, slug),
    ...(kind === 'page' && !slug ? [db.prepare(STATE)] : [])
  ]);
  return {
    // Settings saved by an earlier version don't have everything.
    settings: clean('settings', JSON.parse(settings.results[0].live)), menu: menu.results,
    posts: posts.results.map(post => ({ ...post, picture: JSON.parse(post.picture ?? 'null') })),
    item: parse(item.results[0]),
    fresh: !!state && stateOf(state.results[0]) === 'new'
  };
}

/** The same shape as load(), from content that isn't in the database: previews of the setup, and of a pull request. */
export function loadStarter(kind, slug, items = starterItems()) {
  const live = items.filter(item => item.live);
  return {
    settings: items[0].live,
    menu: live.filter(item => item.kind === 'page' && item.live.inMenu).map(({ id, slug, live }) => ({ id, slug, title: live.title })),
    posts: live.filter(item => item.kind === 'post').map(({ id, slug, live }) => ({ id, slug, ...live })),
    item: live.find(item => item.kind === kind && item.slug === slug)
  };
}

export async function redirectFor(db, path) {
  const row = await db.prepare(`SELECT items.kind, items.slug FROM redirects JOIN items ON items.id = redirects.item
    WHERE redirects.path = ? AND items.live IS NOT NULL`).bind(path).first();
  return row && pathOf(row.kind, row.slug);
}

export async function livePages(db) {
  const { results } = await db.prepare(`SELECT kind, slug, published FROM items
    WHERE kind IN ('page', 'post') AND live IS NOT NULL
    AND (id <> 'articles' OR EXISTS (SELECT 1 FROM items WHERE kind = 'post' AND live IS NOT NULL)) ORDER BY kind, pos, id`).all();
  return results.map(row => ({ path: pathOf(row.kind, row.slug), published: row.published }));
}

/**
 * Checks a document against the rest of the site before it is published. problems() in model.js looks at the document alone.
 * `problems` stop it; `notes` are only told to the owner. `unlisted` is an article that nothing on the website leads to.
 */
export async function checkWithSite(db, item, doc) {
  const problems = [];
  const notes = [];
  const [items, redirects, lists] = await db.batch([
    db.prepare(`SELECT id, kind, slug, draft->>'slug' AS wanted, coalesce(draft->>'title', live->>'title') AS title,
      live->>'title' AS shown, live->>'inMenu' AS inMenu FROM items WHERE kind <> 'settings'`),
    db.prepare('SELECT path FROM redirects'),
    db.prepare(`SELECT 1 FROM items WHERE live IS NOT NULL AND kind <> 'post' AND (id = 'articles' AND live->>'inMenu' = 1
      OR live LIKE '%"type":"articles"%' OR live LIKE '%"type":"featured"%' OR live LIKE '%"/articles/"%' OR live LIKE '%(/articles/)%') LIMIT 1`)
  ]);
  const same = (a, b) => a?.trim().toLowerCase() === b?.trim().toLowerCase();
  if (item.kind === 'page' && doc.inMenu && items.results.some(other => other.id !== item.id && other.kind === 'page' && other.inMenu && same(other.shown, doc.title))) {
    problems.push(`The menu already has a page called “${doc.title}”. Choose another title.`);
  }
  if (item.kind !== 'settings' && !(item.id in FIXED) && isEmpty(doc, items.results.some(row => row.kind === 'post' && row.shown !== null))) {
    problems.push('There is nothing here yet. Add some words or a picture.');
  }
  // A link to a page that is still a draft is allowed, so two new pages can link to each other.
  const paths = new Set(['/', '/admin/', ...redirects.results.map(row => row.path)]);
  const drafts = new Set();
  for (const row of items.results) {
    if (row.shown !== null || row.id === item.id) paths.add(pathOf(row.kind, row.slug));
    const next = pathOf(row.kind, FIXED[row.id] ?? pageSlug(row.kind, row.wanted || row.title));
    (row.id === item.id ? paths : drafts).add(next);
    // One that was taken off the website keeps its old address.
    if (row.slug) drafts.add(pathOf(row.kind, row.slug));
  }
  const links = [...(doc.links ?? []), ...(doc.blocks ?? [])].map(entry => entry.href)
    .concat((doc.blocks ?? []).flatMap(entry => (entry.md ? [...toHtml(entry.md).matchAll(/ href="([^"]*)"/g)].map(match => match[1]) : [])));
  for (const href of new Set(links)) {
    const path = /^\/(?!\/)[^?#]*/.exec(href ?? '')?.[0];
    if (!path || /^\/(assets|pictures)\/|^\/(feed|sitemap)\.xml$/.test(path)) continue;
    let plain = path;
    try { plain = decodeURI(path); } catch { /* it isn't a page here */ }
    plain = plain.endsWith('/') ? plain : `${plain}/`;
    if (paths.has(plain)) continue;
    if (drafts.has(plain)) notes.push(`The link to ${path} won’t work until you publish that page.`);
    else problems.push(`There is no page at ${path} on this website. Check the link.`);
  }
  return { problems, notes, unlisted: item.kind === 'post' && !lists.results.length };
}

const markEdited = db => db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('edited', ?)").bind(now());

// ---- Editing. Each change names the `rev` it was made from, so two open tabs can't overwrite each other.

export const get = async (db, id) => parse(await db.prepare('SELECT * FROM items WHERE id = ?').bind(id).first());

/** `isSample` is a page or article that still has exactly the words the setup gave it. */
export async function all(db) {
  const samples = new Map(liveItems(build(await setupAnswers(db) ?? FIRST)).map(({ id, live }) => [id, JSON.stringify(live.blocks)]));
  const { results } = await db.prepare(`SELECT id, kind, slug, rev, coalesce(draft, live)->>'title' AS title, coalesce(draft, live)->>'date' AS date,
    draft IS NOT NULL AS hasDraft, live IS NOT NULL AS isLive,
    coalesce(draft, live)->>'inMenu' AS inMenu, CASE WHEN id IN (SELECT value FROM json_each(?)) THEN coalesce(draft, live)->>'blocks' END AS blocks,
    updated FROM items WHERE kind IN ('page', 'post') ORDER BY pos, id`).bind(JSON.stringify([...samples.keys()])).all();
  return results.map(({ blocks, ...row }) => ({ ...row, isSample: !!blocks && blocks !== '[]' && blocks === samples.get(row.id), hasDraft: !!row.hasDraft, isLive: !!row.isLive, inMenu: !!row.inMenu }));
}

export async function create(db, kind, title, start = { blocks: [{ type: 'text', md: '' }] }) {
  const id = crypto.randomUUID();
  const doc = clean(kind, { ...start, title, date: now().slice(0, 10) });
  await db.prepare(`INSERT INTO items (id, kind, pos, draft, updated)
    VALUES (?1, ?2, (SELECT coalesce(max(pos), 0) + 1 FROM items), ?3, ?4)`).bind(id, kind, JSON.stringify(doc), now()).run();
  return get(db, id);
}

const changed = result => result.meta.changes > 0;

export async function saveDraft(db, item, rev, doc) {
  return changed(await db.prepare('UPDATE items SET draft = ?, rev = rev + 1, updated = ? WHERE id = ? AND rev = ?')
    .bind(JSON.stringify(doc), now(), item.id, rev).run());
}

export const discardDraft = async (db, item, rev) => changed(await db.prepare(
  'UPDATE items SET draft = NULL, rev = rev + 1, updated = ? WHERE id = ? AND rev = ? AND live IS NOT NULL').bind(now(), item.id, rev).run());

export async function publish(db, item, rev, doc) {
  let slug = null;
  if (item.kind !== 'settings') {
    slug = FIXED[item.id] ?? pageSlug(item.kind, doc.slug || doc.title);
    if (!(item.id in FIXED)) {
      const { results } = await db.prepare("SELECT slug FROM items WHERE kind = ?1 AND id <> ?2 AND substr(slug, 1, length(?3)) = ?3").bind(item.kind, item.id, slug).all();
      const taken = new Set(results.map(row => row.slug));
      const base = slug;
      for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
    }
    doc = { ...doc, slug };
  }
  const at = now();
  const live = JSON.stringify(doc);
  const path = slug === null ? null : pathOf(item.kind, slug);
  // The other statements only run if the first one did. Another tab can have reached the same rev,
  // so they look for this publish's own mark.
  const mine = 'EXISTS (SELECT 1 FROM items WHERE id = ?1 AND mark = ?2)';
  const mark = crypto.randomUUID();
  const statements = [
    db.prepare('UPDATE items SET live = ?, slug = ?, draft = NULL, rev = rev + 1, updated = ?, published = ?, mark = ? WHERE id = ? AND rev = ?')
      .bind(live, slug, at, at, mark, item.id, rev),
    db.prepare(`INSERT INTO history (item, doc, at) SELECT ?1, ?3, ?4 WHERE ${mine}`).bind(item.id, mark, live, at),
    db.prepare(`DELETE FROM history WHERE item = ?1 AND ${mine} AND n NOT IN (SELECT n FROM history WHERE item = ?1 ORDER BY n DESC LIMIT 30)`).bind(item.id, mark)
  ];
  if (path) {
    statements.push(db.prepare(`DELETE FROM redirects WHERE path = ?3 AND ${mine}`).bind(item.id, mark, path));
    if (item.slug !== null && item.slug !== slug) {
      statements.push(db.prepare(`INSERT OR REPLACE INTO redirects (path, item) SELECT ?3, ?1 WHERE ${mine}`).bind(item.id, mark, pathOf(item.kind, item.slug)));
    }
  }
  return changed((await db.batch(statements))[0]);
}

/** Take a page off the site but keep it as a draft. */
export const unpublish = async (db, item, rev) => changed(await db.prepare(
  'UPDATE items SET draft = coalesce(draft, live), live = NULL, rev = rev + 1, updated = ? WHERE id = ? AND rev = ?').bind(now(), item.id, rev).run());

export async function remove(db, item, rev) {
  const [result] = await db.batch([
    db.prepare('DELETE FROM items WHERE id = ? AND rev = ?').bind(item.id, rev),
    db.prepare('DELETE FROM redirects WHERE item NOT IN (SELECT id FROM items)'),
    db.prepare('DELETE FROM history WHERE item NOT IN (SELECT id FROM items)'),
    markEdited(db)
  ]);
  return changed(result);
}

export const history = async (db, id) => (await db.prepare('SELECT n, at FROM history WHERE item = ? ORDER BY n DESC').bind(id).all()).results;
export async function version(db, id, n) {
  const row = await db.prepare('SELECT doc FROM history WHERE item = ? AND n = ?').bind(id, n).first();
  return row && JSON.parse(row.doc);
}

export const reorder = (db, ids) => db.batch([markEdited(db), db.prepare(`UPDATE items SET pos = (SELECT key FROM json_each(?1) WHERE value = items.id)
  WHERE kind = 'page' AND id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(ids))]);

// ---- Pictures: the details are here, the files are in KV under <id>/<size>.

export const pictures = async db => (await db.prepare('SELECT * FROM pictures ORDER BY at DESC, id').all()).results;
export const addPicture = (db, { id, name, alt, w, h }) => db.prepare(
  'INSERT OR REPLACE INTO pictures (id, name, alt, w, h, at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, name, alt, w, h, now()).run();
/** Titles of the pages, articles or settings that use a picture, published or not. */
export async function usesOf(db, id) {
  const { results } = await db.prepare(`SELECT coalesce(coalesce(draft, live)->>'title', 'Settings') AS title FROM items
    WHERE instr(coalesce(draft, ''), ?1) OR instr(coalesce(live, ''), ?1)`).bind(id).all();
  return results.map(row => row.title);
}
export const removePicture = (db, id) => db.prepare('DELETE FROM pictures WHERE id = ?').bind(id).run();

// ---- Backup

export async function exportAll(db) {
  const [items, redirects, files] = await db.batch([
    db.prepare('SELECT id, kind, pos, draft, live, slug, updated, published FROM items ORDER BY pos, id'),
    db.prepare('SELECT path, item FROM redirects'), db.prepare('SELECT id, name, alt, w, h FROM pictures')
  ]);
  return { format: 'free-website-1', at: now(), items: items.results.map(parse), redirects: redirects.results, pictures: files.results };
}

/** Replace the whole site. Everything is written in one transaction, or nothing is. */
export const importAll = (db, items, redirects) => replaceAll(db, items, redirects, [markEdited(db)]);
/** `first` runs first, and can stop the rest by failing. */
async function replaceAll(db, items, redirects, first) {
  // Start above every earlier rev, so a tab opened before this can't save over it.
  const { rev } = await db.prepare('SELECT coalesce(max(rev), 0) + 1 AS rev FROM items').first();
  items = items.map(item => ({ ...item, rev }));
  const groups = [[]];
  let size = 0;
  for (const item of items) {
    const length = forInsert([item]).length;
    if (size + length > 500_000 && groups.at(-1).length) { groups.push([]); size = 0; }
    groups.at(-1).push(item);
    size += length;
  }
  await db.batch([
    ...first, db.prepare('DELETE FROM items'), db.prepare('DELETE FROM redirects'), db.prepare('DELETE FROM history'),
    ...groups.map(group => db.prepare(INSERT).bind(forInsert(group))),
    db.prepare("INSERT OR IGNORE INTO redirects (path, item) SELECT value->>'path', value->>'item' FROM json_each(?)").bind(JSON.stringify(redirects)),
    db.prepare(KEEP_LIVE)
  ]);
}

// ---- First-time setup

// Saving changes an item's time. Changes that don't are marked by markEdited().
const EDITED = "(EXISTS (SELECT 1 FROM meta WHERE key = 'edited') OR EXISTS (SELECT 1 FROM items WHERE updated <> (SELECT updated FROM items LIMIT 1)))";
/** 'new' until the owner has done or skipped the setup, 'again' while nothing has been edited since, then null. */
const stateOf = ({ edited, done }) => (edited ? null : done ? 'again' : 'new');
const STATE = `SELECT ${EDITED} AS edited, EXISTS (SELECT 1 FROM meta WHERE key = 'setup') AS done`;
export const setupState = async db => stateOf(await db.prepare(STATE).first());
const setupDone = (db, answers) => db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('setup', ?)").bind(JSON.stringify(answers));
export const skipSetup = db => setupDone(db, null).run();
/** The answers given last time, or null. */
export const setupAnswers = async db => JSON.parse((await db.prepare("SELECT value FROM meta WHERE key = 'setup'").first())?.value ?? 'null');
/** Replaces the sample content. False, with nothing changed, if any of it has been edited, even a moment ago. */
export async function applySetup(db, built, answers) {
  // A value can't be null, so this fails, and undoes the rest, when something was edited.
  const guard = db.prepare(`INSERT INTO meta (key, value) SELECT 'edited', NULL WHERE ${EDITED}`);
  try {
    await replaceAll(db, liveItems(built), [], [guard, setupDone(db, answers)]);
    return true;
  } catch (error) {
    if (await setupState(db) === null) return false;
    throw error;
  }
}
