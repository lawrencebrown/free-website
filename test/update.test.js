// The update that brings an older website up to date (update/).
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = join(import.meta.dirname, '..');
const read = path => readFile(join(root, path), 'utf8');
const files = (await read('update/files.txt')).split('\n').filter(Boolean);
const starter = JSON.parse(await read('package.json')).name === 'free-website';

test('update: the list has every file', { skip: !starter && 'only the project itself keeps the list' }, async () => {
  const { stdout } = await run('git', ['ls-files', '-co', '--exclude-standard'], { cwd: root });
  const there = [];
  for (const path of new Set(stdout.split('\n').filter(Boolean))) if (await access(join(root, path)).then(() => true, () => false)) there.push(path);
  assert.deepEqual(files, there.sort(), 'Run: git ls-files -co --exclude-standard | LC_ALL=C sort > update/files.txt');
});

test('update: brings in the new files, keeps what belongs to the website, and changes nothing if a file is missing', async t => {
  const site = await mkdtemp(join(tmpdir(), 'old-website-'));
  let missing = '';
  const server = createServer(async (request, response) => {
    const path = request.url.slice(1);
    const body = path !== missing && files.includes(path) && await readFile(join(root, path)).catch(() => null);
    response.writeHead(body ? 200 : 404).end(body || '');
  }).listen(0, '127.0.0.1');
  t.after(async () => { server.close(); await rm(site, { recursive: true, force: true }); });
  await new Promise(done => server.once('listening', done));

  const old = {
    'package.json': '{ "name": "sams-website" }',
    'wrangler.jsonc': '{\n  // Sam’s\n  "name": "sams-website", "d1_databases": [{ "binding": "DB", "database_id": "123" }]\n}',
    'public/assets/site.css': 'old', 'src/old.js': 'old', 'src/sams-own.js': 'mine',
    'update/files.txt': 'package.json\nsrc/old.js\nwrangler.jsonc\n'
  };
  for (const [path, text] of Object.entries(old)) {
    await mkdir(dirname(join(site, path)), { recursive: true });
    await writeFile(join(site, path), text);
  }
  const update = () => run('node', [join(root, 'update/update.js'), `http://127.0.0.1:${server.address().port}`], { cwd: site });
  const now = path => readFile(join(site, path), 'utf8').catch(() => null);

  missing = 'src/index.js';
  await assert.rejects(update(), /The update stopped/);
  for (const [path, text] of Object.entries(old)) assert.equal(await now(path), text, path);
  assert.equal(await now('src/api.js'), null);

  missing = '';
  const { stdout } = await update();
  assert.match(stdout, /Removed.*src\/old\.js/);
  assert.match(stdout, /has other differences/);
  assert.equal(await now('wrangler.jsonc'), old['wrangler.jsonc']);
  assert.equal(await now('src/sams-own.js'), 'mine');
  assert.equal(await now('src/old.js'), null);
  assert.equal(JSON.parse(await now('package.json')).name, 'sams-website');
  for (const path of files.filter(path => !['package.json', 'wrangler.jsonc'].includes(path))) {
    assert.deepEqual(await readFile(join(site, path)), await readFile(join(root, path)), path);
  }
});
