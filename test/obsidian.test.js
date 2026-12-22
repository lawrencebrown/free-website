// The Obsidian plugin's conversion, and the plugin itself against the real Worker.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { unstable_startWorker as startWorker } from 'wrangler';
import { clean } from '../public/admin/model.js';
import { load } from './fake-obsidian.js';

const { noteToDoc, docToNote } = load().Plugin;
const SITE = 'https://sam.example';
const ID = 'c'.repeat(32);
const upload = async file => ({ id: ID, w: 800, h: 600, file });
const blocksOf = async (body, more) => (await noteToDoc({ title: 'T' }, body, { upload, ...more })).blocks;
const words = async (body, more) => (await blocksOf(body, more)).map(block => block.md).join('|');

test('an article survives going to Obsidian and back', async () => {
  const picture = { id: ID, w: 1800, h: 1200, alt: 'A [big] "tree" | *here* 100%% $5 <b>' };
  const doc = clean('post', {
    title: 'Hello: a "title"', slug: 'hello', description: 'Short', date: '2026-12-22', picture,
    blocks: [
      { type: 'text', md: '## Heading\n\nWords with ==marks== and 5%% of %% and `==code== %%`.\n\n```js\n![[not a picture]]\n%% kept %%\n\n==x==\n```\n\n- One\n  - Two' },
      { type: 'picture', picture, caption: 'She said "hi" (twice)', size: 'wide' },
      { type: 'picture', picture: { ...picture, id: 'sample', alt: '' }, caption: '', size: 'text' }, { type: 'picture', picture: { ...picture, id: 'sample-hands', alt: '' }, caption: '', size: 'text' },
      { type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ', picture, caption: 'x' }, { type: 'preview', href: '/articles/x/', title: '', description: '', picture: null },
      { type: 'split', picture, md: 'Beside\n\n```\nx\n```', side: 'right' },
      { type: 'gallery', pictures: [picture, picture] }, { type: 'quote', text: 'One\nTwo', by: 'Me' },
      { type: 'button', label: 'Go', href: '/contact/' }, { type: 'articles', heading: '' }, { type: 'picture', picture: null, caption: '', size: 'text' }
    ]
  });
  const note = docToNote(doc, SITE);
  const back = clean('post', await noteToDoc(note.props, note.body, { slug: 'hello', upload }));
  // The two-way words are escaped, which reads the same.
  back.blocks[0].md = back.blocks[0].md.replace(/\\([=%])/g, '$1');
  assert.deepEqual(back, doc);
  assert.equal(docToNote(await noteToDoc(note.props, note.body, { upload }), SITE).body.replace(/\\+([=%])/g, '$1'), note.body.replace(/\\+([=%])/g, '$1'));
});

test('private comments never reach the website', async () => {
  assert.equal(await words('One %%secret%% two\n\n%%\nsecret\n```\ncode\n```\n%%\nthree'), 'One  two\n\n\nthree');
  assert.equal(await words('One <!-- secret\nsecret --> two'), 'One  two');
  assert.equal(await words('`%%shown%%` %%secret%%'), '`%%shown%%`');
  await assert.rejects(words('One %% secret'), /never ends/);
  await assert.rejects(words('One <!-- secret'), /never ends/);
});

test('private comments near code are taken out, or the note is refused', async () => {
  for (const body of [
    '- ```\n  a\n\n  b\n  ```\n\nBye %%secret%%', '1. ```sh\n   a\n   ```\n\n<!-- secret -->', '> ```\n> a\n\nBye %%secret%%',
    '- Press the ` key\n- Next %%secret%%\n- Press ` again', 'Text\n    ```\nmore %%secret%%', '~~~ a`b\nx\n~~~\n%%secret%%',
    '- a\n  ```\n  x\nBye %%secret%%\n```\ny\n```', 'One ` two\nx ` y %%secret%% ` z', '```\nopen %%secret%%', '`` a ` %%secret%%', '\\%%secret%%`%%secret%%    `- '
  ]) {
    const sent = await words(body).catch(error => { assert.match(error.message, /isn’t clear/); return ''; });
    assert.doesNotMatch(sent, /secret/, body);
  }
  assert.equal(await words('```html\n<!-- shown -->\n```\n\nBye %%secret%%'), '```html\n<!-- shown -->\n```\n\nBye');
  const doc = await noteToDoc({ title: 'T %%secret%%', description: 'Short %%secret%%', picture: '![[a.png|%%secret%%]]' }, '![[a.png|A %%secret%% tree]]', { upload });
  assert.doesNotMatch(JSON.stringify(doc), /secret/);
});

test('words too long for the website are refused, not cut', async () => {
  await assert.rejects(noteToDoc({ title: 'T', description: 'x'.repeat(301) }, '', { upload }), /301 characters/);
  assert.equal((await blocksOf('![Budget \\|300](a.png)'))[0].picture.alt, 'Budget |300');
});

test('links to notes become links to articles, or just words', async () => {
  const address = name => (name === 'Live' ? '/articles/live/' : null);
  assert.equal(await words('[[Live]] [[Live|that one]] [[Other#Part]] [[a/b/Deep]] [here](Live.md) [gone](Gone%20note.md#x) `[[code]]`', { address }),
    '[Live](/articles/live/) [that one](/articles/live/) Other – Part Deep [here](Live.md) gone `[[code]]`'.replace('[here](Live.md)', 'here'));
  assert.equal(await words('[web](https://example.com/readme.md) ==bright== a==b x == y == z https://e.com/?a==b=='), '[web](https://example.com/readme.md) bright a==b x == y == z https://e.com/?a==b==');
});

test('pictures: on their own line, with words and captions', async () => {
  const blocks = await blocksOf('Before\n![[a.png|A tree|300]]\nAfter\n\n![B \\] c|100x50](my%20pic.jpg "Cap \\"x\\"")\n\n![[a.png]] ![[b.png]]');
  assert.deepEqual(blocks.map(block => block.md ?? `${block.picture.alt}/${block.caption}`), ['Before', 'A tree/', 'After', 'B ] c/Cap "x"', '/', '/']);
  await assert.rejects(blocksOf('Words ![[a.png]] here'), /line of its own/);
  await assert.rejects(blocksOf('![x](https://example.com/x.png)'), /Save this picture/);
  assert.equal((await noteToDoc({ title: 'T', picture: [['a.png']] }, '', { upload })).picture.id, ID);
  assert.equal((await noteToDoc({ title: 'T', picture: '[[a.png|A tree]]' }, '', { upload })).picture.alt, 'A tree');
});

test('what the website can’t show is refused, not mangled', async () => {
  await assert.rejects(words('| a | b |\n| - | - |\n| 1 | 2 |'), /tables/);
  assert.equal(await words('a | b\n---\nc'), 'a | b\n---\nc');
  await assert.rejects(words('```website\n{ "type": "quote", \n```'), /can’t be read/);
  await assert.rejects(words('```website\n{ "type": "qote" }\n```'), /can’t be read/);
});

// ---- Against the real Worker

const PASSWORD = 'a-long-test-password';
let worker, folder, origin, cookie;
before(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'free-website-'));
  worker = await startWorker({
    config: 'wrangler.jsonc', bindings: { ADMIN_PASSWORD: { type: 'secret_text', value: PASSWORD } },
    dev: { persist: folder, server: { port: 0 }, inspector: false, logLevel: 'error' }
  });
  origin = (await worker.url).origin.replace('127.0.0.1', 'localhost');
  const response = await fetch(`${origin}/api/login`, { method: 'POST', headers: { Origin: origin }, body: JSON.stringify({ password: PASSWORD }) });
  cookie = response.headers.get('Set-Cookie').split(';')[0];
});
after(async () => { await worker?.dispose(); await rm(folder, { recursive: true, force: true }); });

