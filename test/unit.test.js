// Quick checks with no server. Cloudflare runs these before each deploy (npm run build),
// so a change that breaks them never reaches the live site.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { toMarkdown } from '../public/admin/markdown.js';
import { clean, contrast, link, pageSlug, problems, slugify } from '../public/admin/model.js';
import { build, FIRST, KINDS, PALETTES } from '../public/admin/setup.js';
import { zip } from '../public/admin/zip.js';
import { toHtml } from '../src/markdown.js';
import { page } from '../src/render.js';
import { loadStarter } from '../src/store.js';

test('links: adds what people leave out and refuses anything unsafe', () => {
  assert.equal(link('example.com/book'), 'https://example.com/book');
  assert.equal(link('me@example.com'), 'mailto:me@example.com');
  assert.equal(link('/contact/'), '/contact/');
  for (const bad of ['', 'javascript:alert(1)', ' JaVaScript:alert(1)', 'java\tscript:x', 'data:text/html,x', '//evil.example', '/\\evil.example', 'hello']) {
    assert.equal(link(bad), null, bad);
  }
});

test('addresses: plain, and never one the site needs', () => {
  assert.equal(slugify("Zoë's Café – Leeds"), 'zoes-cafe-leeds');
  assert.equal(pageSlug('page', 'Admin'), 'admin-page');
  assert.equal(pageSlug('post', 'Admin'), 'admin');
  assert.equal(pageSlug('page', '你好'), 'page');
});

test('words: HTML is shown as text, never run', () => {
  const html = toHtml('<script>x</script> <img src=x onerror=y> [a](javascript:x) **b** ![<i>](x)');
  assert.doesNotMatch(html, /<script|<img|javascript:|<i>/);
  assert.match(html, /<strong>b<\/strong>/);
  assert.match(toHtml('# Big'), /<h2>/);
});

test('content: anything unknown or malformed is dropped', () => {
  const doc = clean('page', { title: 5, evil: 1, blocks: [{ type: 'script' }, null, { type: 'picture', picture: { id: '../x' }, size: 'huge' }] });
  assert.deepEqual(doc.blocks, [{ type: 'picture', picture: null, caption: '', size: 'text' }]);
  assert.equal('evil' in doc, false);
  assert.equal(clean('post', { date: '2026-02-31' }).date, '');
  assert.equal(clean('settings', { colours: { text: 'red;}' } }).colours.text, '#1f1f1f');
  assert.equal(problems('page', clean('page', { title: 'A', blocks: [{ type: 'button', label: 'Go', href: 'nope' }] })).length, 1);
});

test('setup: every kind of site is ready to publish and easy to read', () => {
  for (const kind of Object.values(KINDS)) for (const { id, kind: type, doc } of build({ ...FIRST, ...kind.start })) {
    assert.deepEqual(problems(type, clean(type, doc)), [], id);
  }
  for (const { colours } of Object.values(PALETTES)) for (const key of ['text', 'link']) assert.ok(contrast(colours[key], colours.background) >= 4.5);
});

test('settings saved before there were layouts still open', () => {
  const old = clean('settings', { name: 'Sam' });
  assert.deepEqual([old.menu, old.list], ['top', 'words']);
});

test('contrast', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff')), 21);
  assert.ok(contrast('#777777', '#ffffff') < 4.5);
});

