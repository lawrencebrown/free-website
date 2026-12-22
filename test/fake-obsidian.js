// Just enough of Obsidian to run the plugin in a test: notes in memory, and properties written as JSON.
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../public/admin/obsidian/main.js', import.meta.url), 'utf8');
class Plain { constructor(app, plugin) { this.app = app; this.plugin = plugin; } }
class TFile {
  constructor(path) { this.path = path; this.name = path.split('/').at(-1); [, this.basename, this.extension] = this.name.match(/^(.*)\.(\w+)$/); }
}
const parseYaml = text => Object.fromEntries(text.trim().split('\n').map(row => [row.slice(0, row.indexOf(': ')), JSON.parse(row.slice(row.indexOf(': ') + 2))]));
const stringifyYaml = props => Object.entries(props).map(([key, value]) => `${key}: ${JSON.stringify(value)}\n`).join('');
const getFrontMatterInfo = text => {
  const [all, frontmatter] = text.match(/^---\n([\s\S]*?\n)---\n/) ?? [];
  return { exists: !!all, frontmatter, contentStart: all?.length ?? 0 };
};

export function load(fetcher = fetch) {
  const notices = [];
  const obsidian = {
    Plugin: Plain, PluginSettingTab: Plain, Modal: Plain, Menu: Plain, Setting: Plain, TFile, parseYaml, stringifyYaml, getFrontMatterInfo,
    normalizePath: path => path,
    Notice: class { constructor(message) { notices.push(message); } setMessage() {} hide() {} },
    async requestUrl({ url, method, headers, body }) {
      const response = await fetcher(url, { method, headers, body });
      return { status: response.status, json: await response.json() };
    }
  };
  const module = { exports: {} };
  new Function('module', 'require', source)(module, () => obsidian);
  const Plugin = module.exports;

  const files = new Map();
  const secrets = new Map();
  const vault = {
    getAbstractFileByPath: path => files.get(path)?.file ?? ([...files.keys()].some(key => key.startsWith(`${path}/`)) ? {} : null),
    getMarkdownFiles: () => [...files.values()].map(entry => entry.file).filter(file => file.extension === 'md'),
    getFiles: () => [...files.values()].map(entry => entry.file),
    createFolder: async () => {},
    create: async (path, data) => {
      // Like a Mac or Windows disk.
      if ([...files.keys()].some(key => key.toLowerCase() === path.toLowerCase())) throw new Error('File already exists.');
      const file = new TFile(path); files.set(path, { file, data }); return file; },
    read: async file => files.get(file.path).data,
    readBinary: async file => files.get(file.path).data,
    process: async (file, change) => { files.get(file.path).data = change(files.get(file.path).data); }
  };
  const propsOf = file => { const { data } = files.get(file.path); return file.extension === 'md' && getFrontMatterInfo(data).exists ? parseYaml(getFrontMatterInfo(data).frontmatter) : null; };
  const app = {
    vault,
    workspace: { getLeavesOfType: () => [] },
    secretStorage: { getSecret: id => secrets.get(id) ?? null, setSecret: (id, value) => secrets.set(id, value) },
    metadataCache: {
      getFileCache: file => ({ frontmatter: propsOf(file) }),
      getFirstLinkpathDest: name => [...files.values()].map(entry => entry.file).find(file => [file.path, file.name, file.basename].includes(name)) ?? null
    },
    fileManager: { processFrontMatter: async (file, change) => {
      const entry = files.get(file.path);
      const props = propsOf(file) ?? {};
      const body = entry.data.slice(getFrontMatterInfo(entry.data).contentStart);
      change(props);
      entry.data = `---\n${stringifyYaml(props)}---\n${body}`;
    } }
  };
  const plugin = new Plugin(app);
  plugin.saved = { site: '', name: '', articles: {} };
  plugin.saveData = async () => {};
  globalThis.document ??= { createDocumentFragment: () => ({ words: '', append(...parts) { this.words += parts.map(part => part.textContent ?? part).join(''); } }), createElement: () => ({}) };
  const said = () => { const last = notices.at(-1); return last?.words ?? last; };
  return { Plugin, plugin, vault, files, said };
}