const admin = async (method, address, body) => (await fetch(`${origin}/api/${address}`, { method, headers: { Origin: origin, Cookie: cookie }, body: body && JSON.stringify(body) })).json();
const page = async address => (await fetch(origin + address)).text();
async function connected() {
  const { key } = await admin('POST', 'key', {});
  let drop = false;
  const opened = load(async (...request) => {
    const response = await fetch(...request);
    if (drop && request[1].method !== 'GET') { drop = false; throw new Error('lost'); }
    return response;
  });
  await opened.plugin.connect(` ${origin}/#${key}\n`);
  return { ...opened, loseReply: () => { drop = true; } };
}

test('plugin: get, write, send, publish, and changes on both sides', async () => {
  const { plugin, vault, files, said, loseReply } = await connected();
  const note = name => files.get(name).data;
  const type = (name, from, to) => { assert.ok(note(name).includes(from), `${from} in ${note(name)}`); files.get(name).data = note(name).replace(from, to); };

  await plugin.getArticles();
  const first = 'Articles/Your first article.md';
  assert.match(note(first), /website-id: "first-article"/);
  await plugin.getArticles();
  assert.equal(files.size, 3);
  assert.match(said(), /up to date/);

  // An ordinary note, with no properties.
  const file = await vault.create('Ideas/Winter walks.md', 'Wear boots.\n\n%%check this%%\n');
  loseReply();
  await assert.rejects(plugin.send(file, false), /no connection/);
  await plugin.send(file, false);
  assert.match(said(), /draft/);
  assert.equal((await admin('GET', 'items')).items.filter(item => item.title === 'Winter walks').length, 1);
  await plugin.send(file, true);
  assert.match(said(), /Published/);
  const live = await page('/articles/winter-walks/');
  assert.match(live, /Wear boots/);
  assert.doesNotMatch(live, /check this/);

  // A lost reply is not mistaken for a change on the website.
  type(file.path, 'Wear boots.', 'Wear warm boots.');
  loseReply();
  await assert.rejects(plugin.send(file, true), /no connection/);
  await plugin.send(file, true);
  assert.match(await page('/articles/winter-walks/'), /warm boots/);

  // Changed on the website only: the note follows, unless it holds something the website doesn't.
  const change = async (id, md) => {
    const item = await admin('GET', `items/${id}`);
    return admin('PUT', `items/${id}`, { rev: item.rev, doc: { ...(item.draft ?? item.live), blocks: [{ type: 'text', md }] } });
  };
  type(first, 'website-id', 'tags: ["mine"]\nwebsite-id');
  await plugin.send(files.get(first).file, false);
  assert.match(said(), /already has this version/);
  await change('first-article', 'From the website');
  await plugin.getArticles();
  assert.match(note(first), /tags: \["mine"\][\s\S]*From the website/);
  assert.match(said(), /1 note added or updated/);
});

