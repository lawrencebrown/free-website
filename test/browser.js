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
import { FONTS, LAYOUTS } from '../public/admin/model.js';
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
  if (kind === 'practice' && layout === 'columns') await look(page, `${page.engine} setup`);
  await next(page);
  await page.getByRole('dialog').getByRole('button', { name: 'OK' }).click();
  await title(page, 'Pages');
}

const LONG = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft';
const NASTY = '<img src=x onerror="window.hacked=1"><script>window.hacked=1</script> & “quotes” 🌱 שלום';

const settled = page => page.getByText('Saved', { exact: false }).first().waitFor();
async function publish(page) {
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await page.getByText('Published. It is on the website now.').waitFor();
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
  await title(page, 'Edit article');
  await page.getByLabel('Description', { exact: true }).fill(`${LONG} ${NASTY}`);

  await page.getByRole('button', { name: 'Choose a picture' }).first().click();
  await page.locator('dialog input[type=file]').setInputFiles(await makePicture(page, 3000, 900));
  await page.getByLabel('What the picture shows').fill('A test picture');

  // A new article may start with an empty text box, so use the last one.
  await page.locator('.section', { hasText: 'Add to the page' }).getByRole('button', { name: 'Text', exact: true }).click();
  const box = page.getByRole('textbox', { name: 'Text' }).last();
  await box.click();
  await page.keyboard.type(`${NASTY} ${LONG} `);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second paragraph.');
  await page.getByRole('button', { name: 'Quote', exact: true }).click();
  await page.locator('textarea').filter({ visible: true }).nth(-2).waitFor();
  await page.getByLabel('Quote', { exact: true }).fill(`${LONG} ${NASTY}`);
  await page.getByRole('button', { name: 'Button', exact: true }).click();
  await page.getByLabel('Words on the button').fill(LONG.slice(0, 80));
  await page.getByLabel('Where it goes').fill('/about/');
  const add = name => page.locator('.section', { hasText: 'Add to the page' }).getByRole('button', { name, exact: true }).click();
  await add('Video');
  await page.getByLabel('YouTube address').fill('https://vimeo.com/1');
  await page.getByText('That isn’t the address of a YouTube video').waitFor();
  await page.getByLabel('YouTube address').fill('https://youtu.be/dQw4w9WgXcQ');
  for (const side of ['Left', 'Right']) {
    await add('Picture beside text');
    const part = page.locator('.blocks > li').last();
    await part.getByRole('radio', { name: side }).check();
    await part.getByRole('button', { name: 'Choose a picture' }).click();
    await page.locator('dialog input[type=file]').setInputFiles(await makePicture(page, side === 'Left' ? 900 : 1200, side === 'Left' ? 1200 : 800));
    await part.getByLabel('What the picture shows').fill('A test picture');
    await part.getByRole('textbox', { name: 'Text' }).click();
    await page.keyboard.type(`Beside the picture. ${LONG}`);
  }
  await add('Link preview');
  await page.getByLabel('Where it goes').last().fill('/articles/second-article/');
  await settled(page);
  await look(page, `${where} editor`);
  await publish(page);

  // The same article open in two tabs: the older one must not win.
  const other = await page.context().newPage();
  other.engine = page.engine;
  await other.goto(page.url());
  await title(other, 'Edit article');
  await page.getByLabel('Title', { exact: true }).first().fill(`${LONG} one`);
  await page.getByText('Saved. Not on the website yet.').waitFor();
  await other.getByLabel('Title', { exact: true }).first().fill('The older tab');
  await other.getByRole('alert').getByText('changed in another tab').waitFor();
  expect(true, where, '');
  await other.close({ runBeforeUnload: false });
  await publish(page);

  // Words typed just before leaving must still be there.
  await page.getByLabel('Title', { exact: true }).first().fill(`${LONG} two`);
  await page.getByRole('link', { name: 'Articles' }).first().click();
  await title(page, 'Articles');
  expect(await page.getByText(`${LONG} two`).count() > 0, where, 'the last words typed before leaving were lost');
  await look(page, `${where} list of articles`);
  await page.goto(`${url}/admin/#/settings`);
  await title(page, 'Settings');
  await look(page, `${where} settings`);

  // The settings show which colours are chosen, and changing them shows on the website.
  await page.setViewportSize({ width: 1280, height: 800 });
  expect(await page.getByRole('radio', { name: 'Green' }).isChecked(), where, 'the settings don’t show the chosen colours');
  await page.getByRole('radio', { name: 'Plum' }).check();
  await page.getByRole('button', { name: 'Choose your own colours' }).click();
  await page.getByLabel('Contact band').fill('#f4c84a');
  expect(!await page.getByRole('radio', { name: 'Plum' }).isChecked(), where, 'a set of colours still looks chosen after one was changed');
  await publish(page);

  const seen = await visit(page, url, where);
  expect([...seen].some(path => path.includes('donau')), where, 'the new article can’t be reached from the homepage');
  expect(!await page.evaluate(() => window.hacked), where, 'code typed by the owner ran');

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
  const open = async md => {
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
    await open(md);
    await everything();
    await paste(answer);
    await saved(`pasting over ${name}`, answer);
    await open(md);
    await everything();
    await page.keyboard.press('Backspace');
    await paste(answer);
    await saved(`deleting ${name}, then pasting`, answer);
  }
  await open('## Prices\n\nEnd.');
  await box.locator('h2').click();
  await page.keyboard.press('End');
  await paste('One.\n\nTwo.');
  await saved('pasting after a heading', '## Prices\n\nOne.\n\nTwo.\n\nEnd.');
  await open('Start\n\nEnd.');
  await box.locator('p').first().click();
  await page.keyboard.press('End');
  await paste(' and more');
  await saved('pasting part of a sentence', 'Start and more\n\nEnd.');
  await open(services);
  await box.locator('h3').first().click({ clickCount: 3 });
  await page.keyboard.type('Garden tidy');
  await box.locator('p').first().click({ clickCount: 3 });
  await page.keyboard.type('Half a day.');
  await saved('typing over whole lines', services.replace('Your first service', 'Garden tidy').replace('What it is.', 'Half a day.'));
  await open('- one\n- two\n- three');
  await box.locator('li').nth(1).click({ clickCount: 3 });
  await page.keyboard.type('new');
  await saved('typing over a line of a list', '- one\n- new\n- three');

  // A part from a change that is no longer in the code.
  await open('Before.');
  const { rev, draft } = await read();
  await page.goto(`${url}/admin/#/pages`);
  await title(page, 'Pages');
  const prices = { type: 'prices', rows: [{ name: 'Garden tidy', price: '£120' }] };
  await request.put(`${url}/api/items/${made.id}`, { headers, data: { rev, doc: { ...draft, blocks: [...draft.blocks, prices] } } });
  await page.goto(`${url}/admin/#/edit/${made.id}`);
  await page.getByText('This is a “prices” part').waitFor();
  await box.click();
  await everything();
  await page.keyboard.type('After.');
  await saved('typing beside a part that isn’t known', 'After.');
  expect(JSON.stringify((await read()).draft.blocks[1]?.was) === JSON.stringify(prices), where, 'a part that isn’t known was lost');

  await page.goto(`${url}/admin/#/pages`);
  await title(page, 'Pages');
  await request.delete(`${url}/api/items/${made.id}`, { headers, data: { rev: (await read()).rev } });
}

/** Downloads a backup, loses a page and the settings, and puts everything back. */
async function backUp(page, url, where) {
  const settings = async () => { await page.goto(`${url}/admin/#/settings`); await title(page, 'Settings'); };
  const home = async () => { await page.goto(url); return page.locator('body').innerText(); };
  const before = await home();
  await settings();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download a backup' }).click()]);
  const file = await download.path();
  const { pictures } = JSON.parse(await readFile(file, 'utf8'));
  expect(pictures.length > 0 && pictures.every(picture => picture.files.large && picture.files.small), where, 'the backup has no pictures');
  await page.getByLabel('Name of your site').fill('Lost');
  await publish(page);
  expect(await home() !== before, where, 'the website didn’t change before the backup was restored');

  // Pictures that are still here aren't sent again: there is a daily limit.
  const sent = [];
  page.on('request', request => { if (request.method() === 'PUT' && request.url().includes('/pictures/')) sent.push(request.url()); });
  await settings();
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
    console.log(`${engine}: pasting and typing over words`);
    await editWords(page, site.url, `${engine} words`);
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
