// Runs the real Worker on this computer, with an empty database, and uses it as an owner would.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { unstable_startWorker as startWorker } from 'wrangler';

const PASSWORD = 'a-long-test-password';
let worker, folder, origin, cookie = '';

before(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'free-website-'));
  worker = await startWorker({
    config: 'wrangler.jsonc',
    bindings: { ADMIN_PASSWORD: { type: 'secret_text', value: PASSWORD } },
    dev: { persist: folder, server: { port: 0 }, inspector: false, logLevel: 'error' }
  });
  origin = (await worker.url).origin;
});
after(async () => {
  await worker?.dispose();
  await rm(folder, { recursive: true, force: true });
});

const visit = (address, options) => fetch(origin + address, { redirect: 'manual', ...options });
async function api(method, address, body, headers = {}) {
  const raw = body instanceof Uint8Array;
  const response = await visit(`/api/${address}`, {
    method, body: raw ? body : body && JSON.stringify(body),
    headers: { Origin: origin, Cookie: cookie, ...headers }
  });
  return { status: response.status, headers: response.headers, ...await response.json() };
}
async function edit(id, change) {
  const item = await api('GET', `items/${id}`);
  return api('PUT', `items/${id}`, { rev: item.rev, doc: { ...(item.draft ?? item.live), ...change } });
}
async function publish(id, change) {
  const saved = await edit(id, change);
  return api('POST', `items/${id}/publish`, { rev: saved.rev });
}
const text = async address => (await visit(address)).text();
const webp = new Uint8Array([...'RIFF0000WEBPVP8 '].map(char => char.charCodeAt(0)));

test('a new site opens with its starter pages, hidden from search', async () => {
  for (const address of ['/', '/about/', '/articles/', '/articles/your-first-article/']) {
    const response = await visit(address);
    assert.equal(response.status, 200, address);
    assert.match(response.headers.get('Content-Security-Policy'), /default-src 'none'/);
    assert.match(await response.text(), /name="robots" content="noindex"/);
  }
  assert.equal((await visit('/about')).status, 301);
  assert.equal((await visit('/nope/')).status, 404);
  assert.equal((await visit('/admin/')).status, 200);
  assert.equal((await visit('/theme.css')).headers.get('Content-Type'), 'text/css; charset=utf-8');
});

test('nothing in the editor works without signing in', async () => {
  for (const [method, address] of [['GET', 'items'], ['GET', 'items/home'], ['PUT', 'items/home'], ['POST', 'items'], ['GET', 'export'], ['POST', 'import'], ['GET', 'pictures'], ['POST', 'order']]) {
    assert.equal((await api(method, address, method === 'GET' ? undefined : {})).status, 401, `${method} ${address}`);
  }
  assert.equal((await visit('/admin/preview/home')).status, 302);
});

test('sign in: wrong password, other sites, then the right password', async () => {
  assert.equal((await api('POST', 'login', { password: 'wrong' })).status, 401);
  assert.equal((await api('POST', 'login', { password: PASSWORD }, { Origin: 'https://evil.example' })).status, 403);
  for (const from of ['cross-site', 'same-site', 'none']) {
    assert.equal((await api('POST', 'login', { password: PASSWORD }, { Origin: 'https://evil.example', 'Sec-Fetch-Site': from })).status, 403, from);
  }
  // Behind a preview link the address differs, but the browser says the request is the site's own.
  assert.equal((await api('POST', 'login', { password: 'wrong' }, { Origin: 'https://preview.example', 'Sec-Fetch-Site': 'same-origin' })).status, 401);
  const result = await api('POST', 'login', { password: PASSWORD });
  assert.equal(result.status, 200);
  const set = result.headers.get('Set-Cookie');
  assert.match(set, /HttpOnly; Secure; SameSite=Strict/);
  cookie = set.split(';')[0];
  assert.equal((await api('GET', 'items')).status, 200);
});