test('plugin: awkward names, refused notes and lost replies', async () => {
  const { plugin, vault, files, said, loseReply } = await connected();
  const titles = async () => (await admin('GET', 'items')).items.filter(item => item.kind === 'post').map(item => item.title);
  const change = async (id, md) => {
    const item = await admin('GET', `items/${id}`);
    await admin('PUT', `items/${id}`, { rev: item.rev, doc: { ...(item.draft ?? item.live), blocks: [{ type: 'text', md }] } });
  };
  const idOf = name => files.get(name).data.match(/website-id: "([^"]+)"/)[1];

  // A note that can't be sent leaves nothing behind.
  const table = await vault.create('Table.md', '| a | b |\n| - | - |');
  await assert.rejects(plugin.send(table, false), /tables/);
  assert.ok(!(await titles()).includes('Table'));
  files.delete('Table.md');

  // The reply to a first publish is lost, then the note is changed. Publishing fills in the address, which isn't a change.
  const file = await vault.create('Walks.md', 'Mine 1 %%private%%');
  await plugin.send(file, false);
  loseReply();
  await assert.rejects(plugin.send(file, true), /no connection/);
  files.get('Walks.md').data = files.get('Walks.md').data.replace('Mine 1', 'Mine 2');
  await plugin.send(file, true);
  assert.match(said(), /Published/);

  // The copy is made even when only the capitals differ from one that is there.
  await vault.create('Website copies/walks.md', 'Old copy');
  await change(idOf('Walks.md'), 'Theirs');
  files.get('Walks.md').data = files.get('Walks.md').data.replace('Mine 2', 'Mine 3');
  await plugin.getArticles();
  assert.match(files.get('Website copies/Walks 2.md').data, /Theirs/);

  // If the copy can't be written, the conflict stays.
  await change(idOf('Walks.md'), 'Theirs again');
  const { create } = vault;
  vault.create = async () => { throw new Error('Disk full'); };
  await plugin.getArticles();
  assert.match(said(), /Disk full/);
  vault.create = create;
  await assert.rejects(plugin.send(file, true), /also changed/);

  for (const title of ['Case Walk', 'case walk']) await admin('POST', 'items', { kind: 'post', title });
  await plugin.getArticles();
  assert.ok(files.has('Articles/Case Walk.md') && files.has('Articles/case walk 2.md') || files.has('Articles/case walk.md') && files.has('Articles/Case Walk 2.md'));

  // The starter article can be put back after it is deleted.
  const { rev } = await admin('GET', 'items/first-article');
  await admin('DELETE', 'items/first-article', { rev });
  const first = [...files.values()].find(entry => entry.data.includes('"first-article"')).file;
  await assert.rejects(plugin.send(first, false), /deleted/);
  await plugin.send(first, false);
  assert.match(said(), /draft/);
});