test('every starter page draws, with one h1 and escaped words', () => {
  for (const [kind, slug] of [['page', ''], ['page', 'about'], ['page', 'services'], ['page', 'articles'], ['page', 'contact'], ['post', 'your-first-article']]) {
    const site = loadStarter(kind, slug);
    site.settings.name = '"><script>';
    const html = page(site, site.item, site.item.live, 'https://example.com');
    assert.equal(html.match(/<h1/g).length, 1, slug);
    assert.doesNotMatch(html, /<script/);
    assert.doesNotMatch(html, /undefined|\[object|null"/);
  }
});

const read = html => parseHTML(`<!doctype html><html><body>${html}</body></html>`).document;
const fromHtml = html => toMarkdown(read(html).body);

test('text boxes: opening and saving words again never changes them', () => {
  for (const words of [
    'Plain words', '## Heading\n\nPara with **bold**, *italic* and [a link](https://example.com/a_b?c=1&d=2)',
    '- One\n- Two\n  - Inside\n- Three', '1. One\n2. Two', 'Line one\nLine two', '> Quoted\n>\n> Twice', '***both***',
    'Use `a_b*c` here', '```\nif (a < b) {\n\n  *x*\n}\n```', '``a`b``'
  ]) assert.equal(fromHtml(toHtml(words)), words);
});

test('text boxes: symbols people type stay as they typed them', () => {
  for (const words of ['5 * 3 * 2', '# not a heading', '- not a list', '1. not a list', '<b>', 'https://example.com/~sam/*x', 'a_b_c', '[x](y)', '&copy; R&D', 'back\\slash', '~~no~~', '`code`', '+ plus', 'https://example.com/a_b', 'jo_smith@example.com', '_x_']) {
    const p = read('<p></p>');
    p.querySelector('p').textContent = words;
    const shown = read(toHtml(toMarkdown(p.body))).body.textContent.trim();
    assert.equal(shown, words);
  }
});

test('text boxes: pasting from Word and Google Docs keeps the structure only', () => {
  assert.equal(fromHtml('<b style="font-weight:normal"><p style="color:red"><span style="font-weight:700">Hi</span> there</p><p>Two</p></b><script>x</script>'), '**Hi** there\n\nTwo');
  assert.equal(fromHtml('<h1><b>Title</b></h1><div>One</div><div>Two<br></div><div><br></div>'), '## Title\n\nOne\n\nTwo');
  assert.equal(fromHtml('<ul><li>A</li><ul><li>B</li></ul></ul>'), '- A\n  - B');
  assert.equal(fromHtml('<a href="javascript:x">a</a>').includes('](javascript'), true);
  assert.doesNotMatch(toHtml(fromHtml('<a href="javascript:x">a</a>')), /href/);
});

test('text boxes: awkward bold, italic and links survive', () => {
  const shown = html => read(toHtml(fromHtml(html))).body;
  assert.equal(fromHtml('<p><b>Open now</b><b>.</b></p>'), '**Open now.**');
  assert.equal(shown('<p>Room<b>(first floor)</b></p>').querySelector('strong').textContent, 'first floor)');
  assert.equal(shown('<p><b>One<br><br>Two</b></p>').querySelectorAll('strong').length, 2);
  assert.equal(shown('<p>Book now!<a href="/contact/">here</a></p>').querySelector('a').textContent, 'here');
  assert.equal(shown('<ol><li>A</li><ol><li>B</li></ol><li>C</li></ol>').querySelector('ol ol').textContent.trim(), 'B');
  assert.equal(shown('<p><i>x\\</i><b>one</b></p>').textContent.replace('\u200b', '').trim(), 'x\\one');
  assert.equal(fromHtml('<pre>one<br>two</pre>'), '```\none\ntwo\n```');
  assert.equal(fromHtml('<pre><div>one</div><div>two</div></pre>'), '```\none\ntwo\n```');
  assert.equal(shown('<p>See https://example.com/~sam/.</p>').querySelector('a').getAttribute('href'), 'https://example.com/~sam/');
});

test('text boxes: any mix of styles keeps its words and settles after one save', () => {
  let seed = 7;
  const random = () => {   // mulberry32, so a failure can be repeated
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  const pick = list => list[random() % list.length];
  for (let i = 0; i < 4000; i++) {
    let html = '';
    for (let n = 0; n < 5; n++) {
      const words = pick(['one', 'two ', ' three', 'a b', '.', '(x)', '!', '“hi”', '5*3', 'é', '-', '  ', 'end:', '#1', '_u_', '~']);
      html += pick([w => w, w => `<b>${w}</b>`, w => `<i>${w}</i>`, w => `<b><i>${w}</i></b>`, w => `<b>${w}<i>in</i></b>`, w => `<i><b>in</b>${w}</i>`, w => `<a href="/x/">${w}</a>`, w => `${w}<br>`, w => `<code>${w}</code>`])(words);
    }
    const plain = node => node.textContent.replace(/[\s\u200b]+/g, '');
    const markdown = fromHtml(`<p>${html}</p>`);
    const back = read(toHtml(markdown)).body;
    assert.equal(plain(back), plain(read(html).body), `${html}\n${markdown}`);
    assert.equal(plain(read(toHtml(fromHtml(toHtml(markdown)))).body), plain(back), html);
  }
});

test('zip: what goes in comes out', async () => {
  const bytes = Buffer.from(await zip({ 'a/é.txt': 'hé', 'b.txt': '123456789' }).arrayBuffer());
  const end = bytes.length - 22;
  assert.equal(bytes.readUInt32LE(end), 0x06054b50);
  const found = {};
  for (let at = bytes.readUInt32LE(end + 16), n = 0; n < bytes.readUInt16LE(end + 10); n++) {
    const [length, size, start] = [bytes.readUInt16LE(at + 28), bytes.readUInt32LE(at + 24), bytes.readUInt32LE(at + 42)];
    const name = bytes.toString('utf8', at + 46, at + 46 + length);
    const data = start + 30 + bytes.readUInt16LE(start + 26);
    found[name] = bytes.toString('utf8', data, data + size);
    if (name === 'b.txt') assert.equal(bytes.readUInt32LE(at + 16), 0xcbf43926);
    at += 46 + length;
  }
  assert.deepEqual(found, { 'a/é.txt': 'hé', 'b.txt': '123456789' });
});

test('the lock file has the Linux packages Cloudflare and cloud agents need', async () => {
  const { packages } = JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url), 'utf8'));
  for (const name of ['@esbuild/linux-x64', '@cloudflare/workerd-linux-64']) {
    assert.ok(Object.keys(packages).some(key => key.endsWith(`node_modules/${name}`)), `${name} is missing: delete node_modules and package-lock.json, then run npm install`);
  }
});
