// Uses the whole website in a real browser, as its owner and as a visitor, and takes pictures of it.
// Not part of `npm test`, because it needs a browser:
//
//   npm install --no-save playwright
//   npx playwright install --with-deps chromium webkit firefox
//   node test/browser.js                  Chromium
//   node test/browser.js webkit firefox   Safari's engine and Firefox
//
// It starts its own copy of the site with an empty database and never touches a real one.
// Pictures and a page that shows them all go in .wrangler/pictures/.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as playwright from 'playwright';
import { FONTS, LANGUAGES, LAYOUTS } from '../public/admin/model.js';
import { KINDS, PALETTES, TYPEFACES } from '../public/admin/setup.js';

const OUT = '.wrangler/pictures';
const SIZES = { phone: [375, 812], computer: [1280, 800] };
const engines = process.argv.slice(2).length ? process.argv.slice(2) : ['chromium'];
const found = [];   // problems
const shots = [];
let checks = 0;

const expect = (ok, where, problem) => { checks++; if (!ok) { found.push(`${where}: ${problem}`); console.log(`  ✖ ${where}: ${problem}`); } };

/** A fresh copy of the site. HTTPS, because Safari only keeps the sign-in cookie there. */
async function start(port) {
  const folder = await mkdtemp(join(tmpdir(), 'free-website-'));
  const password = randomBytes(12).toString('hex');
  await writeFile(join(folder, 'env'), `ADMIN_PASSWORD=${password}\n`);
  const server = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--port', port, '--inspector-port', port + 1000,
    '--local-protocol', 'https', '--persist-to', join(folder, 'data'), '--env-file', join(folder, 'env')], { env: { ...process.env, CI: '1' } });
  let log = '';
  await new Promise((ready, fail) => {
    const read = data => { log += data; if (/Ready on/.test(log)) ready(); };
    server.stdout.on('data', read);
    server.stderr.on('data', read);
    server.on('exit', () => fail(new Error(`The site didn't start.\n${log}`)));
    setTimeout(() => fail(new Error(`The site took too long to start.\n${log}`)), 60_000).unref();
  });
  const stop = async () => {
    server.removeAllListeners('exit');
    const gone = new Promise(done => server.once('exit', done));
    server.kill('SIGINT');
    await gone;
    await rm(folder, { recursive: true, force: true });
  };
  return { url: `https://localhost:${port}`, password, stop };
}

/** Everything that should be true of any page, whatever is on it. */
async function look(page, where, { picture } = {}) {
  for (const [size, [width, height]] of Object.entries(SIZES)) {
    await page.setViewportSize({ width, height });
    await page.evaluate(async () => {
      for (const image of document.images) image.loading = 'eager';
      await Promise.all([...document.images].map(image => image.complete || new Promise(done => { image.onload = image.onerror = done; })));
    });
    const seen = await page.evaluate(() => {
      const wide = document.documentElement.clientWidth;
      const name = node => `${node.tagName.toLowerCase()}${node.className ? `.${node.className}` : ''} “${node.textContent.trim().slice(0, 30)}”`;
      const visible = node => node.checkVisibility?.({ checkVisibilityCSS: true }) ?? true;
      return {
        across: document.documentElement.scrollWidth - wide,
        outside: [...document.body.querySelectorAll('*')].filter(node => visible(node) && node.getBoundingClientRect().right > wide + 1).slice(0, 3).map(name),
        overlaps: [...document.querySelectorAll('main .block, main li, .site-header, .site-footer .frame')].flatMap(parent => {
          const boxes = [...parent.children].filter(visible).map(node => [node, node.getBoundingClientRect()]);
          return boxes.flatMap(([a, one], index) => boxes.slice(index + 1).filter(([, two]) =>
            Math.min(one.right, two.right) - Math.max(one.left, two.left) > 1 && Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top) > 1).map(([b]) => `${name(a)} and ${name(b)}`));
        }).slice(0, 3),
        broken: [...document.images].filter(image => !image.naturalWidth).map(image => image.src),
        noAlt: [...document.images].filter(image => !image.hasAttribute('alt')).map(image => image.src),
        headings: document.querySelectorAll('h1').length,
        unnamed: [...document.querySelectorAll('a, button, input:not([type=hidden]), textarea')].filter(node => visible(node)
          && !(node.textContent.trim() || node.getAttribute('aria-label') || node.labels?.length || node.querySelector('img[alt]:not([alt=""])'))).map(name)
      };
    });
    const at = `${where}, ${size}`;
    expect(seen.across <= 0, at, `scrolls sideways by ${seen.across}px. ${seen.outside.join(', ')}`);
    expect(!seen.overlaps.length, at, `parts on top of each other: ${seen.overlaps.join(', ')}`);
    expect(!seen.broken.length, at, `pictures that don't show: ${seen.broken.join(', ')}`);
    expect(!seen.noAlt.length, at, `pictures with no alt attribute: ${seen.noAlt.join(', ')}`);
    expect(seen.headings === 1, at, `${seen.headings} main headings`);
    expect(!seen.unnamed.length, at, `controls with no name: ${seen.unnamed.join(', ')}`);
    if (picture !== false) {
      const file = `${where} ${size}`.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.png';
      // Taking a picture adds a style to the page, which our security rules refuse. That isn't the site's fault.
      page.posing = true;
      await page.screenshot({ path: join(OUT, file), fullPage: true });
      page.posing = false;
      expect(!shots.some(shot => shot.file === file), at, 'two pictures have the same name');
      shots.push({ file, where, size });
    }
  }
}