test('plugin: conflicts keep both versions', async () => {
  const { plugin, vault, files, said } = await connected();
  await plugin.getArticles();
  const file = await vault.create('Both.md', 'Mine');
  await plugin.send(file, true);
  const id = files.get('Both.md').data.match(/website-id: "([^"]+)"/)[1];
  const change = async md => {
    const item = await admin('GET', `items/${id}`);
    await admin('PUT', `items/${id}`, { rev: item.rev, doc: { ...(item.draft ?? item.live), blocks: [{ type: 'text', md }] } });
  };
  await change('Theirs');
  await assert.rejects(plugin.send(file, true), /now shows that version/);
  assert.match(files.get('Both.md').data, /Theirs/);

  await change('Theirs again');
  files.get('Both.md').data = files.get('Both.md').data.replace('Theirs', 'Mine again');
  await assert.rejects(plugin.send(file, true), /also changed on the website/);
  assert.match(files.get('Both.md').data, /Mine again/);
  assert.match(files.get('Website copies/Both.md').data, /Theirs again/);
  assert.doesNotMatch(files.get('Website copies/Both.md').data, /website-id/);
  await plugin.send(file, true);
  assert.match(await page('/articles/both/'), /Mine again/);

  // A note with a private comment is never replaced.
  files.get('Both.md').data += '%%private%%\n';
  await plugin.send(file, false);
  await change('Third');
  await plugin.getArticles();
  assert.match(said(), /also changed/);
  assert.match(files.get('Both.md').data, /private/);

  // A copied note must not write over the first.
  await vault.create('Both copy.md', files.get('Both.md').data);
  await assert.rejects(plugin.send(file, true), /same article/);
  files.delete('Both copy.md');

  const { rev } = await admin('GET', `items/${id}`);
  await admin('DELETE', `items/${id}`, { rev });
  await assert.rejects(plugin.send(file, false), /deleted from the website/);
  await plugin.send(file, false);
  assert.match(said(), /draft/);

  await admin('DELETE', 'key', {});
  await assert.rejects(plugin.send(file, false), /connection no longer works/);
});
