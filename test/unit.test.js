// Quick checks with no server. Cloudflare runs these before each deploy (npm run build),
// so a change that breaks them never reaches the live site.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { parseHTML } from 'linkedom';
import { newBackup, openBackup } from '../public/admin/backup.js';
import { crc32, inflateSync } from 'node:zlib';
import { PATHS } from '../public/admin/icons.js';
import { review } from '../public/admin/review.js';
import { letterIcon, letterOf } from '../src/icon.js';
import { toMarkdown } from '../public/admin/markdown.js';
import { BLOCKS, clean, contrast, FONTS, LANGUAGES, LAYOUTS, link, pageSlug, problems, tooBig, slugify, videoId, wordsOn } from '../public/admin/model.js';
import { build, cleanAnswers, FIRST, HOME, KINDS, OPENINGS, PALETTES, TYPEFACES } from '../public/admin/setup.js';
import { network } from '../src/auth.js';
import site from '../src/index.js';
import { sections, toHtml } from '../src/markdown.js';
import { feed, missing, page, theme, themeKey } from '../src/render.js';
import { liveItems, loadStarter } from '../src/store.js';
import { WORDS } from '../src/words.js';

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

test('content: a part this version doesn’t know is kept, never shown, and comes back when it is known', () => {
  const prices = { type: 'prices', rows: [{ name: 'Garden <b>tidy', price: '£120' }] };
  const once = clean('page', { title: 'A', blocks: [prices] });
  assert.deepEqual(once.blocks, [{ type: 'kept', was: prices }]);
  assert.deepEqual(clean('page', once), once, 'saving again changes nothing');
  assert.doesNotMatch(drawn([prices]), /tidy|kept/);
  assert.deepEqual(problems('page', once), []);
  assert.deepEqual(clean('page', { blocks: [{ type: 'kept', was: { type: 'text', md: 'Back.' } }] }).blocks, [{ type: 'text', md: 'Back.' }]);
  assert.deepEqual(clean('page', { blocks: [{ type: 'kept' }, { type: 'kept', was: { type: 'kept', was: prices } }] }).blocks, []);
  const huge = { ...prices, rows: ['x'.repeat(100000)] };
  assert.match(tooBig({ blocks: [huge] }), /too long/);
});

test('content: anything unknown or malformed is dropped', () => {
  const doc = clean('page', { title: 5, evil: 1, blocks: [{ type: '<script>' }, { evil: 1 }, 5, null, { type: 'picture', picture: { id: '../x' }, size: 'huge' }] });
  assert.deepEqual(doc.blocks, [{ type: 'picture', picture: null, caption: '', size: 'text' }]);
  assert.equal('evil' in doc, false);
  assert.equal(clean('post', { date: '2026-02-31' }).date, '');
  assert.equal(clean('page', { blocks: [{ type: 'text', md: 'a\0b\u0007c\td\ne' }] }).blocks[0].md, 'abc\td\ne');
  assert.equal(clean('settings', { colours: { text: 'red;}' } }).colours.text, '#18201c');
  assert.equal(problems('page', clean('page', { title: 'A', blocks: [{ type: 'button', label: 'Go', href: 'nope' }] })).length, 1);
});