/** Opens every page a visitor can reach from the homepage. */
async function visit(page, url, where) {
  const queue = ['/'];
  const done = new Set();
  while (queue.length) {
    const path = queue.shift();
    if (done.has(path)) continue;
    done.add(path);
    const response = await page.goto(url + path);
    expect(response.status() === 200, `${where} ${path}`, `answered ${response.status()}`);
    await look(page, `${where} ${path === '/' ? 'home' : path}`);
    queue.push(...await page.$$eval('a[href^="/"]', links => links.map(link => link.getAttribute('href').split('#')[0]).filter(path => !path.includes('.'))));
  }
  return done;
}

const next = page => page.locator('form button.primary').click();
const title = (page, words) => page.getByRole('heading', { level: 1, name: words, exact: true }).waitFor();

async function setup(page, url, kind, { layout, palette, font }) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${url}/admin/#/setup`);
  await page.reload();
  await title(page, 'About you');
  await page.getByLabel('Name of your site').fill('Sam Example');
  await page.getByLabel('What you do, in one sentence').fill('I help people with their first garden.');
  await page.getByLabel('Email').fill('sam@example.com');
  await next(page);
  await title(page, 'What is it for?');
  await page.getByLabel(KINDS[kind].name).check();
  await next(page);
  await title(page, 'Your pages');
  // One page has only one layout, so it isn't asked about.
  if (KINDS[kind].start.pages.length) await page.getByRole('radio', { name: LAYOUTS[layout].name }).check();
  else expect(!await page.getByRole('radio', { name: LAYOUTS.side.name }).isVisible(), `${page.engine} setup`, 'asks for a layout on a site with one page');
  await next(page);
  await title(page, 'Your home page');
  await next(page);
  if (KINDS[kind].start.pages.includes('articles')) { await title(page, 'Your articles'); await next(page); }
  await title(page, 'The look');
  await page.getByLabel(palette, { exact: true }).check();
  await page.getByLabel(font, { exact: true }).check();
  await page.waitForTimeout(600);
  if (kind === 'practice' && layout === 'columns') {
    await look(page, `${page.engine} setup`);
    // A phone has no room for the website beside the questions, so a button shows it.
    await page.setViewportSize({ width: 375, height: 812 });
    const paper = page.getByRole('img', { name: 'Preview of your website' });
    expect(!await paper.isVisible(), `${page.engine} setup`, 'the preview is in the way on a phone');
    await page.getByRole('button', { name: 'See it' }).click();
    await paper.waitFor();
    await look(page, `${page.engine} setup preview`);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole('button', { name: 'Back to the questions' }).click();
    await page.setViewportSize({ width: 1280, height: 800 });
  }
  await next(page);
  await page.getByRole('dialog').getByRole('button', { name: 'OK' }).click();
  await title(page, 'Pages');
}

const LONG = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft';
const NASTY = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script> & “quotes” 🌱 שלום';

