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
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as playwright from 'playwright';
import { KINDS, PALETTES } from '../public/admin/setup.js';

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
        broken: [...document.images].filter(image => !image.naturalWidth).map(image => image.src),
        noAlt: [...document.images].filter(image => !image.hasAttribute('alt')).map(image => image.src),
        headings: document.querySelectorAll('h1').length,
        unnamed: [...document.querySelectorAll('a, button, input:not([type=hidden]), textarea')].filter(node => visible(node)
          && !(node.textContent.trim() || node.getAttribute('aria-label') || node.labels?.length || node.querySelector('img[alt]:not([alt=""])'))).map(name)
      };
    });
    const at = `${where}, ${size}`;
    expect(seen.across <= 0, at, `scrolls sideways by ${seen.across}px. ${seen.outside.join(', ')}`);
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

async function setup(page, url, kind, { menu, palette, font }) {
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
  // One page has no menu, so it isn't asked about.
  if (KINDS[kind].start.pages.length) await page.getByLabel(menu).check();
  else expect(!await page.getByLabel('Along the top').isVisible(), `${page.engine} setup`, 'asks where the menu goes on a site with no menu');
  await next(page);
  await title(page, 'Your home page');
  await next(page);
  if (KINDS[kind].start.pages.includes('articles')) { await title(page, 'Your articles'); await next(page); }
  await title(page, 'The look');
  await page.getByLabel(palette, { exact: true }).check();
  await page.getByLabel(font, { exact: true }).check();
  await page.waitForTimeout(600);
  if (kind === 'practice' && menu === 'Along the top') await look(page, `${page.engine} setup`);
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
  await settled(page);
  await look(page, `${where} editor`);
  await publish(page);

  // The same article open in two tabs: the older one must not win.
  const other = await page.context().newPage();
  other.engine = page.engine;
  await other.goto(page.url());
  await title(other, 'Edit article');
  await page.getByLabel('Title', { exact: true }).fill(`${LONG} one`);
  await page.getByText('Saved. Not on the website yet.').waitFor();
  await other.getByLabel('Title', { exact: true }).fill('The older tab');
  await other.getByRole('alert').getByText('changed in another tab').waitFor();
  expect(true, where, '');
  await other.close({ runBeforeUnload: false });
  await publish(page);

  // Words typed just before leaving must still be there.
  await page.getByLabel('Title', { exact: true }).fill(`${LONG} two`);
  await page.getByRole('link', { name: 'Articles' }).first().click();
  await title(page, 'Articles');
  expect(await page.getByText(`${LONG} two`).count() > 0, where, 'the last words typed before leaving were lost');
  await look(page, `${where} list of articles`);
  await page.goto(`${url}/admin/#/settings`);
  await title(page, 'Settings');
  await look(page, `${where} settings`);

  const seen = await visit(page, url, where);
  expect([...seen].some(path => path.includes('donau')), where, 'the new article can’t be reached from the homepage');
  expect(!await page.evaluate(() => window.hacked), where, 'code typed by the owner ran');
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
    const fonts = await page.evaluate(() => import('/admin/model.js').then(model => Object.values(model.FONTS)));
    const plans = Object.keys(KINDS).flatMap((kind, index) => (KINDS[kind].start.pages.length ? ['Along the top', 'In a sidebar'] : ['Along the top']).map((menu, side) =>
      ({ kind, menu, palette: looks[(index + side) % looks.length], font: fonts[(index + side) % fonts.length] })));
    for (const plan of plans) {
      console.log(`${engine}: ${plan.kind}, ${plan.menu.toLowerCase()}, ${plan.palette.toLowerCase()}, ${plan.font}`);
      await setup(page, site.url, plan.kind, plan);
      await visit(page, site.url, `${engine} ${plan.kind} ${plan.menu === 'In a sidebar' ? 'sidebar' : 'top'}`);
    }
    console.log(`${engine}: awkward words and pictures`);
    await setup(page, site.url, 'writing', { menu: 'In a sidebar', palette: looks[0], font: fonts[0] });
    await write(page, site.url);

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