test('sign-in: one connection is one visitor, however its address is written', () => {
  assert.equal(network('203.0.113.9'), '203.0.113.9');
  for (const ip of ['2001:db8:1:2::5', '2001:0DB8:0001:0002:a:b:c:d']) assert.equal(network(ip), '2001:db8:1:2::/64');
  assert.equal(network('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(network('::1'), '0:0:0:0::/64');
});

test('an unencrypted visit to the owner’s address is sent to the encrypted one', async () => {
  const at = (address, headers) => site.fetch(new Request(address, { headers }), {});
  const response = await at('http://www.example.com/admin/?a=1');
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('Location'), 'https://www.example.com/admin/?a=1');
  // A tunnel used while developing has encrypted the visitor's side already.
  assert.equal((await at('http://tunnel.example.com/', { 'X-Forwarded-Proto': 'https' })).status, 200);
  for (const address of ['https://www.example.com/', 'http://localhost:8787/', 'http://192.168.1.5:8787/', 'http://[::1]:8787/']) {
    assert.equal((await at(address)).status, 200, address);
  }
});

test('setup: every kind of site is ready to publish and easy to read', () => {
  for (const kind of Object.values(KINDS)) for (const { id, kind: type, doc } of build({ ...FIRST, ...kind.start })) {
    assert.deepEqual(problems(type, clean(type, doc)), [], id);
  }
});

test('colours: words can be read on every set, and on any colour the owner chooses', () => {
  const mix = (a, b, part) => `#${[1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * part + parseInt(b.slice(i, i + 2), 16) * (1 - part)).toString(16).padStart(2, '0')).join('')}`;
  for (const [name, { colours }] of Object.entries(PALETTES)) {
    const { background, text, link: links, accent } = colours;
    assert.deepEqual(clean('settings', { colours }).colours, colours, name);
    // The same shades as in public/assets/site.css.
    const tint = mix(links, background, 0.08);
    for (const [words, under] of [[text, background], [links, background], [mix(text, background, 0.75), background], [mix(text, background, 0.75), tint], [links, tint], [text, tint], [wordsOn(links, colours), links], [wordsOn(accent, colours), accent]]) {
      assert.ok(contrast(words, under) >= 4.5, `${name}: ${words} on ${under}`);
    }
  }
  for (const odd of ['#808080', '#ff0000', '#00ff00', '#777777', '#f4c84a']) assert.ok(contrast(wordsOn(odd, { background: '#ffffff', text: '#444444' }), odd) >= 4.5, odd);
  assert.match(theme({ colours: PALETTES.yellow.colours }), /--accent: #f4c84a; --on-accent: #1b1b18/);
});

test('setup: every mix of layout, opening and home page draws, with no part left out', () => {
  for (const layout of Object.keys(LAYOUTS)) for (const opening of Object.keys(OPENINGS)) for (const pages of [[], ['about', 'articles', 'contact']]) for (const email of ['', 'sam@example.com']) {
    const answers = cleanAnswers({ ...FIRST, layout, opening, pages, email, home: Object.keys(HOME) });
    const site = loadStarter('page', '', liveItems(build(answers)));
    const html = page(site, site.item, site.item.live, 'https://example.com');
    const at = JSON.stringify(answers);
    assert.equal(html.match(/<h1/g).length, 1, at);
    assert.match(html, /What I offer[\s\S]*Your third service/, at);
    assert.match(html, pages.length || email ? /class="button"[^>]*>Get in touch/ : /<h2>Get in touch/, at);
    assert.equal(/Your first article/.test(html), pages.length > 0, at);
    assert.doesNotMatch(html, /undefined|\[object/, at);
    if (!pages.length) assert.match(html, /<body class="columns home">/, 'one page has one layout');
  }
  assert.ok(TYPEFACES.every(name => FONTS[name]));
});

test('words on a page: big headings start a section, and short services become rows', () => {
  const parts = sections('Hello\n\n## One\n\n### A\n\nShort.\n\n### B\n\nAlso [short](/x/).\n\n[All](/services/)\n\n## Two\n\n> ## not a section\n\n### C\n\nOne alone.');
  assert.deepEqual(parts.map(part => [part.heading, part.rows]), [['', false], ['<h2>One</h2>', true], ['<h2>Two</h2>', false]]);
  assert.equal(parts[1].html.match(/<li>/g).length, 2);
  assert.match(parts[1].html, /<\/ul><p><a href="\/services\/">All<\/a><\/p>/);
  assert.match(parts[2].html, /<blockquote>\s*<h2>not a section/);
  assert.equal(sections(`## Long\n\n### A\n\n${'word '.repeat(80)}\n\n### B\n\nShort.`)[0].rows, false);
  assert.doesNotMatch(JSON.stringify(sections('## <img src=x>\n\n### <script>\n\na\n\n### b\n\n<b>')), /<(img|script|b)[ >]/);
});

const drawn = (blocks, kind = 'post') => {
  const site = loadStarter(kind, kind === 'post' ? 'your-first-article' : 'about');
  return page(site, site.item, clean(kind, { ...site.item.live, blocks }), 'https://example.com');
};

test('videos: only YouTube, and nothing is asked of it until someone presses play', () => {
  for (const address of ['https://youtu.be/dQw4w9WgXcQ?si=x', 'youtube.com/watch?v=dQw4w9WgXcQ&t=1', 'https://m.youtube.com/watch?app=x&v=dQw4w9WgXcQ', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ']) assert.equal(videoId(address), 'dQw4w9WgXcQ', address);
  for (const bad of ['', 'https://vimeo.com/1', 'https://evil.example/youtu.be/dQw4w9WgXcQ', 'https://youtu.be/short', 'javascript:youtu.be/dQw4w9WgXcQ', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ']) assert.equal(videoId(bad), null, bad);
  const html = drawn([{ type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ', caption: '<b>Bulbs.' }]);
  assert.match(html, /<script src="\/assets\/video.js" defer>/);
  assert.match(html, /&lt;b&gt;Bulbs\. Loads from YouTube/);
  assert.doesNotMatch(html, /<iframe|ytimg/);
  assert.doesNotMatch(drawn([]), /video\.js/);
  assert.equal(problems('post', clean('post', { title: 'A', date: '2026-01-01', blocks: [{ type: 'video', url: 'https://vimeo.com/1' }] })).length, 1);
});

test('link previews: fill themselves in for an article here, and need a title for anywhere else', () => {
  const own = drawn([{ type: 'preview', href: '/articles/second-article/' }]);
  assert.match(own, /class="preview"><img[^>]*alt=""[^>]*><div><a href="\/articles\/second-article\/">A question people often ask you<\/a><p>Answer it once/);
  assert.doesNotMatch(drawn([{ type: 'preview', href: 'javascript:x', title: 'x' }]), /class="preview"/);
  const fix = blocks => problems('page', clean('page', { title: 'A', blocks })).length;
  assert.equal(fix([{ type: 'preview', href: 'https://example.com' }]), 1);
  assert.equal(fix([{ type: 'preview', href: '/articles/x/' }]), 0);
});

test('something left empty is reported once, in words that make sense', () => {
  const page = blocks => problems('page', clean('page', { title: 'A', blocks }));
  const links = list => problems('settings', clean('settings', { name: 'A', links: list }));
  assert.deepEqual(page([{ type: 'button' }]), ['One of the buttons is empty. Fill it in, or remove it.']);
  assert.deepEqual(page([{ type: 'preview' }]), ['One of the link previews is empty. Fill it in, or remove it.']);
  assert.deepEqual(links([{ label: '', href: '' }]), ['One of the links is empty. Fill it in, or remove it.']);
  assert.deepEqual(links([{ label: 'Instagram', href: '' }]), ['The link “Instagram” needs a web address, such as https://example.com.']);
  assert.deepEqual(links([{ label: '', href: 'https://example.com' }]), ['Every link needs a name.']);
});

test('lists of articles on one page carry on from each other', () => {
  const site = loadStarter('page', '');
  const post = site.posts[0];
  site.posts = Array.from({ length: 12 }, (_, n) => ({ ...post, id: `p${n}`, slug: `p${n}`, title: `Number ${n}.` }));
  const html = page(site, site.item, clean('page', { title: 'Home', blocks: [{ type: 'featured', post: 'p2' }, { type: 'articles' }, { type: 'articles', heading: 'Older', list: 'titles' }] }), 'https://example.com');
  assert.deepEqual([...html.matchAll(/Number (\d+)\./g)].map(match => Number(match[1])), [2, 0, 1, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(html.match(/See all articles/g).length, 1);
});

test('settings saved before there were layouts still open', () => {
  const old = clean('settings', { name: 'Sam' });
  assert.deepEqual([old.layout, old.list], ['columns', 'words']);
  assert.equal(clean('settings', { menu: 'side' }).layout, 'side');
  assert.equal(clean('settings', { menu: 'top' }).layout, 'columns');
  const earlier = clean('settings', { font: 'system', colours: { background: '#191a1c', text: '#ececec', link: '#ff8800' } });
  assert.deepEqual([earlier.font, earlier.colours], ['system', { background: '#191a1c', text: '#ececec', link: '#ff8800', accent: '#ff8800' }]);
  const kept = clean('page', { title: 'A', blocks: [{ type: 'quote', text: 'q' }, { type: 'gallery', pictures: [{ id: 'sample', w: 1, h: 1 }] }, { type: 'articles', heading: 'x' }] }).blocks;
  assert.deepEqual([kept[0].size, kept[1].pictures[0].id, kept[1].caption, kept[2].list], ['large', 'sample', '', '']);
});

test('contrast', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff')), 21);
  assert.ok(contrast('#777777', '#ffffff') < 4.5);
});

test('before search: every ready-made page counts as a sample, and the owner’s own words never do', () => {
  const asItems = built => built.map(({ id, kind, doc }) => ({ id, kind, live: clean(kind, doc) }));
  const ids = found => found.map(({ id }) => id).sort();
  const own = 'I help people in Leeds with their very first garden.';
  for (const [kind, { start }] of Object.entries(KINDS)) {
    const items = asItems(build({ ...FIRST, kind, ...start, name: 'Sam', description: own, email: 'sam@example.com' }));
    const found = review(items, items.find(item => item.kind === 'settings').live);
    assert.equal(found.name, false, kind);
    assert.deepEqual(ids(found.samples), items.filter(item => !['settings', 'articles'].includes(item.id)).map(({ id }) => id).sort(), kind);
    assert.deepEqual(found.pictures, [], kind);
  }
  const picture = { id: 'a'.repeat(32), w: 9, h: 9, alt: '' };
  const page = (id, doc) => ({ id, kind: 'page', live: clean('page', { title: id, ...doc }) });
  const items = [
    page('home', { heading: own, blocks: [{ type: 'text', md: `${own}\n\n## About me\n\nI grew up here.\n\n[More about me](/about/)` }] }),
    page('articles', { blocks: [] }),
    page('about', { description: 'About Sam', blocks: [{ type: 'text', md: 'Mine.\n\n- A professional body you belong to' }] }),
    page('work', { description: 'Work', blocks: [{ type: 'gallery', pictures: [picture] }] }),
    page('links', { blocks: [{ type: 'preview', href: 'https://example.com', title: 'x', picture }] }),
    { id: 'draft', kind: 'page', live: null, draft: {} }
  ];
  const found = review(items, clean('settings', {}));
  assert.equal(found.name, true);
  assert.deepEqual([ids(found.samples), ids(found.pictures), ids(found.descriptions)], [['about'], ['work'], ['links']]);
});

test('sharing: the copy only counts while it is of the picture the page shows', () => {
  const [one, two] = ['a', 'b'].map(char => ({ id: char.repeat(32), w: 1800, h: 1200, alt: 'A "tree"' }));
  const doc = clean('page', { title: 'About', slug: 'about', blocks: [{ type: 'picture', picture: one }], share: one.id });
  assert.equal(doc.share, one.id);
  assert.equal(clean('page', { ...doc, blocks: [{ type: 'picture', picture: two }] }).share, '');
  const settings = clean('settings', { name: 'Sam', picture: two, share: two.id });
  const draw = (item, doc, settings) => page({ settings, menu: [], posts: [] }, { kind: 'page', ...item }, doc, 'https://x.example');
  const about = draw({ id: 'about', slug: 'about' }, doc, settings);
  assert.match(about, new RegExp(`og:image" content="https://x.example/pictures/${one.id}/share">\\s*<meta property="og:image:width" content="1200">\\s*<meta property="og:image:height" content="630">`));
  assert.match(about, /og:image:alt" content="A &quot;tree&quot;"/);
  assert.match(draw({ id: 'home', slug: '' }, doc, settings), new RegExp(`og:image" content="https://x.example/pictures/${two.id}/share`), 'the owner’s choice comes first on the home page');
  const older = draw({ id: 'about', slug: 'about' }, { ...doc, share: undefined }, settings);
  assert.match(older, new RegExp(`${one.id}/large">\\s*<meta property="og:image:width" content="1800">`));
  assert.match(draw({ id: 'words', slug: 'words' }, clean('page', { title: 'Words' }), settings), new RegExp(two.id));
  assert.doesNotMatch(draw({ id: 'words', slug: 'words' }, clean('page', { title: 'Words' }), clean('settings', { name: 'Sam' })), /og:image/);
});

test('search engines: facts about the site and its articles, and nothing in them can run', () => {
  const site = { settings: clean('settings', { name: 'Sam </script><b>', description: 'I help people with gardens.', who: 'person' }), menu: [], posts: [] };
  const read = html => JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(html)?.[1] ?? 'null');
  const home = (settings = site.settings) => page({ ...site, settings }, { id: 'home', kind: 'page', slug: '' }, clean('page', { title: 'Home' }), 'https://x.example');
  assert.deepEqual(read(home()), { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Sam </script><b>', inLanguage: 'en', url: 'https://x.example/',
    description: 'I help people with gardens.', publisher: { '@type': 'Person', name: 'Sam </script><b>', url: 'https://x.example/' } });
  const doc = clean('post', { title: 'Bulbs', description: 'When to plant.', date: '2026-10-01', picture: { id: 'a'.repeat(32), w: 1800, h: 1200, alt: '' } });
  const post = (published, settings = site.settings) => page({ ...site, settings }, { id: 'p', kind: 'post', slug: 'bulbs', published }, doc, 'https://x.example');
  const later = post('2026-10-05T09:00:00.000Z');
  assert.deepEqual(read(later), { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: 'Bulbs', inLanguage: 'en', description: 'When to plant.',
    image: `https://x.example/pictures/${'a'.repeat(32)}/large`, datePublished: '2026-10-01', dateModified: '2026-10-05T09:00:00.000Z',
    mainEntityOfPage: 'https://x.example/articles/bulbs/', author: { '@type': 'Person', name: 'Sam </script><b>', url: 'https://x.example/' } });
  assert.match(later, /article:published_time" content="2026-10-01"[\s\S]*article:modified_time" content="2026-10-05T/);
  assert.doesNotMatch(post('2026-10-01T09:00:00.000Z'), /modified/i);
  // Who it is isn't guessed.
  assert.equal(read(post(undefined, clean('settings', { name: 'Sam' }))).author, undefined);
  assert.equal(read(page(site, { id: 'about', kind: 'page', slug: 'about' }, clean('page', { title: 'About' }), 'https://x.example')), null);
});

test('language: the words the site adds, its dates and what programs are told follow the setting', () => {
  assert.deepEqual(Object.keys(WORDS).sort(), Object.keys(LANGUAGES).sort());
  for (const [language, words] of Object.entries(WORDS)) {
    assert.deepEqual(Object.keys(words), Object.keys(WORDS.en), language);
    assert.ok(words.picture.includes('{n}'), language);
    for (const word of Object.values(words)) assert.doesNotMatch(word, /[<>&"]/, `${language}: goes into the page as it is`);
    assert.deepEqual(Intl.DateTimeFormat.supportedLocalesOf(language), [language]);
  }
  const doc = clean('post', { title: 'Bulbs', date: '2026-10-01', blocks: [{ type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ' }] });
  const site = language => ({ settings: clean('settings', { name: 'Sam', email: 'sam@x.example', language }), menu: [], posts: [] });
  const draw = language => page(site(language), { id: 'p', kind: 'post', slug: 'bulbs' }, doc, 'https://x.example');
  const german = draw('de');
  for (const part of ['<html lang="de"', '"inLanguage":"de"', '1. Oktober 2026', 'Zum Inhalt springen', '<h2>Kontakt</h2>', 'Video abspielen', 'von YouTube geladen']) assert.ok(german.includes(part), part);
  assert.match(draw('en-US'), /<html lang="en-US"[\s\S]*October 1, 2026/);
  // A site from an earlier version, or a language this version doesn't know.
  for (const other of [undefined, 'xx', '"><b>', 'constructor']) assert.match(draw(other), /<html lang="en"[\s\S]*Skip to content[\s\S]*1 October 2026/);
  assert.match(missing(site('fr'), 'https://x.example'), /<html lang="fr"[\s\S]*Page introuvable[\s\S]*page d’accueil/);
  assert.match(feed(site('fr'), 'https://x.example'), /<language>fr<\/language>/);
});

test('addresses: letters from other languages become plain ones', () => {
  assert.equal(slugify('Über die Straße'), 'uber-die-strasse');
  assert.equal(slugify('Smørrebrød på Ærø'), 'smorrebrod-pa-aero');
  assert.equal(slugify('Łódź'), 'lodz');
  assert.equal(slugify('IŞIK Kapısı İstanbul'), 'isik-kapisi-istanbul');
  assert.equal(slugify('Garden™'), 'gardentm');
});

test('home page title: the name and what they do, when that is short', () => {
  const title = (name, description) => /<title>(.*)<\/title>/.exec(page({ settings: clean('settings', { name, description }), menu: [], posts: [] }, { id: 'home', kind: 'page', slug: '' }, clean('page', { title: 'Home' }), 'https://x.example'))[1];
  assert.equal(title('Sam', 'Garden design in Leeds.'), 'Sam – Garden design in Leeds');
  assert.equal(title('Sam', 'I help people all over the north of England with their very first garden.'), 'Sam');
  assert.equal(title('Sam', 'Sam designs gardens.'), 'Sam');
  assert.equal(title('Sam', ''), 'Sam');
});

test('the first picture is fetched early, and only that one', () => {
  for (const [slug, kind] of [['', 'page'], ['your-first-article', 'post']]) {
    const site = loadStarter(kind, slug);
    const html = page(site, site.item, site.item.live, 'https://x.example');
    assert.equal(html.split('fetchpriority="high"').length, 2);
    assert.match(/<img [^>]*>/.exec(html)[0], /fetchpriority="high"/);
  }
  assert.match(theme({ colours: PALETTES.night.colours }), /color-scheme: dark/);
  assert.match(theme({ colours: PALETTES.green.colours }), /color-scheme: light/);
});

test('icon: any name gets one, and it is a whole PNG', () => {
  for (const [name, letter] of [['sam jones', 'S'], ['“Élan”', 'E'], ['3 Bees', '3'], ['山田', ''], ['Жук', ''], ['', ''], ['🌱', '']]) assert.equal(letterOf(name), letter, name);
  for (const { colours } of Object.values(PALETTES)) {
    const png = Buffer.from(letterIcon({ name: 'Sam', colours }));
    let at = 8;
    const pieces = {};
    while (at < png.length) {
      const size = png.readUInt32BE(at);
      const named = png.subarray(at + 4, at + 8 + size);
      assert.equal(png.readUInt32BE(at + 8 + size), crc32(named));
      pieces[named.toString('latin1', 0, 4)] = named.subarray(4);
      at += 12 + size;
    }
    assert.deepEqual(Object.keys(pieces), ['IHDR', 'PLTE', 'IDAT', 'IEND']);
    assert.equal(inflateSync(pieces.IDAT).length, 192 * 97);
    assert.equal(`#${pieces.PLTE.subarray(0, 3).toString('hex')}`, colours.accent);
  }
});

test('every kind of part has a drawing in the editing page', () => {
  assert.deepEqual(Object.keys(BLOCKS).filter(type => !PATHS[type]), []);
});

test('every starter page draws, with one h1 and escaped words', () => {
  for (const [kind, slug] of [['page', ''], ['page', 'about'], ['page', 'services'], ['page', 'articles'], ['page', 'contact'], ['post', 'your-first-article']]) {
    const site = loadStarter(kind, slug);
    site.settings.name = '"><script>';
    const html = page(site, site.item, site.item.live, 'https://example.com');
    assert.equal(html.match(/<h1/g).length, 1, slug);
    // Facts for search engines are data, which browsers never run.
    assert.doesNotMatch(html, /<script(?! type="application\/ld\+json">)/);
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

test('backups: come back whole, old ones too, and one cut short is refused', async () => {
  const content = { format: 'free-website-1', at: '2026-12-23', items: [{ id: 'home', live: { title: 'Zoë 你好 "pictures":[' } }], redirects: [] };
  const pictures = [1, 2, 3].map(n => ({ id: `${n}`, name: `né\n${n}.jpg`, files: { large: `data:image/webp;base64,${'A'.repeat(90_000)}` } }));
  const all = async file => {
    const backup = await openBackup(file);
    const found = [];
    for await (const picture of backup.pictures()) found.push(picture);
    assert.equal(backup.count, found.length);
    return { ...backup.content, pictures: found };
  };
  for (const some of [[], pictures.slice(0, 1), pictures]) {
    const backup = newBackup(content);
    for (const picture of some) backup.add(picture);
    const file = backup.file();
    assert.deepEqual(JSON.parse(await file.text()), { ...content, pictures: some });
    assert.deepEqual(await all(file), { ...content, pictures: some });
    assert.deepEqual(await all(new Blob([JSON.stringify({ ...content, pictures: some })])), { ...content, pictures: some });
    await assert.rejects(openBackup(file.slice(0, file.size - 2)));
  }
  await assert.rejects(openBackup(new Blob(['{"a":1}'])));
});

test('pictures in a gallery have a name for people who can’t see them', () => {
  const picture = { id: 'a'.repeat(32), w: 10, h: 10, alt: '' };
  const home = loadStarter('page', '');
  const html = page(home, home.item, clean('page', { title: 'A', blocks: [{ type: 'gallery', pictures: [picture, { ...picture, alt: 'A pot' }] }] }), 'https://x.example');
  assert.match(html, /aria-label="Picture 1, full size"><img[^>]*alt=""/);
  assert.match(html, /large"><img[^>]*alt="A pot"/);
});

test('colours: browsers keep the file, but only while it is written the same way', async () => {
  const { settings } = loadStarter('page', '');
  const at = async key => (await site.fetch(new Request(`https://x.example/theme.css?${key}`), {})).headers.get('Cache-Control');
  assert.match(await at(themeKey(settings)), /immutable/);
  assert.equal(await at(themeKey(settings).replace(/-.*/, '-0')), 'no-cache');
  assert.equal(await at(themeKey(settings).replace(/-.*/, '')), 'no-cache');
});

test('the lock file has the Linux packages Cloudflare and cloud agents need', async () => {
  const { packages } = JSON.parse(await readFile(new URL('../package-lock.json', import.meta.url), 'utf8'));
  for (const name of ['@esbuild/linux-x64', '@cloudflare/workerd-linux-64']) {
    assert.ok(Object.keys(packages).some(key => key.endsWith(`node_modules/${name}`)), `${name} is missing: delete node_modules and package-lock.json, then run npm install`);
  }
});