const status = (page, words) => page.locator('.bar .status').getByText(words, { exact: true }).waitFor();
async function publish(page) {
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await status(page, 'Published');
}
/** Opens a part of a page, or a group of settings, from the list. */
const open = (page, name) => page.locator('.list-pane a').filter({ has: page.getByText(name, { exact: true }) }).first().click();
async function add(page, name) {
  await page.getByRole('button', { name: 'Add a part' }).click();
  await page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
  await page.locator('.part-head h2').getByText(name, { exact: true }).waitFor();
}
async function makePicture(page, width, height) {
  const data = await page.evaluate(([w, h]) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const pen = canvas.getContext('2d');
    const colours = pen.createLinearGradient(0, 0, w, h);
    colours.addColorStop(0, '#5b7f95'); colours.addColorStop(1, '#d8b98a');
    pen.fillStyle = colours; pen.fillRect(0, 0, w, h);
    return canvas.toDataURL('image/png').split(',')[1];
  }, [width, height]);
  return { name: `photo ${width}x${height}.png`, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

/** Writes awkward things into the site the way an owner would. */
async function write(page, url) {
  const where = `${page.engine} awkward`;
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${url}/admin/#/articles`);
  await page.getByRole('button', { name: 'New article' }).click();
  await page.getByRole('dialog').getByLabel('Title').fill(LONG);
  await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click();
  await title(page, LONG);
  await open(page, 'Search and address');
  await page.getByLabel('Description', { exact: true }).fill(`${LONG} ${NASTY}`);

  await open(page, 'Title, date and picture');
  await page.getByRole('button', { name: 'Choose a picture' }).click();
  await page.locator('dialog input[type=file]').setInputFiles(await makePicture(page, 3000, 900));
  await page.getByLabel('What the picture shows').fill('A test picture');

  await add(page, 'Text');
  const box = page.getByRole('textbox', { name: 'Text' });
  await box.click();
  await page.keyboard.type(`${NASTY} ${LONG} `);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second paragraph.');
  await add(page, 'Quote');
  await page.getByLabel('Quote', { exact: true }).fill(`${LONG} ${NASTY}`);
  await look(page, `${where} quote`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await add(page, 'Button');
  await page.getByLabel('Words on the button').fill(LONG.slice(0, 80));
  await page.getByLabel('Where it goes').fill('/about/');
  await add(page, 'Video');
  await page.getByLabel('YouTube address').fill('https://vimeo.com/1');
  await page.getByText('That isn’t the address of a YouTube video').waitFor();
  await page.getByLabel('YouTube address').fill('https://youtu.be/dQw4w9WgXcQ');
  for (const side of ['Left', 'Right']) {
    await add(page, 'Picture and text');
    await page.getByRole('radio', { name: side }).check();
    await page.getByRole('button', { name: 'Choose a picture' }).click();
    await page.locator('dialog input[type=file]').setInputFiles(await makePicture(page, side === 'Left' ? 900 : 1200, side === 'Left' ? 1200 : 800));
    await page.getByLabel('What the picture shows').fill('A test picture');
    await box.click();
    await page.keyboard.type(`Beside the picture. ${LONG}`);
  }
  await look(page, `${where} picture and text`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await add(page, 'Link preview');
  await page.getByLabel('Where it goes').fill('/articles/second-article/');
  await status(page, 'Saved');
  await page.locator('.bar').getByRole('link', { name: 'Articles' }).click();
  await page.locator('.group').getByText(LONG, { exact: true }).click();
  await title(page, LONG);
  await look(page, `${where} editor`);
  await publish(page);

  // The same article open in two tabs: the older one must not win.
  const other = await page.context().newPage();
  other.engine = page.engine;
  await open(page, 'Title, date and picture');
  await other.goto(page.url());
  await title(other, LONG);
  await page.getByLabel('Title', { exact: true }).fill(`${LONG} one`);
  await status(page, 'Saved');
  await other.getByLabel('Title', { exact: true }).fill('The older tab');
  await other.getByRole('alert').getByText('changed in another tab').waitFor();
  expect(true, where, '');
  await other.close({ runBeforeUnload: false });
  await publish(page);

  // Words typed just before leaving must still be there.
  await page.getByLabel('Title', { exact: true }).fill(`${LONG} two`);
  await page.locator('.bar').getByRole('link', { name: 'Articles' }).click();
  await title(page, 'Articles');
  expect(await page.getByText(`${LONG} two`).count() > 0, where, 'the last words typed before leaving were lost');
  await look(page, `${where} list of articles`);
  await page.goto(`${url}/admin/#/settings`);
  await title(page, 'Settings');
  await look(page, `${where} settings`);
  for (const name of ['Search engines', 'Bottom of every page', 'Layout', 'Sharing picture', 'Backup']) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, name);
    if (name.startsWith('Bottom')) {
      await page.getByRole('button', { name: 'Add a link' }).click();
      await page.getByLabel('Name', { exact: true }).fill(LONG.slice(0, 80));
      await page.getByLabel('Web address').fill('https://example.com/');
    }
    await look(page, `${where} settings ${name}`);
  }

  // The settings show which colours are chosen, and changing them shows on the website.
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, 'Colours and typeface');
  expect(await page.getByRole('radio', { name: 'Green' }).isChecked(), where, 'the settings don’t show the chosen colours');
  await page.getByRole('radio', { name: 'Plum' }).check();
  await page.getByRole('button', { name: 'Choose your own colours' }).click();
  await page.getByLabel('Contact band').fill('#f4c84a');
  expect(!await page.getByRole('radio', { name: 'Plum' }).isChecked(), where, 'a set of colours still looks chosen after one was changed');
  await look(page, `${where} settings colours`);
  await publish(page);

  const seen = await visit(page, url, where);
  expect([...seen].some(path => path.includes('donau')), where, 'the new article can’t be reached from the homepage');
  expect(!await page.evaluate(() => window.hacked), where, 'code typed by the owner ran');

  // Shared links show a JPEG in the shape that messages and social media want.
  await page.goto(url + [...seen].find(path => path.includes('donau')));
  const shared = await page.evaluate(async () => {
    const file = await (await fetch(document.querySelector('meta[property="og:image"]').content)).blob();
    const { width, height } = await createImageBitmap(file);
    return `${file.type} ${width} ${height} ${file.size <= 300_000}`;
  });
  expect(shared === 'image/jpeg 1200 630 true', where, `the picture for shared links is ${shared}`);
  await page.goto(`${url}/admin/#/settings/search`);
  await page.getByRole('heading', { name: 'Still has sample words or pictures' }).waitFor();
  await look(page, `${where} before search`);

  // Nothing is asked of YouTube until someone presses play. The test answers for it.
  const asked = [];
  await page.route(/youtube|ytimg|google/, route => { asked.push(route.request().url()); return route.fulfill({ contentType: 'text/html', body: '<p>Player</p>' }); });
  await page.goto(url + [...seen].find(path => path.includes('donau')));
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()) === '#f4c84a', where, 'the owner’s own colour isn’t used');
  expect(await page.locator('.preview a').innerText() === 'A question people often ask you', where, 'the link preview has no title');
  expect(!asked.length, where, 'YouTube is asked for something before anyone presses play');
  await page.getByRole('link', { name: 'Play video' }).click();
  await page.frameLocator('iframe[title="Video"]').getByText('Player').waitFor();
  expect(asked.length === 1 && asked[0].startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'), where, `the video asked for ${asked}`);
}

