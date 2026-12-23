// Brings a website made from free-website up to the newest version. An AI agent runs it: see steps.md.
// It fetches one file at a time with curl, because Claude's cloud can't download another repository whole
// and curl follows the proxy that cloud agents use. Nothing changes unless every file arrives.
import { execFile } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const curl = promisify(execFile).bind(null, 'curl');
const project = 'lawrencebrown/free-website';
/** One commit, so files published while this runs aren't mixed with the rest. Some environments block this, so fall back to main. */
async function newest() {
  const { stdout } = await promisify(execFile)('git', ['ls-remote', `https://github.com/${project}`, 'refs/heads/main'], { timeout: 20_000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }).catch(() => ({ stdout: '' }));
  return /^[0-9a-f]{40}\b/.exec(stdout)?.[0] ?? 'main';
}
const from = process.argv[2] ?? `https://raw.githubusercontent.com/${project}/${await newest()}`;
const list = text => text.split('\n').filter(Boolean);
// The website's own name, storage and web address are in here, so it is never replaced.
const OWN = 'wrangler.jsonc';

/** wrangler.jsonc without the parts that differ on every website. */
function shape(text) {
  const { name, d1_databases, kv_namespaces, ...rest } = JSON.parse(text.replace(/^\s*\/\/.*$/gm, ''));
  return JSON.stringify([rest, d1_databases?.map(item => item.binding), kv_namespaces?.map(item => item.binding)]);
}
const same = (a, b) => { try { return shape(a) === shape(b); } catch { return false; } };

const site = JSON.parse(await readFile('package.json', 'utf8'));
const own = await readFile(OWN, 'utf8');
const old = list(await readFile('update/files.txt', 'utf8').catch(() => ''));

const folder = await mkdtemp(join(tmpdir(), 'free-website-'));
const fetchFile = path => curl(['-fsSL', '--retry', '3', '--create-dirs', '-o', join(folder, path), `${from}/${path}`]);
try {
  await fetchFile('update/files.txt');
  const files = list(await readFile(join(folder, 'update/files.txt'), 'utf8'));
  for (let i = 0; i < files.length; i += 8) await Promise.all(files.slice(i, i + 8).map(fetchFile));

  const next = await readFile(join(folder, 'package.json'), 'utf8');
  await writeFile(join(folder, 'package.json'), next.replace(/"name": "[^"]*"/, () => `"name": ${JSON.stringify(site.name)}`));

  for (const path of files) if (path !== OWN) await cp(join(folder, path), path);
  const gone = old.filter(path => path !== OWN && !files.includes(path));
  for (const path of gone) await rm(path, { force: true });

  console.log(`Updated ${files.length - 1} files from ${from}. ${OWN} was left alone.`);
  if (gone.length) console.log(`Removed, because the new version doesn't use them: ${gone.join(', ')}`);
  if (!same(own, await readFile(join(folder, OWN), 'utf8'))) {
    console.log(`${OWN} has other differences from the new version. Compare it with ${from}/${OWN} and add what is missing. Keep this website's name, ids and web address.`);
  }
} catch (error) {
  console.error(`The update stopped: ${error.stderr || error.message}`);
  process.exitCode = 1;
} finally {
  await rm(folder, { recursive: true, force: true });
}
