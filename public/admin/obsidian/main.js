// The Obsidian plugin for Free Website. Obsidian runs this file as it is, so there is no build step.
// A note becomes an article: its properties hold the title, date, description and picture, and its
// words become the same blocks the editing page uses (../model.js).
const { getFrontMatterInfo, Menu, Modal, normalizePath, Notice, parseYaml, Plugin, PluginSettingTab, requestUrl, Setting, stringifyYaml, TFile } = require('obsidian');

const FOLDER = 'Articles';
const COPIES = 'Website copies';
const SECRET = 'free-website';
const PICTURES = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp', 'heic', 'heif', 'svg'];

// ---- Notes to articles and back. No Obsidian in this part, so the tests can run it.

const CODE = /^[ \t>]*(`{3,}|~{3,})[^\n`]*(?:\n[\s\S]*?)??(?:\n[ \t>]*\1[`~]*[ \t]*$|$(?![\s\S]))|(?<![`\\])(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?[^`]\2(?!`)/;
// Only what is certainly code. Finding comments uses this, because a comment taken for code would be published.
const SURE_CODE = /^ {0,3}(`{3,})[^`\n]*\n(?:[\s\S]*?\n)?? {0,3}\1`*[ \t]*$|^ {0,3}(~{3,})[^\n]*\n(?:[\s\S]*?\n)?? {0,3}\2~*[ \t]*$|(?<![`\\])(`+)(?!`)[^\n]*?[^`\n]\3(?!`)/;
const COMMENT = /%%[\s\S]*?%%|<!--[\s\S]*?-->/;
const COMMENT_OR_CODE = new RegExp(`${SURE_CODE.source}|(${COMMENT.source})`, 'gm');
const EMBED = /(?<!\\)!\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/;
const IMAGE = /(?<!\\)!\[((?:\\.|[^\]\\])*)\]\(\s*(<[^>\n]*>|(?:\\.|[^\s()\\]|\([^\s()]*\))+)(?:\s+"((?:\\.|[^"\\])*)")?\s*\)/;
const ANY_PICTURE = new RegExp(`${EMBED.source}|${IMAGE.source}`, 'g');
const HIGHLIGHT = /(?<![\w=\\/&?])==(?=[^\s=])([^\n]*?[^\s=])==(?![\w=])/g;
const TABLE = /^[ \t>]*\|?[^\n]*\|[^\n]*\n(?=[^\n]*\|)[ \t>]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/m;
const NOTE_LINK = /(?<![!\\])\[((?:\\.|[^\]\\])*)\]\((?:<([^>\n]*\.md)(?:#[^>\n]*)?>|(?![a-z][a-z\d+.-]*:)([^\s()]*\.md)(?:#[^\s()]*)?)\)/gi;
const BLOCKS = ['text', 'picture', 'split', 'gallery', 'quote', 'button', 'articles', 'featured', 'video', 'preview'];
const ON_SITE = /^https?:\/\/[^/]+(?:\/pictures\/([0-9a-f]{32})\/(?:large|small)|\/assets\/(sample)\.png|\/assets\/samples\/([a-z]+)\.webp)(?:#(\d+)x(\d+)(-wide)?)?$/;

const line = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const unescape = value => value.replace(/\\([!-/:-@[-`{-~])/g, '$1');
const escape = value => value.replace(/[\\[\]|"*_`<$=%]/g, '\\$&');

const addressOf = id => (id === 'sample' ? '/assets/sample.png' : id.startsWith('sample-') ? `/assets/samples/${id.slice(7)}.webp` : `/pictures/${id}/large`);

/** One picture written in Markdown: { alt, caption, wide } and `id, w, h` if it is on the website, or `file` if it is in the vault. */
function readPicture(source) {
  const embed = source.match(new RegExp(`^${EMBED.source}$`));
  if (embed) {
    const words = (embed[2] ?? '').split('|').map(line).filter(part => part && !/^\d+(x\d+)?$/.test(part));
    return { file: embed[1].split('#')[0].trim(), alt: words.join(' '), caption: '', wide: false };
  }
  const image = source.match(new RegExp(`^${IMAGE.source}$`));
  if (!image) return null;
  const alt = line(unescape(image[1].replace(/(?<!\\)\|\d+(x\d+)?$/, '')));
  const caption = line(unescape(image[3] ?? ''));
  const address = image[2].replace(/^<|>$/g, '');
  const site = address.match(ON_SITE);
  if (site) return { id: site[1] ?? site[2] ?? `sample-${site[3]}`, w: Number(site[4]) || 1, h: Number(site[5]) || 1, alt, caption, wide: !!site[6] };
  if (/^[a-z][a-z\d+.-]*:/i.test(address)) throw new Error(`Save this picture in your vault first, then add it to the note: ${address}`);
  let file = unescape(address);
  try { file = decodeURIComponent(file); } catch { /* it has a % of its own */ }
  return { file, alt, caption, wide: false };
}

/** Takes private comments out. If it isn't clear what is a comment and what is code, it stops. */
function withoutComments(text) {
  const kept = [];
  const rest = text.replace(COMMENT_OR_CODE, (match, a, b, tick, comment) => (comment ? '' : `\u0000${kept.push(match) - 1}\u0000`));
  for (const [start, end] of [['%%', '%%'], ['<!--', '-->']]) {
    if (new RegExp(`(?<!\\\\)${start}`).test(rest)) throw new Error(`A comment starts with ${start} but never ends. Add ${end} after it, or it would be shown on the website.`);
  }
  const marked = kept.some(code => /%%|<!--/.test(code) && !/^`{3,}website[ \t]*\n/.test(code));
  if (marked && (/`|~~~/.test(rest.replace(/\\`/g, '')) || /^(?=[^\n]*(?:```|~~~))[ \t>*+\-\d.)]+(?:`{3}|~{3})/m.test(text))) {
    throw new Error('This note has %% or <!-- near code, and it isn’t clear what is private. Take the comment out, or check that every ` and ``` has its pair.');
  }
  const out = rest.replace(/\u0000(\d+)\u0000/g, (match, index) => kept[index]);
  // Taking one out can change what is code around it, so look again.
  return out === text ? out : withoutComments(out);
}
/** The website would cut longer words short. */
function short(name, words, most) {
  if (words.length > most) throw new Error(`The ${name} is ${words.length} characters long. Use ${most} or fewer.`);
  return words;
}
const property = (name, value, most) => short(name, line(withoutComments(String(value ?? ''))), most);

const writePicture = (site, picture, caption = '', wide = false) =>
  `![${escape(picture.alt)}](${site}${addressOf(picture.id)}#${picture.w}x${picture.h}${wide ? '-wide' : ''}${caption ? ` "${escape(caption)}"` : ''})`;

/**
 * The website's version of a note. `upload(file)` gives { id, w, h } for a picture in the vault,
 * and `address(note)` gives the address of a note that is a live article, or null.
 */
async function noteToDoc(props, body, { slug = '', upload, address = () => null }) {
  const place = async found => {
    const picture = found.id ? found : { ...await upload(found.file), alt: found.alt };
    return { id: picture.id, w: picture.w, h: picture.h, alt: short('description of a picture', picture.alt, 300) };
  };

  // Take comments out, then set code aside so nothing below changes it.
  const kept = [];
  const keep = text => `\u0000${kept.push(text) - 1}\u0000`;
  let text = withoutComments(body.replace(/\r\n?/g, '\n').replace(/\u0000/g, '')).replace(new RegExp(CODE.source, 'gm'), keep);
  if (TABLE.test(text)) throw new Error('The website can’t show tables. Turn the table into a list, or add it as a picture.');

  text = text.replace(HIGHLIGHT, '$1')
    .replace(/(?<![!\\])\[\[([^\]|\n]+)(?:\|([^\]\n]*))?\]\]/g, (match, target, words) => {
      const label = line(words) || target.replace(/^#/, '').replace(/#\^?/g, ' – ').split('/').at(-1);
      const to = address(target.split('#')[0].trim());
      return to ? `[${label}](${to})` : label;
    })
    .replace(NOTE_LINK, (match, words, one, two) => {
      let target = one ?? two;
      try { target = decodeURIComponent(target); } catch { /* it has a % of its own */ }
      const to = address(target);
      return to ? `[${words}](${to})` : words;
    });

  const blocks = [];
  let lines = [];
  const flush = () => {
    const md = lines.join('\n').replace(/\u0000(\d+)\u0000/g, (match, index) => kept[index]).replace(/^(?:[ \t]*\n)+|\s+$/g, '');
    if (md) blocks.push({ type: 'text', md });
    lines = [];
  };
  for (const row of text.split('\n')) {
    const saved = kept[row.match(/^\u0000(\d+)\u0000$/)?.[1]];
    const special = saved?.match(/^(`{3,}|~{3,})website[ \t]*\n([\s\S]*)\n\1[ \t]*$/);
    if (special) {
      let block;
      try { block = JSON.parse(special[2]); } catch { /* reported below */ }
      if (!BLOCKS.includes(block?.type)) throw new Error('A “website” block was changed and can’t be read. Undo that change, or edit it on the editing page.');
      flush();
      blocks.push(block);
      continue;
    }
    const pictures = row.match(ANY_PICTURE);
    if (!pictures?.length) { lines.push(row); continue; }
    if (row.replace(ANY_PICTURE, '').trim()) throw new Error(`Put this picture on a line of its own: ${pictures[0]}`);
    flush();
    for (const source of pictures) {
      const found = readPicture(source);
      blocks.push({ type: 'picture', picture: await place(found), caption: short('caption', found.caption, 300), size: found.wide ? 'wide' : 'text' });
    }
  }
  flush();

  let picture = null;
  const chosen = Array.isArray(props.picture) ? props.picture.flat(Infinity)[0] : props.picture;
  if (chosen) {
    const value = withoutComments(String(chosen)).trim();
    picture = await place(readPicture(value) ?? readPicture(`!${value}`) ?? { file: value.replace(/^\[\[|\]\]$/g, ''), alt: '' });
  }
  const date = props.date instanceof Date ? props.date.toISOString() : String(props.date ?? '');
  return { title: property('title', props.title, 200), slug, description: property('description', props.description, 300), blocks, date: date.slice(0, 10), picture };
}

/** The note for an article: { props, body }. */
function docToNote(doc, site) {
  // Words that would mean something else in Obsidian.
  const safe = md => {
    const kept = [];
    return md.replace(new RegExp(CODE.source, 'gm'), match => `\u0000${kept.push(match) - 1}\u0000`)
      .replace(HIGHLIGHT, '\\=\\=$1\\=\\=').replace(/%%/g, '\\%\\%').replace(/(?<!\\)<!--/g, '\\<!--')
      .replace(/\u0000(\d+)\u0000/g, (match, index) => kept[index]);
  };
  const body = doc.blocks.map(block => {
    if (block.type === 'text') return safe(block.md);
    if (block.type === 'picture' && block.picture) return writePicture(site, block.picture, block.caption, block.size === 'wide');
    return `\`\`\`website\n${JSON.stringify(block, null, 2)}\n\`\`\``;
  }).filter(Boolean).join('\n\n');
  const props = { title: doc.title, date: doc.date, description: doc.description };
  if (doc.picture) props.picture = writePicture(site, doc.picture);
  return { props, body };
}

// ---- The plugin

const hex = bytes => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
const digest = async value => hex(await crypto.subtle.digest('SHA-256', typeof value === 'string' ? new TextEncoder().encode(value) : value));
const wordsOf = item => item.draft ?? item.live;
/** What a note can change. Publishing fills in the address, so that is left out. */
const contentOf = doc => JSON.stringify({ ...doc, slug: '' });
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

class FreeWebsite extends Plugin {
  async onload() {
    // `articles` remembers each article as it was when the note and the website last matched.
    this.saved = { site: '', name: '', articles: {}, ...await this.loadData() };
    this.addSettingTab(new Settings(this.app, this));
    const actions = [
      ['get', 'Get articles from the website', () => this.getArticles()],
      ['new', 'New article', () => this.newArticle()],
      ['draft', 'Send as a draft', file => this.send(file, false), true],
      ['publish', 'Publish', file => this.send(file, true), true]
    ];
    const start = act => { void this.run(() => act(this.app.workspace.getActiveFile())); };
    const usable = needsNote => !needsNote || this.app.workspace.getActiveFile()?.extension === 'md';
    for (const [id, name, act, needsNote] of actions) {
      this.addCommand({ id, name, checkCallback: checking => usable(needsNote) && (checking || (start(act), true)) });
    }
    this.addRibbonIcon('globe', 'Free Website', event => {
      const menu = new Menu();
      for (const [, name, act, needsNote] of actions) menu.addItem(item => item.setTitle(name).setDisabled(!usable(needsNote)).onClick(() => start(act)));
      menu.showAtMouseEvent(event);
    });
  }

  /** One thing at a time, and any problem is shown. */
  async run(work) {
    if (this.busy) { new Notice('Free Website is still working. Try again in a moment.'); return; }
    this.busy = true;
    try { await work(); } catch (error) { new Notice(error.message, 15_000); } finally { this.busy = false; }
  }

  async call(method, path, body) {
    const key = this.app.secretStorage.getSecret(SECRET);
    if (!this.saved.site || !key) throw new Error('Connect to your website first: Settings, Community plugins, Free Website.');
    const raw = body instanceof ArrayBuffer;
    let response;
    try {
      response = await requestUrl({
        url: `${this.saved.site}/api/${path}`, method, throw: false, headers: { Authorization: `Bearer ${key}` },
        ...(body && { body: raw ? body : JSON.stringify(body), contentType: raw ? 'application/octet-stream' : 'application/json' })
      });
    } catch { throw Object.assign(new Error('There is no connection to the website. Check your internet.'), { stop: true }); }
    let data = null;
    try { data = response.json; } catch { /* reported below */ }
    if (response.status >= 400 || !data) throw Object.assign(new Error(data?.error ?? 'Something went wrong. Try again in a minute.'), { status: response.status, stop: response.status === 401 });
    return data;
  }

  async connect(code) {
    const [, site, key] = code.trim().match(/^(https:\/\/[^/#\s]+|http:\/\/localhost(?::\d+)?)\/?#([0-9a-f]{64})$/) ?? [];
    if (!site) throw new Error('That isn’t a connection code. Copy all of it from Settings on your website.');
    const before = { site: this.saved.site, key: this.app.secretStorage.getSecret(SECRET) };
    this.saved.site = site;
    this.app.secretStorage.setSecret(SECRET, key);
    try { this.saved.name = (await this.call('GET', 'items')).name; } catch (error) {
      this.saved.site = before.site;
      this.app.secretStorage.setSecret(SECRET, before.key ?? '');
      throw error;
    }
    await this.saveData(this.saved);
  }

  // ---- Notes

  /** The note as it is now, with what is being typed. */
  async read(file) {
    for (const leaf of this.app.workspace.getLeavesOfType('markdown')) if (leaf.view.file === file) await leaf.view.save?.();
    const text = await this.app.vault.read(file);
    const info = getFrontMatterInfo(text);
    let props = {};
    try { props = (info.exists && parseYaml(info.frontmatter)) || {}; } catch { throw new Error('The properties at the top of this note can’t be read. Check them and try again.'); }
    return { text, props, body: info.exists ? text.slice(info.contentStart) : text };
  }

  /** Every note linked to an article: a map from its id to a list of files. */
  linked() {
    const found = new Map();
    for (const file of this.app.vault.getMarkdownFiles()) {
      const id = this.app.metadataCache.getFileCache(file)?.frontmatter?.['website-id'];
      if (id) found.set(id, [...(found.get(id) ?? []), file]);
    }
    return found;
  }

  async makeNote(folder, title, note) {
    const { vault } = this.app;
    if (!vault.getAbstractFileByPath(folder)) await vault.createFolder(folder);
    const name = line(title.replace(/[\\/:*?"<>|#^[\]]/g, ' ')).replace(/^\.+|\.+$/g, '').slice(0, 100).trim() || 'Untitled';
    let path = normalizePath(`${folder}/${name}.md`);
    // Most computers treat “Walks.md” and “walks.md” as the same file.
    const taken = new Set(vault.getFiles().map(file => file.path.toLowerCase()));
    for (let n = 2; taken.has(path.toLowerCase()); n++) path = normalizePath(`${folder}/${name} ${n}.md`);
    return vault.create(path, this.textOf(note));
  }
  textOf({ props, body }) { return `---\n${stringifyYaml(props).trimEnd()}\n---\n${body && `\n${body}\n`}`; }

  /** Puts the website's version in a note. Properties the website doesn't use are kept. */
  async replaceNote(file, local, item) {
    const { props, body } = docToNote(wordsOf(item), this.saved.site);
    const merged = { ...local.props, ...props };
    if (!props.picture) delete merged.picture;
    const text = this.textOf({ props: merged, body });
    await this.app.vault.process(file, now => {
      if (now !== local.text) throw new Error(`“${file.basename}” changed while it was being updated. Try again.`);
      return text;
    });
    await this.remember(item, { props: merged, body, text });
  }

  async remember(item, local) { await this.record(item.id, await this.matched(item, local)); }
  async record(id, entry) {
    this.saved.articles[id] = entry;
    await this.saveData(this.saved);
  }

  /** What to remember when the note and the website match. */
  async matched(item, local) {
    const doc = wordsOf(item);
    const note = docToNote(doc, this.saved.site);
    return {
      rev: item.rev, doc: await digest(contentOf(doc)), note: await digest(local.text), slug: item.live ? item.slug : null,
      // Whether the website's version holds all of the note. If not, such as when it has comments, the note is never replaced.
      whole: note.body.trim() === local.body.trim() && ['title', 'date', 'description', 'picture'].every(key => String(note.props[key] ?? '') === String(local.props[key] ?? ''))
    };
  }

  /** Both sides changed. Keep the note, and save the website's version beside it. Sending again uses the note. */
  async keepBoth(file, item) {
    const doc = wordsOf(item);
    const copy = await this.makeNote(COPIES, file.basename, docToNote(doc, this.saved.site));
    // Only now that the copy is safe.
    await this.record(item.id, { rev: item.rev, doc: await digest(contentOf(doc)), note: '', slug: item.live ? item.slug : null, whole: false });
    return `“${file.basename}” was also changed on the website. Your note is as you left it, and the website’s version is in “${copy.path}”. Copy anything you want into your note, then send it.`;
  }

  // ---- Actions

  async getArticles() {
    const { items, name } = await this.call('GET', 'items');
    this.saved.name = name;
    const linked = this.linked();
    const messages = [];
    const progress = new Notice('Getting articles…', 0);
    let count = 0;
    try {
      for (const [index, entry] of items.entries()) try {
        const files = linked.get(entry.id) ?? [];
        const known = this.saved.articles[entry.id];
        if (files.length > 1) { messages.push(this.twice(files)); continue; }
        const [file] = files;
        if (file && known?.rev === entry.rev) continue;
        progress.setMessage(`Getting article ${index + 1} of ${items.length}…`);
        const item = await this.call('GET', `items/${entry.id}`);
        const doc = wordsOf(item);
        if (!file) {
          const note = docToNote(doc, this.saved.site);
          note.props['website-id'] = item.id;
          const made = await this.makeNote(FOLDER, doc.title, note);
          await this.remember(item, await this.read(made));
          count++;
          continue;
        }
        const local = await this.read(file);
        const same = known && known.doc === await digest(contentOf(doc));
        if (same) {
          Object.assign(known, { rev: item.rev, slug: item.live ? item.slug : null });
        } else if (known?.whole && known.note === await digest(local.text)) {
          await this.replaceNote(file, local, item);
          count++;
        } else {
          const entry = await this.matched(item, local);
          if (entry.whole) await this.record(item.id, entry); else messages.push(await this.keepBoth(file, item));
        }
      } catch (error) {
        if (error.stop) throw error;
        messages.push(`“${entry.title}” wasn’t updated. ${error.message}`);
      }
      for (const [id, [file]] of linked) {
        if (!this.saved.articles[id] || items.some(entry => entry.id === id)) continue;
        delete this.saved.articles[id];
        messages.push(`“${file.basename}” is no longer on the website. Your note is kept.`);
      }
      await this.saveData(this.saved);
    } finally { progress.hide(); }
    new Notice([count ? `${count} ${count === 1 ? 'note' : 'notes'} added or updated in Obsidian.` : 'Your notes are up to date.', ...messages].join('\n\n'), messages.length ? 0 : 6000);
  }

  twice(files) {
    return `${files.map(file => `“${file.path}”`).join(' and ')} are linked to the same article. Remove the website-id property from the copy.`;
  }

  async newArticle() {
    const title = await new Promise(resolve => new AskTitle(this.app, resolve).open());
    if (!title) return;
    const file = await this.makeNote(FOLDER, title, { props: { title, date: today(), description: '' }, body: '' });
    await this.app.workspace.getLeaf(false).openFile(file);
    this.app.workspace.activeEditor?.editor?.setCursor(this.app.workspace.activeEditor.editor.lastLine(), 0);
  }

  async send(file, publish) {
    if (file.path.startsWith(`${COPIES}/`)) throw new Error('This is a copy of the website’s version. Open your own note and send that.');
    let local = await this.read(file);
    let id = local.props['website-id'];
    if (!id || !local.props.title || !local.props.date) {
      await this.app.fileManager.processFrontMatter(file, props => {
        props.title ||= file.basename;
        props.date ||= today();
        props['website-id'] ||= crypto.randomUUID();
      });
      local = await this.read(file);
      id = local.props['website-id'];
    }
    const others = (this.linked().get(id) ?? []).filter(other => other !== file);
    if (others.length) throw new Error(this.twice([file, ...others]));

    const known = this.saved.articles[id];
    // Read the note first, so one that can't be sent leaves nothing on the website.
    const edited = known?.note !== await digest(local.text);
    const doc = edited && await noteToDoc(local.props, local.body, { upload: name => this.upload(name, file), address: name => this.addressOf(name, file) });
    let item;
    try {
      item = known ? await this.call('GET', `items/${id}`) : await this.call('POST', 'items', { kind: 'post', id, title: doc.title });
    } catch (error) {
      if (!known || error.status !== 404) throw error;
      delete this.saved.articles[id];
      await this.saveData(this.saved);
      throw new Error('This article was deleted from the website. Your note is kept. To put it back, send it again.');
    }
    const before = contentOf(wordsOf(item));
    const siteChanged = known ? known.doc !== await digest(before) : item.rev > 1 || !!item.live;

    if (!edited) {
      if (siteChanged) {
        if (!known.whole) throw new Error(await this.keepBoth(file, item));
        await this.replaceNote(file, local, item);
        throw new Error('This article was changed on the website, so your note now shows that version. Check it, then try again.');
      }
    } else {
      if (contentOf(doc) !== before) {
        if (siteChanged) throw new Error(await this.keepBoth(file, item));
        item = await this.call('PUT', `items/${id}`, { rev: item.rev, doc: { ...doc, slug: wordsOf(item).slug } });
      }
      await this.remember(item, local);
    }

    if (publish && item.draft) {
      item = await this.call('POST', `items/${id}/publish`, { rev: item.rev });
      await this.remember(item, local);
    }
    if (item.draft) this.done(`Saved as a draft.${item.live ? ' Visitors still see the old version.' : ''}`, `/admin/preview/${id}`, 'See the preview');
    else this.done(publish ? 'Published.' : 'The website already has this version.', `/articles/${item.slug}/`, 'See the article');
  }

  done(message, path, words) {
    const content = document.createDocumentFragment();
    content.append(`${message} `, Object.assign(document.createElement('a'), { href: this.saved.site + path, textContent: words, target: '_blank', rel: 'noopener' }));
    new Notice(content, 10_000);
  }

  addressOf(name, from) {
    const file = this.app.metadataCache.getFirstLinkpathDest(name, from.path);
    const slug = file && this.saved.articles[this.app.metadataCache.getFileCache(file)?.frontmatter?.['website-id']]?.slug;
    return slug ? `/articles/${slug}/` : null;
  }

  /** Adds a picture from the vault. Its id comes from the file, so the same picture is only added once. */
  async upload(name, from) {
    const file = this.app.metadataCache.getFirstLinkpathDest(name, from.path);
    if (!(file instanceof TFile)) throw new Error(`“${name}” isn’t in this vault.`);
    if (!PICTURES.includes(file.extension.toLowerCase())) throw new Error(`Only pictures can go in an article. Take this out: ![[${name}]]`);
    const bytes = await this.app.vault.readBinary(file);
    const id = (await digest(bytes)).slice(0, 32);
    try { return await this.call('GET', `pictures/${id}`); } catch (error) { if (error.status !== 404) throw error; }

    let bitmap;
    try { bitmap = await createImageBitmap(new Blob([bytes])); } catch { throw new Error(`“${file.name}” can’t be read as a picture. Save it as a JPEG or PNG.`); }
    // The same sizes as the editing page (upload() in ../admin.js). This also removes the photo's location.
    let details;
    for (const [size, most] of [['large', 1800], ['small', 800]]) {
      const scale = Math.min(1, most / Math.max(bitmap.width, bitmap.height));
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = (type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));
      let file = await blob('image/webp', 0.82);
      if (file?.type !== 'image/webp') {
        // iPhones and iPads can't make WebP. JPEG has no see-through parts, so put white behind them.
        context.globalCompositeOperation = 'destination-over';
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        file = await blob('image/jpeg', 0.85);
      }
      if (!file) throw new Error(`“${name}” is too big to resize.`);
      await this.call('PUT', `pictures/${id}/${size}`, await file.arrayBuffer());
      details ??= { w: canvas.width, h: canvas.height };
    }
    bitmap.close();
    return this.call('POST', `pictures/${id}`, { ...details, name: file.name, alt: '' });
  }
}

class AskTitle extends Modal {
  constructor(app, resolve) { super(app); this.resolve = resolve; }
  onOpen() {
    this.setTitle('New article');
    let title = '';
    const create = () => { this.resolve(line(title)); this.close(); };
    new Setting(this.contentEl).setName('Title').addText(text => {
      text.onChange(value => { title = value; });
      text.inputEl.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); create(); } });
    });
    new Setting(this.contentEl).addButton(button => button.setButtonText('Create').setCta().onClick(create));
  }
  onClose() { this.resolve(''); }
}

class Settings extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const { plugin, containerEl } = this;
    const { site, name } = plugin.saved;
    const connected = site && plugin.app.secretStorage.getSecret(SECRET);
    containerEl.empty();
    let code = '';
    new Setting(containerEl)
      .setName('Connection code')
      .setDesc(connected ? `Connected to ${name || site} (${site}). Paste a new code to change it.` : 'On your website, open /admin/, then Settings, and make a connection code. Paste it here.')
      .addText(text => { text.inputEl.type = 'password'; text.inputEl.autocomplete = 'off'; text.onChange(value => { code = value; }); })
      .addButton(button => button.setButtonText('Connect').setCta().onClick(() => plugin.run(async () => {
        await plugin.connect(code);
        new Notice(`Connected to ${plugin.saved.name || plugin.saved.site}.`);
        this.display();
      })));
  }
}

module.exports = FreeWebsite;
module.exports.noteToDoc = noteToDoc;
module.exports.docToNote = docToNote;