/** Chooses languages with long words and other letters, and checks they fit. Ends in English, as it began. */
async function translate(page, url, where) {
  const say = { de: ['Zum Inhalt springen', 'Kontakt'], el: ['Μετάβαση στο περιεχόμενο', 'Επικοινωνία'], uk: ['Перейти до вмісту', 'Контакти'], en: ['Skip to content', 'Contact'] };
  for (const [language, [skip, contact]] of Object.entries(say)) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${url}/admin/#/settings`);
    await title(page, 'Settings');
    await open(page, 'Language');
    if (language === 'de') {
      await look(page, `${where} setting`);
      expect((await page.getByLabel('The language you write in').boundingBox()).height >= 40, where, 'the list of languages is too small to tap');
    }
    await page.getByLabel('The language you write in').selectOption({ label: LANGUAGES[language] });
    await publish(page);
    await page.goto(url);
    const seen = await page.evaluate(() => ({ lang: document.documentElement.lang, skip: document.querySelector('.skip').textContent, contact: document.querySelector('.site-footer h2')?.textContent }));
    expect(seen.lang === language && seen.skip === skip && seen.contact === contact, where, `in ${LANGUAGES[language]} the page says ${JSON.stringify(seen)}`);
    if (language === 'en') continue;
    await look(page, `${where} ${language} home`);
    await page.goto(`${url}/articles/`);
    await look(page, `${where} ${language} articles`);
    await page.locator('.articles a').first().click();
    await page.locator('article').waitFor();
    await look(page, `${where} ${language} article`);
  }
}