test('first-time setup: preview, skip, build, again, and never over the owner’s words', async () => {
  const state = async () => (await api('GET', 'items')).setup;
  assert.equal((await visit('/api/setup', { method: 'POST', headers: { Origin: origin }, body: '{}' })).status, 401);
  assert.equal(await state(), 'new');
  assert.match(await text('/'), /Set up my website/);
  assert.doesNotMatch(await text('/about/'), /Set up my website/);
  const answers = { kind: 'writing', name: 'Sam <b>', description: 'I write.', email: 'sam@example.com', pages: ['articles', 'questions', 'evil'], layout: 'side', opening: 'wide', home: ['latest', 'featured', 'contact'], list: 'pictures', font: 'inter', palette: 'night' };
  const { html } = await api('POST', 'setup/preview', { answers });
  assert.match(html, /Sam &lt;b&gt;/);
  assert.match(html, /<h1>I write<\/h1>/, 'what they do is the first line');
  const long = 'I write long stories about gardens, the people who look after them and the weather they put up with.';
  const wordy = (await api('POST', 'setup/preview', { answers: { ...answers, description: long } })).html;
  assert.match(wordy, /<h1>Sam &lt;b&gt;<\/h1>[\s\S]*<p>I write long/);
  assert.doesNotMatch(html, /Set up my website|<p>I write/);
  assert.match(html, /class="block featured named"/);
  assert.doesNotMatch(await text('/'), /Sam/);
  await api('POST', 'setup/skip', {});
  assert.equal(await state(), 'again');
  assert.doesNotMatch(await text('/'), /Set up my website/);

  const early = await api('GET', 'items/home');
  assert.equal((await api('POST', 'setup', { answers })).status, 200);
  const strip = page => page.replace(/<meta name="robots"[^>]*>|<link rel="canonical"[^>]*>/g, '').replace(/\s+/g, ' ');
  assert.equal(strip(await text('/')), strip(html), 'the preview is what you get');
  assert.match(html, /<body class="side home">/);
  assert.match(await text('/questions/'), /first time/);
  assert.equal((await visit('/services/')).status, 404);
  assert.equal((await api('PUT', 'items/home', { rev: early.rev, doc: {} })).status, 409, 'a tab from before the setup');

  assert.deepEqual((await api('GET', 'setup')).answers.pages, ['articles', 'questions'], 'kept for another go');

  // No articles: not in the menu or the site map, and no samples.
  assert.equal((await api('POST', 'setup', { answers: { kind: 'single', layout: 'side', pages: [], home: ['latest', 'featured', 'about'] } })).status, 200);
  const single = await text('/');
  assert.doesNotMatch(single, /<nav|Latest|Featured|class="side/);
  assert.doesNotMatch(await text('/sitemap.xml'), /articles/);

  // Nonsense builds the plain site instead of failing.
  assert.equal((await api('POST', 'setup', { answers: { kind: '__proto__', pages: 'x', palette: {}, home: 5 } })).status, 200);

  assert.equal((await api('POST', 'setup', { answers: { pages: ['about', 'services', 'articles', 'contact'], layout: 'journal', home: ['latest'] } })).status, 200);
  assert.equal(await state(), 'again');
  const samples = async () => (await api('GET', 'items')).items.filter(item => item.isSample).map(item => item.id).sort();
  assert.deepEqual(await samples(), ['about', 'contact', 'first-article', 'home', 'second-article', 'services', 'third-article'], 'the lists say what is still a sample');
  await edit('services', { blocks: [{ type: 'text', md: 'I dig.' }] });
  assert.ok(!(await samples()).includes('services'), 'the owner’s own words are not a sample');
  await edit('contact', { title: 'Reach me' });
  assert.equal(await state(), null);
  assert.equal((await api('POST', 'setup', { answers })).status, 409);
  assert.equal((await api('GET', 'items/contact')).draft.title, 'Reach me');
  await api('POST', 'items/contact/discard', { rev: (await api('GET', 'items/contact')).rev });
  const about = await api('POST', 'items', { kind: 'page', title: 'Common questions', start: 'questions' });
  assert.match(about.draft.blocks[0].md, /What does it cost/);
  await api('DELETE', `items/${about.id}`, { rev: about.rev });
});

test('a featured article: the chosen one, the newest if it is gone, and never listed twice', async () => {
  await publish('home', { blocks: [{ type: 'featured', heading: '', post: 'second-article' }, { type: 'articles', heading: '' }] });
  let home = await text('/');
  assert.equal(home.match(/href="\/articles\/second-article\/"/g).length, 1);
  assert.ok(home.indexOf('second-article') < home.indexOf('your-first-article'));
  await publish('home', { blocks: [{ type: 'featured', heading: '', post: 'gone' }] });
  home = await text('/');
  assert.match(home, /your-first-article/);
});

test('a draft stays private until it is published, then shows at once', async () => {
  const saved = await edit('about', { blocks: [{ type: 'text', md: 'Fresh words' }] });
  assert.equal(saved.status, 200);
  assert.doesNotMatch(await text('/about/'), /Fresh words/);
  assert.match(await (await visit('/admin/preview/about', { headers: { Cookie: cookie } })).text(), /Fresh words/);
  assert.equal((await api('POST', 'items/about/publish', { rev: saved.rev })).status, 200);
  assert.match(await text('/about/'), /Fresh words/);
});

test('two tabs cannot overwrite each other', async () => {
  const { rev, live } = await api('GET', 'items/about');
  assert.equal((await api('PUT', 'items/about', { rev, doc: { ...live, title: 'First tab' } })).status, 200);
  assert.equal((await api('PUT', 'items/about', { rev, doc: { ...live, title: 'Second tab' } })).status, 409);
  assert.equal((await api('POST', 'items/about/publish', { rev })).status, 409);
  const now = await api('GET', 'items/about');
  assert.equal(now.draft.title, 'First tab');
  assert.equal((await api('POST', 'items/about/discard', { rev: now.rev })).draft, null);
});

test('an earlier version can be put back', async () => {
  await publish('about', { blocks: [{ type: 'text', md: 'Newer words' }] });
  const { versions } = await api('GET', 'items/about/history');
  assert.equal(versions.length, 3); // the starter page, then two publishes
  const { rev } = await api('GET', 'items/about');
  const draft = await api('POST', 'items/about/restore', { rev, n: versions[1].n });
  assert.equal(draft.draft.blocks[0].md, 'Fresh words');
  assert.match(await text('/about/'), /Newer words/);
});

test('articles: new, same title twice, new address, unpublish, delete', async () => {
  const one = await api('POST', 'items', { kind: 'post', title: 'Hello there' });
  const two = await api('POST', 'items', { kind: 'post', title: 'Hello there' });
  assert.equal((await visit('/articles/hello-there/')).status, 404);
  const blocks = [{ type: 'text', md: 'Words.' }];
  assert.equal((await publish(one.id, { blocks })).slug, 'hello-there');
  assert.equal((await publish(two.id, { blocks })).slug, 'hello-there-2');
  assert.match(await text('/articles/'), /hello-there-2/);
  assert.match(await text('/feed.xml'), /hello-there-2/);

  const moved = await publish(one.id, { slug: 'new-address' });
  const old = await visit('/articles/hello-there/');
  assert.equal(old.status, 301);
  assert.equal(new URL(old.headers.get('Location')).pathname, '/articles/new-address/');

  assert.equal(old.headers.get('Cache-Control'), 'no-cache');

  const long = 'A very long article title that goes on for well over fifty characters';
  const three = await api('POST', 'items', { kind: 'post', title: long });
  assert.equal((await publish(three.id, { blocks })).status, 200);

  const hidden = await api('POST', `items/${one.id}/unpublish`, { rev: moved.rev });
  assert.equal((await visit('/articles/new-address/')).status, 404);
  assert.equal((await api('DELETE', `items/${one.id}`, { rev: hidden.rev })).status, 200);
  assert.equal((await visit('/articles/hello-there/')).status, 404);
});

test('an article that nothing leads to says so', async () => {
  const pages = (await api('GET', 'export')).items.filter(item => item.kind === 'page' && item.live);
  const home = pages.find(item => item.id === 'home').live;
  const { id } = await api('POST', 'items', { kind: 'post', title: 'Hidden' });
  const words = { blocks: [{ type: 'text', md: 'Words.' }] };
  assert.equal((await publish(id, words)).unlisted, false);
  await publish('articles', { inMenu: false });
  for (const type of ['articles', 'featured']) {
    await publish('home', { blocks: [{ type, heading: 'News' }] });
    assert.equal((await publish(id, words)).unlisted, false, type);
  }
  await publish('home', { blocks: [{ type: 'text', md: 'Hello.' }] });
  assert.equal((await publish(id, words)).unlisted, true);
  await publish('home', { blocks: [{ type: 'text', md: 'My [articles](/articles/).' }] });
  assert.equal((await publish(id, words)).unlisted, false);
  await publish('home', home);
  await publish('articles', { inMenu: true });
  await api('DELETE', `items/${id}`, { rev: (await api('GET', `items/${id}`)).rev });
});

test('content that is too big is refused, never cut short', async () => {
  const pictures = Array.from({ length: 61 }, () => ({ id: 'sample', w: 1, h: 1, alt: '' }));
  assert.equal((await edit('services', { blocks: [{ type: 'gallery', pictures }] })).status, 413);
});

test('the home, articles and settings pages cannot be deleted', async () => {
  for (const id of ['home', 'articles', 'settings']) {
    const { rev } = await api('GET', `items/${id}`);
    assert.equal((await api('DELETE', `items/${id}`, { rev })).status, 405, id);
  }
});

test('a page cannot be published with something missing', async () => {
  const result = await publish('contact', { blocks: [{ type: 'button', label: 'Book', href: '' }] });
  assert.equal(result.status, 422);
  assert.match(result.error, /Book/);
  await api('POST', 'items/contact/discard', { rev: (await api('GET', 'items/contact')).rev });
});

test('a mistake that would show on the website cannot be published', async () => {
  const refused = async (id, change, why) => {
    const result = await publish(id, change);
    assert.equal(result.status, 422, JSON.stringify(change));
    assert.match(result.error, why);
    const { rev, live } = await api('GET', `items/${id}`);
    if (live) await api('POST', `items/${id}/discard`, { rev });
  };
  const words = md => ({ blocks: [{ type: 'text', md }] });
  const colours = { background: '#ffffff', text: '#1f1f1f', link: '#1f1f1f' };
  await refused('settings', { colours: { ...colours, text: '#ffffff' } }, /text can hardly be seen/);
  await refused('settings', { colours: { ...colours, link: '#eeeeee' } }, /links can hardly be seen/);
  await refused('settings', { links: [{ label: 'Classes', href: '/clasess/' }] }, /no page at \/clasess\//);
  await refused('about', { blocks: [{ type: 'button', label: 'Classes', href: '/clasess/' }] }, /no page at \/clasess\//);
  await refused('about', words('[Classes](/clasess)'), /no page at \/clasess /);

  const { id, rev } = await api('POST', 'items', { kind: 'page', title: 'home ' });
  await refused('about', words('[Classes](/classes.html)'), /no page at \/classes.html/);
  await refused(id, words('Hello'), /already has a page called/);
  await refused(id, { title: 'Plans', blocks: [{ type: 'text', md: ' ' }] }, /nothing here yet/);

  // Good links: a draft, the home page, part of a page, a file, another site, and an address that moved.
  const good = '[a](/plans/) [b](/) [c](/contact#top) [d](/feed.xml) [e](https://example.com/x/) [f](/contact/?a=1)';
  const linked = await publish('about', words(good));
  assert.equal(linked.status, 200);
  assert.deepEqual(linked.notes, ['The link to /plans/ won’t work until you publish that page.']);
  assert.equal((await publish(id, { heading: 'Open Saturdays 10am to 4pm', blocks: [] })).status, 200, 'a heading can be enough');
  assert.deepEqual((await publish('about', words(good))).notes, []);
  await publish('contact', { slug: 'reach-me' });
  assert.equal((await publish('about', words('[a](/contact/) [b](/reach-me/)'))).status, 200);
  await publish('contact', { slug: 'contact' });
  const last = await api('GET', `items/${id}`);
  assert.ok(last.rev > rev);
  assert.equal((await api('DELETE', `items/${id}`, { rev: last.rev })).status, 200);
});

test('pictures: upload, show, refuse other files, keep while in use', async () => {
  const id = 'a'.repeat(32);
  assert.equal((await api('PUT', `pictures/${id}/large`, new Uint8Array([60, 115, 118, 103]))).status, 400);
  assert.equal((await api('PUT', `pictures/${id}/large`, webp)).status, 200);
  assert.equal((await api('PUT', `pictures/${id}/small`, webp)).status, 200);
  assert.equal((await api('POST', `pictures/${id}`, { w: 1600, h: 900, name: 'a.jpg', alt: 'A tree' })).status, 200);
  const shown = await visit(`/pictures/${id}/large`);
  assert.equal(shown.headers.get('Content-Type'), 'image/webp');
  assert.match(shown.headers.get('Cache-Control'), /immutable/);
  const { rev } = await publish('services', { blocks: [{ type: 'picture', picture: { id, w: 1600, h: 900, alt: 'A tree' } }] });
  assert.match(await text('/services/'), /alt="A tree"/);
  // Until there is a copy for sharing, its address gives the large one, and browsers don't keep that.
  const share = async () => { const response = await visit(`/pictures/${id}/share`); return [response.status, response.headers.get('Content-Type'), response.headers.get('Cache-Control').includes('immutable')]; };
  assert.deepEqual(await share(), [200, 'image/webp', false]);
  assert.equal((await visit(`/pictures/${'9'.repeat(32)}/share`)).status, 404);
  assert.equal((await api('PUT', `pictures/${id}/share`, new Uint8Array([0xff, 0xd8, 0xff, 0]))).status, 200);
  assert.equal((await api('DELETE', `pictures/${id}`, {})).status, 409);
  assert.ok(rev);
});

test('settings: search, colours and contact details', async () => {
  await publish('settings', { name: 'Sam & Co', email: 'sam@example.com', phone: '+44 (0)20 7946 0000', searchable: true, colours: { background: '#ffffff', text: '#222222', link: '#005500' } });
  const home = await text('/');
  assert.match(home, /<title>Sam &amp; Co – One sentence about what you do/);
  assert.match(home, /href="tel:\+442079460000"/);
  assert.doesNotMatch(home, /noindex/);
  assert.match(await text('/theme.css'), /--link: #005500/);
  assert.match(await text('/theme.css'), /--accent: #005500; --on-accent: #ffffff/);
  assert.match(await text('/theme.css?ffffff000000123456f4c84a'), /--link: #123456;.*--accent: #f4c84a; --on-accent: #000000/);
  assert.match(await text('/theme.css?}body{x'), /--link: #005500/);
  assert.match(await text('/robots.txt'), /Sitemap/);
  assert.match(await text('/sitemap.xml'), /\/about\//);
});

test('the main address: only one that works can be chosen, and visitors at any other are sent to it', async () => {
  // Visitors' side of the connection is encrypted, which the copy on this computer can't show any other way.
  const at = (address, { headers, ...options } = {}) => worker.fetch(address, { redirect: 'manual', headers: { 'X-Forwarded-Proto': 'https', ...headers }, ...options });
  const own = 'https://www.example.com';
  assert.equal((await at(`${own}/about/`)).status, 200);
  const refused = await publish('settings', { address: 'www.example.com' });
  assert.equal(refused.status, 422);
  assert.match(refused.error, /https:\/\/www\.example\.com\/admin\//);
  // The same thing, asked for at that address.
  const { rev } = await api('GET', 'items/settings');
  const headers = { 'Sec-Fetch-Site': 'same-origin', Cookie: cookie };
  assert.equal((await at(`${own}/api/items/settings/publish`, { method: 'POST', headers, body: JSON.stringify({ rev }) })).status, 200);
  for (const [path, to] of [['/', '/'], ['/about/?a=1', '/about/?a=1'], ['/nope/', '/nope/'], ['/sitemap.xml', '/sitemap.xml'], ['/robots.txt', '/robots.txt']]) {
    const response = await at(`https://my-website.sam.workers.dev${path}`);
    assert.equal(response.status, 301, path);
    assert.equal(response.headers.get('Location'), own + to);
    assert.notEqual((await at(own + path)).status, 301, path);
  }
  // The owner can always get back in, and the page being edited needs its colours and icon.
  for (const path of ['/admin/', '/theme.css', '/icon.png']) assert.equal((await at(`https://my-website.sam.workers.dev${path}`)).status, 200, path);
  assert.match(await text('/'), /rel="canonical" href="https:\/\/www\.example\.com\/"/);
  assert.match(await text('/sitemap.xml'), /<loc>https:\/\/www\.example\.com\/about\//);
  assert.match(await text('/robots.txt'), /Sitemap: https:\/\/www\.example\.com/);
  // A backup never changes where visitors are sent.
  const backup = await api('GET', 'export');
  backup.items.find(item => item.id === 'settings').live.address = 'old.example.com';
  assert.equal((await api('POST', 'import', backup)).status, 200);
  assert.equal((await api('GET', 'items/settings')).live.address, 'www.example.com');
  assert.equal((await publish('settings', { address: '' })).status, 200);
  assert.equal((await at('https://my-website.sam.workers.dev/')).status, 200);
});

test('the code from Google goes on the home page, and a wrong one is reported', async () => {
  const code = 'abcDEF123-_abcDEF123-_abcDEF123-_abcDEF1234';
  await publish('settings', { google: `<meta name="google-site-verification" content="${code}" />` });
  assert.match(await text('/'), new RegExp(`<meta name="google-site-verification" content="${code}">`));
  assert.doesNotMatch(await text('/about/'), /google-site-verification/);
  assert.match((await publish('settings', { google: 'google123.html' })).error, /HTML tag/);
  await publish('settings', { google: '' });
  assert.doesNotMatch(await text('/'), /google-site-verification/);
});

test('the icon: a letter until a picture is chosen, at the addresses browsers and phones ask for', async () => {
  const read = async path => { const response = await visit(path); return [response.headers.get('Content-Type'), new Uint8Array(await response.arrayBuffer())]; };
  assert.match(await text('/'), /rel="icon" href="\/icon\.png"/);
  const [type, letter] = await read('/icon.png');
  assert.equal(type, 'image/png');
  for (const path of ['/favicon.ico', '/apple-touch-icon.png']) assert.deepEqual((await read(path))[1], letter, path);
  const id = 'd'.repeat(32);
  for (const size of ['large', 'small']) assert.equal((await api('PUT', `pictures/${id}/${size}`, letter)).status, 200);
  await api('POST', `pictures/${id}`, { w: 512, h: 512, name: 'Icon', alt: '' });
  await publish('settings', { name: 'Zoe', icon: { id, w: 512, h: 512, alt: '' } });
  assert.deepEqual((await read('/icon.png'))[1], letter, 'the picture, not the new letter');
  assert.equal((await api('DELETE', `pictures/${id}`, {})).status, 409);
  await publish('settings', { icon: null });
  assert.notDeepEqual((await read('/icon.png'))[1], letter);
  await publish('settings', { name: 'Sam & Co' });
});

test('a menu with one page in it still shows, and moving, deleting or restoring counts as a change', async () => {
  await publish('home', { inMenu: false });
  for (const id of ['services', 'articles', 'contact']) await publish(id, { inMenu: false });
  assert.match(await text('/'), /<nav[\s\S]*\/about\//);
  for (const id of ['home', 'services', 'articles', 'contact']) await publish(id, { inMenu: true });

  // A backup whose times are all the same, as if nothing had been edited.
  const backup = await api('GET', 'export');
  const at = new Date().toISOString();
  assert.equal((await api('POST', 'import', { ...backup, items: backup.items.map(item => ({ ...item, updated: at })) })).status, 200);
  assert.equal((await api('GET', 'items')).setup, null);
  assert.equal((await api('POST', 'setup', { answers: {} })).status, 409);
});

test('the typefaces come from the site itself, and only YouTube’s player can be framed', async () => {
  const home = await visit('/');
  const policy = home.headers.get('Content-Security-Policy');
  assert.match(policy, /font-src 'self';/);
  assert.match(policy, /frame-src 'self' https:\/\/www\.youtube-nocookie\.com;/);
  for (const name of ['geist-latin', 'geist-latin-ext', 'inter-latin', 'inter-latin-ext']) {
    const font = await visit(`/assets/fonts/${name}.woff2`);
    assert.equal(font.status, 200, name);
    assert.match(font.headers.get('Cache-Control'), /immutable/);
  }
  for (const address of ['/assets/sample.png', '/assets/samples/hands.webp', '/assets/video.js']) assert.equal((await visit(address)).status, 200, address);
  assert.equal((await api('PUT', 'pictures/sample-hands/large', webp)).status, 400, 'a sample picture can’t be replaced');
});

test('order of the menu', async () => {
  await api('POST', 'order', { ids: ['contact', 'home', 'about', 'services', 'articles'] });
  const home = await text('/');
  assert.ok(home.indexOf('/contact/') < home.indexOf('/about/'));
});

test('a backup puts everything back, and a damaged one changes nothing', async () => {
  const backup = await api('GET', 'export');
  await publish('about', { title: 'Changed' });
  assert.equal((await api('POST', 'import', { format: 'free-website-1', items: [] })).status, 400);
  assert.match(await text('/about/'), /Changed/);
  assert.equal((await api('POST', 'import', backup)).status, 200);
  assert.doesNotMatch(await text('/about/'), /Changed/);
  const again = await api('GET', 'export');
  const words = data => data.items.map(({ id, live, draft, slug }) => ({ id, live, draft, slug }));
  assert.deepEqual(words(again), words(backup));
  // Addresses the site needs, and missing dates, are put right.
  const odd = JSON.parse(JSON.stringify(backup));
  const find = id => odd.items.find(entry => entry.id === id);
  find('about').slug = 'admin';
  const post = odd.items.find(entry => entry.kind === 'post' && entry.live);
  delete post.live.date;
  assert.equal((await api('POST', 'import', odd)).status, 200);
  assert.equal((await visit('/admin-page/')).status, 200);
  assert.doesNotMatch(await text('/feed.xml'), /Invalid Date/);
  assert.equal((await api('POST', 'import', backup)).status, 200);
  // A tab that was open before the backup went in can't save over it.
  assert.equal((await api('PUT', 'items/about', { rev: 1, doc: {} })).status, 409);
});

test('two articles with the same very long title survive a backup', async () => {
  const title = 'A very long title that goes on and on '.repeat(3);
  const paths = [];
  for (let n = 0; n < 2; n++) {
    const made = await api('POST', 'items', { kind: 'post', title });
    const done = await publish(made.id, { blocks: [{ type: 'text', md: `Words ${n}` }] });
    assert.equal(done.status, 200);
    paths.push(`/articles/${done.slug}/`);
  }
  const backup = await api('GET', 'export');
  assert.equal((await api('POST', 'import', backup)).status, 200);
  for (const [n, path] of paths.entries()) assert.match(await text(path), new RegExp(`Words ${n}`));
});

test('signing out ends the session, and guessing is limited', async () => {
  assert.equal((await api('POST', 'logout')).status, 200);
  assert.equal((await api('GET', 'items')).status, 401);
  const results = [];
  for (let i = 0; i < 11; i++) results.push((await api('POST', 'login', { password: `guess ${i}` })).status);
  assert.equal(results.at(-1), 429);
  assert.equal((await api('POST', 'login', { password: PASSWORD })).status, 429);
});

test('guesses from one IPv6 connection count together, and an oversized one is refused', async () => {
  const guess = ip => api('POST', 'login', { password: 'wrong' }, { 'CF-Connecting-IP': ip });
  const results = [];
  for (let i = 1; i <= 11; i++) results.push((await guess(`2001:db8:1:2::${i.toString(16)}`)).status);
  assert.deepEqual(results, [...Array(10).fill(401), 429]);
  assert.equal((await guess('2001:db8:1:3::1')).status, 401);
  assert.equal((await api('POST', 'login', { password: 'x'.repeat(20_000) }, { 'CF-Connecting-IP': '203.0.113.7' })).status, 413);
});

test('files the Worker doesn’t handle can’t be mistaken for another type', async () => {
  assert.equal((await visit('/assets/site.css')).headers.get('X-Content-Type-Options'), 'nosniff');
});

test('moving or deleting a page on a new site ends the setup', async () => {
  for (const change of ['move', 'delete']) {
    const own = await mkdtemp(path.join(tmpdir(), 'free-website-'));
    const fresh = await startWorker({
      config: 'wrangler.jsonc', bindings: { ADMIN_PASSWORD: { type: 'secret_text', value: PASSWORD } },
      dev: { persist: own, server: { port: 0 }, inspector: false, logLevel: 'error' }
    });
    try {
      const { origin: at } = await fresh.url;
      const call = async (method, address, body, Cookie = '') => fetch(`${at}/api/${address}`, { method, headers: { Origin: at, Cookie }, body: body && JSON.stringify(body) });
      const signedIn = (await call('POST', 'login', { password: PASSWORD })).headers.get('Set-Cookie').split(';')[0];
      const state = async () => (await (await call('GET', 'items', undefined, signedIn)).json()).setup;
      assert.equal(await state(), 'new');
      if (change === 'move') await call('POST', 'order', { ids: ['contact', 'home'] }, signedIn);
      else assert.equal((await call('DELETE', 'items/services', { rev: 1 }, signedIn)).status, 200);
      assert.equal(await state(), null, change);
    } finally {
      await fresh.dispose();
      await rm(own, { recursive: true, force: true });
    }
  }
});