/** Pastes and types over words the way people do, and checks what is saved. */
async function editWords(page, url, where) {
  const answer = 'Here is what I do.\n\n### Garden tidy\n\nHalf a day. **From £120.**\n\n## What I don’t do\n\n- Trees\n- Fences';
  const services = '### Your first service\n\nWhat it is.\n\n### Your second service\n\nThe same again.';
  const headers = { Origin: url };
  const { request } = page.context();
  const box = page.locator('.box');
  await page.setViewportSize({ width: 1280, height: 800 });
  const made = await (await request.post(`${url}/api/items`, { headers, data: { kind: 'page', title: 'Words' } })).json();
  const read = async () => (await request.get(`${url}/api/items/${made.id}`)).json();
  const start = async md => {
    await page.goto(`${url}/admin/#/pages`);
    await title(page, 'Pages');
    const { rev, draft } = await read();
    const saved = await request.put(`${url}/api/items/${made.id}`, { headers, data: { rev, doc: { ...draft, blocks: [{ type: 'text', md }] } } });
    expect(saved.ok(), where, 'the words to start from weren’t saved');
    await page.goto(`${url}/admin/#/edit/${made.id}`);
    await box.click();
  };
  const everything = () => page.keyboard.press('ControlOrMeta+a');
  const paste = async words => {
    const answered = page.waitForResponse(response => response.url().endsWith('/api/markdown'));
    await box.evaluate((node, words) => {
      // Not every engine lets a script fill a real paste event.
      const event = new Event('paste', { bubbles: true, cancelable: true });
      event.clipboardData = { getData: type => (type === 'text/plain' ? words : '') };
      node.dispatchEvent(event);
    }, words);
    await answered;
  };
  const saved = async (name, wanted) => {
    let md;
    for (let tries = 0; tries < 50; tries++) {
      md = (await read()).draft.blocks[0].md;
      if (md === wanted) break;
      await page.waitForTimeout(100);
    }
    expect(md === wanted, where, `${name}: saved ${JSON.stringify(md)}`);
  };

  for (const [name, md] of [['headings', services], ['a list', '- one\n- two'], ['a numbered list', '1. one\n2. two'], ['paragraphs', 'One\n\n## Two']]) {
    await start(md);
    await everything();
    await paste(answer);
    await saved(`pasting over ${name}`, answer);
    await start(md);
    await everything();
    await page.keyboard.press('Backspace');
    await paste(answer);
    await saved(`deleting ${name}, then pasting`, answer);
  }
  await start('## Prices\n\nEnd.');
  await box.locator('h2').click();
  await page.keyboard.press('End');
  await paste('One.\n\nTwo.');
  await saved('pasting after a heading', '## Prices\n\nOne.\n\nTwo.\n\nEnd.');
  await start('Start\n\nEnd.');
  await box.locator('p').first().click();
  await page.keyboard.press('End');
  await paste(' and more');
  await saved('pasting part of a sentence', 'Start and more\n\nEnd.');
  await start(services);
  await box.locator('h3').first().click({ clickCount: 3 });
  await page.keyboard.type('Garden tidy');
  await box.locator('p').first().click({ clickCount: 3 });
  await page.keyboard.type('Half a day.');
  await saved('typing over whole lines', services.replace('Your first service', 'Garden tidy').replace('What it is.', 'Half a day.'));
  await start('- one\n- two\n- three');
  await box.locator('li').nth(1).click({ clickCount: 3 });
  await page.keyboard.type('new');
  await saved('typing over a line of a list', '- one\n- new\n- three');

  await start('One\n\nTwo');
  await box.locator('p').first().click();
  await page.getByRole('button', { name: /Kind of line/ }).click();
  await page.getByRole('button', { name: 'Heading', exact: true }).click();
  await saved('making a line a heading', '## One\n\nTwo');
  expect(await page.getByRole('button', { name: 'Kind of line: Heading' }).count() === 1, where, 'the menu doesn’t say the line is a heading');
  await box.locator('p').first().click({ clickCount: 3 });
  await page.getByRole('button', { name: 'Bold' }).click();
  await saved('making words bold', '## One\n\n**Two**');

  // A part from a change that is no longer in the code.
  await start('Before.');
  const { rev, draft } = await read();
  await page.goto(`${url}/admin/#/pages`);
  await title(page, 'Pages');
  const prices = { type: 'prices', rows: [{ name: 'Garden tidy', price: '£120' }] };
  await request.put(`${url}/api/items/${made.id}`, { headers, data: { rev, doc: { ...draft, blocks: [...draft.blocks, prices] } } });
  await page.goto(`${url}/admin/#/edit/${made.id}`);
  await open(page, 'Not shown');
  await page.getByText('This is a “prices” part').waitFor();
  await open(page, 'Text');
  await box.click();
  await everything();
  await page.keyboard.type('After.');
  await saved('typing beside a part that isn’t known', 'After.');
  expect(JSON.stringify((await read()).draft.blocks[1]?.was) === JSON.stringify(prices), where, 'a part that isn’t known was lost');

  await page.goto(`${url}/admin/#/pages`);
  await title(page, 'Pages');
  await request.delete(`${url}/api/items/${made.id}`, { headers, data: { rev: (await read()).rev } });
}

/** Puts parts, pages and pictures in another order: by dragging, with the keys and from the menu. */
async function arrange(page, url, where) {
  const headers = { Origin: url };
  const { request } = page.context();
  const read = async () => (await request.get(`${url}/api/items/first-article`)).json();
  const names = () => page.locator('.parts .name').allTextContents();
  const same = (one, two) => JSON.stringify(one) === JSON.stringify(two);
  const saved = async (what, wanted) => {
    await status(page, 'Saved');
    const shown = await names();
    expect(same(shown, wanted), where, `${what}: shows ${shown}`);
    const { draft } = await read();
    expect(draft.blocks.length === wanted.length && draft.blocks[0].type === wanted[0].toLowerCase(), where, `${what}: saved ${draft.blocks.map(block => block.type)}`);
  };
  /** Drags the dots of one item onto another. */
  const drag = async (list, from, to, drop = true) => {
    const [one, two] = [await list.nth(from).locator('.grip').boundingBox(), await list.nth(to).locator('.grip').boundingBox()];
    const [x, y] = [one.x + one.width / 2, one.y + one.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(two.x + two.width / 2, two.y + two.height / 2, { steps: 8 });
    await page.waitForTimeout(100);
    if (drop) await page.mouse.up();
    await page.waitForTimeout(50);
  };
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${url}/admin/#/edit/first-article`);
  await title(page, 'Your first article');
  const rows = page.locator('.parts > li');
  let order = await names();
  const place = (from, to) => { order = [...order]; order.splice(to, 0, ...order.splice(from, 1)); return order; };

  // Every part, open, at both sizes.
  for (const [index, name] of order.entries()) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await rows.nth(index).getByRole('link').click();
    await page.locator('.part-head h2').getByText(name, { exact: true }).waitFor();
    await look(page, `${where} part ${index + 1} ${name}`);
  }
  await page.setViewportSize({ width: 1280, height: 800 });

  const quote = order.indexOf('Quote');
  await drag(rows, quote, 0, false);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(same(await names(), order), where, 'Escape doesn’t put a dragged part back');
  await drag(rows, quote, 0);
  await saved('dragging a part to the top', place(quote, 0));
  await drag(rows, 0, order.length - 1);
  await saved('dragging a part to the end', place(0, order.length - 1));
  await rows.nth(order.length - 1).locator('.grip').focus();
  for (let at = order.length - 1; at > 0; at--) { await page.keyboard.press('ArrowUp'); place(at, at - 1); }
  await saved('moving a part with the keys', order);
  await rows.first().getByRole('link').click();
  const more = page.getByRole('button', { name: 'More', exact: true });
  await more.click();
  expect(await page.getByRole('button', { name: 'Move up' }).isDisabled(), where, 'the first part can be moved up');
  await page.getByRole('button', { name: 'Move down' }).click();
  await saved('moving a part from the menu', place(0, 1));
  await more.click();
  await page.keyboard.press('Escape');
  expect(!await page.locator('.menu').count(), where, 'Escape doesn’t close the menu');
  await more.click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
  order.splice(1, 1);
  await saved('removing a part', order);

  await open(page, 'Gallery');
  const pictures = page.locator('.part-pane .pictures > li');
  await pictures.nth(1).waitFor();
  const before = await pictures.locator('img').evaluateAll(images => images.map(image => image.alt));
  await page.emulateMedia({ reducedMotion: 'no-preference' });   // They slide, and are measured while they do.
  await drag(pictures, 0, 1, false);
  const held = new Set();
  for (let look = 0; look < 12; look++) { held.add(String(await pictures.locator('img').evaluateAll(images => images.map(image => image.alt)))); await page.waitForTimeout(20); }
  expect(held.size === 1, where, 'pictures in a gallery swap back and forth under the finger');
  await page.mouse.up();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(!await pictures.locator('.grip:focus-visible').count(), where, 'dragging leaves a ring around the dots');
  await status(page, 'Saved');
  const after = (await read()).draft.blocks.find(block => block.type === 'gallery').pictures.map(picture => picture.alt);
  expect(after[0] === before[1] && after[1] === before[0], where, 'dragging a picture in a gallery doesn’t move it');

  // A phone shows the list or one part, and the way back is the arrow or the browser's own.
  await page.goto(`${url}/admin/#/edit/first-article`);
  await page.setViewportSize({ width: 375, height: 812 });
  const [list, part] = [page.locator('.list-pane'), page.locator('.part-pane')];
  for (const back of [() => page.getByRole('link', { name: 'Back to the list of parts' }).click(), () => page.goBack()]) {
    await list.waitFor();
    expect(!await part.isVisible(), where, 'a phone shows a part before one is opened');
    await open(page, 'Gallery');
    await part.waitFor();
    expect(!await list.isVisible(), where, 'a phone still shows the list when a part is open');
    await back();
  }
  await list.waitFor();

  // An iPhone's keyboard leaves 300px to look at, 200px down the page. The bars and the dialogs have to stay in it.
  await open(page, 'Text');
  await page.locator('.tools').waitFor();
  await page.evaluate(() => {
    for (const [name, value] of [['offsetTop', 200], ['height', 300]]) Object.defineProperty(visualViewport, name, { value, configurable: true });
    visualViewport.dispatchEvent(new Event('resize'));
  });
  const top = async css => Math.round((await page.locator(css).boundingBox()).y);
  const bars = [await top('.part-pane .part-head'), await top('.tools')];
  expect(bars[0] === 200 && bars[1] === 260, where, `the bars aren’t where they can be seen above the keyboard: ${bars}`);
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  const box = await page.getByRole('dialog').boundingBox();
  expect(box.y >= 200 && box.y + box.height <= 500, where, `a dialog is behind the keyboard: ${box.y} to ${box.y + box.height}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await page.evaluate(() => { delete visualViewport.offsetTop; delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); });
  expect(await top('.part-pane .part-head') === 0, where, 'the bars stay down after the keyboard closes');
  await page.getByRole('link', { name: 'Back to the list of parts' }).click();
  await list.waitFor();
  const { rev } = await read();
  await request.post(`${url}/api/items/first-article/discard`, { headers, data: { rev } });

  // The order of the pages is the order of the menu, and changes at once.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${url}/admin/#/pictures`);
  await title(page, 'Pictures');
  await look(page, `${where} pictures`);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator('main .choose').first().click();
  await page.getByLabel('What it shows').fill('Described here');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.getByRole('button', { name: 'Described here' }).waitFor();
  await page.locator('.side').getByRole('link', { name: 'Pages' }).click();
  await title(page, 'Pages');
  const pages = page.locator('.group > li');
  const all = await pages.locator('.name').allTextContents();
  const answered = page.waitForResponse(response => response.url().endsWith('/api/order'));
  await drag(pages, all.length - 1, 1);
  await answered;
  await page.reload();
  await title(page, 'Pages');
  all.splice(1, 0, all.pop());
  expect(same(await pages.locator('.name').allTextContents(), all), where, 'dragging a page doesn’t change the order');
}

/** Downloads a backup, loses a page and the settings, and puts everything back. */
async function backUp(page, url, where) {
  const settings = async () => { await page.goto(`${url}/admin/#/settings`); await title(page, 'Settings'); };
  const home = async () => { await page.goto(url); return page.locator('body').innerText(); };
  const before = await home();
  await settings();
  await open(page, 'Backup');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download a backup' }).click()]);
  const file = await download.path();
  const { pictures } = JSON.parse(await readFile(file, 'utf8'));
  expect(pictures.length > 0 && pictures.every(picture => picture.files.large && picture.files.small), where, 'the backup has no pictures');
  await open(page, 'Name and description');
  await page.getByLabel('Name of your site').fill('Lost');
  await publish(page);
  expect(await home() !== before, where, 'the website didn’t change before the backup was restored');

  // Pictures that are still here aren't sent again: there is a daily limit.
  const sent = [];
  page.on('request', request => { if (request.method() === 'PUT' && request.url().includes('/pictures/')) sent.push(request.url()); });
  await settings();
  await open(page, 'Backup');
  await page.locator('input[type=file][accept*=json]').setInputFiles(file);
  await page.getByRole('button', { name: 'Replace everything' }).click();
  await title(page, 'Pages');
  expect(await home() === before, where, 'the backup didn’t bring the home page back');
  expect(!sent.length, where, `${sent.length} pictures were sent again`);
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
// Each engine has its own site, so they can run at the same time.
await Promise.all(engines.map(async (engine, index) => {
  const site = await start(8850 + index);
  let other;
  let browser;
  try {
    const executablePath = process.env[`${engine.toUpperCase()}_PATH`];
    browser = await playwright[engine].launch({ executablePath });
    const context = await browser.newContext({ ignoreHTTPSErrors: true, reducedMotion: 'reduce' });
    context.setDefaultTimeout(15_000);
    const page = await context.newPage();
    page.engine = engine;
    context.on('page', opened => watch(opened));
    const watch = opened => {
      opened.on('pageerror', error => expect(false, `${engine} ${opened.url()}`, `script error: ${error.message}`));
      // A 409 is the answer the two-tab test wants, and 401 is a first visit.
      opened.on('console', message => { if (message.type() === 'error' && !opened.posing && !/40[19]/.test(message.text())) expect(false, `${engine} ${opened.url()}`, `console: ${message.text()}`); });
    };
    watch(page);

    // A new owner starts from the address Cloudflare gives them.
    await page.goto(site.url);
    await look(page, `${engine} before the setup`);
    await page.getByRole('link', { name: 'Set up my website' }).click();
    await title(page, 'Edit your website');
    await look(page, `${engine} sign in`);
    await page.getByLabel('Password').fill(site.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await title(page, 'About you');

    // Each kind of site, with a different menu, palette and typeface each time.
    const looks = Object.values(PALETTES).map(palette => palette.name);
    const fonts = TYPEFACES.map(name => FONTS[name]);
    const plans = Object.keys(KINDS).flatMap(kind => (KINDS[kind].start.pages.length ? Object.keys(LAYOUTS) : ['columns']).map(layout => ({ kind, layout })))
      .map((plan, index) => ({ ...plan, palette: looks[index % looks.length], font: fonts[index % fonts.length] }));
    for (const plan of plans) {
      console.log(`${engine}: ${plan.kind}, ${plan.layout}, ${plan.palette.toLowerCase()}, ${plan.font}`);
      await setup(page, site.url, plan.kind, plan);
      await visit(page, site.url, `${engine} ${plan.kind} ${plan.layout}`);
    }
    console.log(`${engine}: awkward words and pictures`);
    await setup(page, site.url, 'writing', { layout: 'journal', palette: looks[0], font: fonts[0] });
    await write(page, site.url);
    console.log(`${engine}: other languages`);
    await translate(page, site.url, `${engine} language`);
    console.log(`${engine}: pasting and typing over words`);
    await editWords(page, site.url, `${engine} words`);
    console.log(`${engine}: moving things`);
    await arrange(page, site.url, `${engine} moving`);
    console.log(`${engine}: a backup`);
    await backUp(page, site.url, `${engine} backup`);

    console.log(`${engine}: an article on a site set up without them`);
    other = await start(8950 + index);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${other.url}/admin/`);
    await page.getByLabel('Password').fill(other.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await title(page, 'About you');
    await setup(page, other.url, 'single', { palette: looks[0], font: fonts[0] });
    await page.goto(`${other.url}/admin/#/articles`);
    await page.getByRole('button', { name: 'New article' }).click();
    await page.getByRole('dialog').getByLabel('Title').fill('First');
    await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click();
    await page.getByRole('textbox', { name: 'Text' }).click();
    await page.keyboard.type('Hello.');
    await publish(page);
    await look(page, `${engine} article nothing leads to`);
    await page.getByRole('button', { name: 'Add Articles to the menu' }).click();
    await page.getByText('Articles is in your menu now').waitFor();
    await page.goto(other.url);
    await page.getByRole('navigation').getByRole('link', { name: 'Articles' }).click();
    await page.getByRole('link', { name: 'First' }).waitFor();
  } catch (error) {
    expect(false, engine, `stopped: ${error.message}`);
    await browser?.contexts()[0]?.pages()[0]?.screenshot({ path: join(OUT, `${engine}-stopped.png`) }).catch(() => {});
  } finally {
    await browser?.close();
    await Promise.all([site.stop(), other?.stop()]);
  }
}));

const safe = words => words.replace(/[&<>"]/g, sign => `&#${sign.charCodeAt()};`);
await writeFile(join(OUT, 'index.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><title>Pictures of the test website</title>
<style>body{font:16px/1.5 system-ui;margin:24px}main{display:flex;flex-wrap:wrap;gap:24px;align-items:start}figure{margin:0}img{border:1px solid #ccc;height:420px;width:auto;max-width:640px;object-fit:cover;object-position:top}</style>
<h1>${shots.length} pictures, ${checks} checks, ${found.length} problems</h1>
<ul>${found.map(problem => `<li>${safe(problem)}</li>`).join('')}</ul>
<main>${shots.map(shot => `<figure><a href="${shot.file}"><img src="${shot.file}" alt="" loading="lazy"></a><figcaption>${safe(`${shot.where}, ${shot.size}`)}</figcaption></figure>`).join('\n')}</main></html>`);
console.log(`\n${checks} checks, ${found.length} problems. ${shots.length} pictures in ${OUT}/index.html`);
process.exitCode = found.length ? 1 : 0;
