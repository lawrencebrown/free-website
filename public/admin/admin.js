// The editing page. Every page, article and the settings is edited as one document ("item"):
// changes save as a private draft as you type, and Publish makes the draft live.
import { newBackup, openBackup } from './backup.js';
import { BLOCKS, clean, contrast, FIXED, FONTS, LAYOUTS, link, MAX_GALLERY, pictureUrl, slugify, videoId } from './model.js';
import { toMarkdown } from './markdown.js';
import { cleanAnswers, FIRST, HOME, KINDS, LISTS, OPENINGS, pageDoc, PAGES, PALETTES, TYPEFACES } from './setup.js';
import { zip } from './zip.js';

const app = document.getElementById('app');
let siteName = '';

// ---- Small helpers

/** h('button', { onclick }, 'Words') makes an element. Attributes that are null or false are left out. */
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'value' || key === 'checked') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false));
  return node;
}

async function api(method, path, body, options = {}) {
  const raw = body instanceof Blob;
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      method, body: raw ? body : body && JSON.stringify(body),
      headers: raw ? {} : { 'Content-Type': 'application/json' }, ...options
    });
  } catch {
    throw Object.assign(new Error('There is no connection to the website. Check your internet.'), { offline: true });
  }
  const data = await response.json().catch(() => ({ error: 'Something went wrong. Try again in a minute.' }));
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status, ...data, message: data.error });
  return data;
}

const say = (() => {
  const region = h('div', { class: 'sr', role: 'status' });
  document.body.append(region);
  return words => { region.textContent = ''; setTimeout(() => { region.textContent = words; }, 50); };
})();

/** Opens a dialog and resolves with what `close(value)` was given, or null if it was dismissed. */
function openDialog(label, build, className) {
  return new Promise(resolve => {
    const dialog = h('dialog', { 'aria-label': label, class: className });
    const close = value => { dialog.close(); dialog.remove(); resolve(value); };
    dialog.append(build(close));
    dialog.addEventListener('close', () => close(null));
    document.body.append(dialog);
    dialog.showModal();
  });
}
const ask = (question, detail, action) => openDialog(question, close => h('div', { class: 'stack' },
  h('h2', {}, question), detail && h('p', {}, detail),
  h('div', { class: 'buttons' },
    h('button', { type: 'button', autofocus: true, onclick: () => close(false) }, 'Cancel'),
    h('button', { type: 'button', class: 'primary', onclick: () => close(true) }, action))), 'short');
const tell = (title, detail) => openDialog(title, close => h('div', { class: 'stack' },
  h('h2', {}, title), h('p', {}, detail),
  h('div', { class: 'buttons' }, h('button', { type: 'button', class: 'primary', onclick: () => close(true) }, 'OK'))), 'short');

/** Runs something that can fail, and says so if it does. */
async function attempt(work) {
  try { return await work(); } catch (error) {
    // While editing, keep the page and its unsaved words on the screen.
    if (error.status === 401) editor ? editor.signedOut() : signIn();
    else await tell('That didn’t work', error.message);
    return undefined;
  }
}

let fieldCount = 0;
function field(label, value, onchange, { hint, rows, ...props } = {}) {
  const id = `field-${++fieldCount}`;
  const input = h(rows ? 'textarea' : 'input', {
    id, value: value ?? '', rows, 'aria-describedby': hint && `${id}-hint`, oninput: event => onchange(event.target.value), ...props
  });
  return h('div', { class: 'field' }, h('label', { class: 'label', for: id }, label), input, hint && h('p', { class: 'hint small', id: `${id}-hint` }, hint));
}
const check = (label, checked, onchange) => h('label', { class: 'check' },
  h('input', { type: 'checkbox', checked, onchange: event => onchange(event.target.checked) }), label);
function choices(label, options, value, onchange) {
  const name = `choice-${++fieldCount}`;
  return h('fieldset', {}, h('legend', { class: 'label' }, label), h('div', { class: 'choices' },
    Object.entries(options).map(([key, words]) => h('label', { class: 'check' },
      h('input', { type: 'radio', name, value: key, checked: key === value, onchange: () => onchange(key) }), words))));
}
/** Bigger choices, each with a line that explains it. `value` is one name, or a list when `many`. */
function pick(label, options, value, onchange, many) {
  const name = `choice-${++fieldCount}`;
  const chosen = new Set(many ? value : [value]);
  return h('fieldset', { class: 'pick' }, h('legend', { class: 'label' }, label), Object.entries(options).map(([key, option]) => {
    const id = `${name}-${key}`;
    return h('label', {}, h('input', {
      type: many ? 'checkbox' : 'radio', name, checked: chosen.has(key), 'aria-describedby': option.hint && id,
      onchange: event => { if (!many) return onchange(key); chosen[event.target.checked ? 'add' : 'delete'](key); onchange([...chosen]); }
    }), h('span', {}, option.name, option.hint && h('span', { class: 'hint small', id }, option.hint)));
  }));
}
/** The sets of colours, shown as small patches: the contact band, a quiet shade and the page. */
function swatches(value, onchange) {
  const name = `choice-${++fieldCount}`;
  return h('fieldset', {}, h('legend', { class: 'label' }, 'Colours'), h('div', { class: 'swatches' }, Object.entries(PALETTES).map(([key, option]) => {
    const { background, link, accent } = option.colours;
    const parts = [accent, `color-mix(in srgb, ${link} 8%, ${background})`, background].map(colour => {
      const part = h('span');
      part.style.background = colour;
      return part;
    });
    return h('label', {}, h('input', { type: 'radio', name, value: key, checked: key === value, onchange: () => onchange(key) }),
      h('span', { class: 'swatch', 'aria-hidden': 'true' }, parts), option.name);
  })));
}
const formatDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const formatTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

// ---- Sign in

function signIn(message) {
  leave();
  const error = h('p', { role: 'alert', hidden: !message }, message);
  const password = h('input', { type: 'password', id: 'password', autocomplete: 'current-password', required: true, autofocus: true });
  const form = h('form', {
    onsubmit: async event => {
      event.preventDefault();
      try {
        await api('POST', 'login', { password: password.value });
        route();
      } catch (problem) {
        if (problem.setup) return needsPassword(problem.setup);
        error.textContent = problem.message;
        error.hidden = false;
        password.select();
      }
    }
  },
  h('input', { type: 'text', name: 'username', autocomplete: 'username', value: location.hostname, hidden: true }),
  h('div', {}, h('label', { class: 'label', for: 'password' }, 'Password'), password), error, h('button', { class: 'primary' }, 'Sign in'));
  app.replaceChildren(h('main', { class: 'signin' }, h('h1', {}, 'Edit your website'), form));
  password.focus();
}

function needsPassword(length) {
  app.replaceChildren(h('main', { class: 'signin' }, h('h1', {}, 'Set your password'),
    h('p', {}, `This website has no password yet, or it is shorter than ${length} characters.`),
    h('p', {}, 'In the Cloudflare dashboard, open Workers & Pages, choose this website, then Settings, then Variables and Secrets. Add a secret named ADMIN_PASSWORD and deploy. Then reload this page.')));
}

// ---- The frame around each screen

let leave = () => {};

function screen(current, ...content) {
  const tab = (key, words) => h('a', { href: `#/${key}`, 'aria-current': key === current && 'page' }, words);
  app.replaceChildren(
    h('header', { class: 'top' }, h('div', { class: 'frame' },
      h('nav', { 'aria-label': 'Main' }, tab('pages', 'Pages'), tab('articles', 'Articles'), tab('pictures', 'Pictures'), tab('settings', 'Settings')),
      h('div', { class: 'end' }, h('a', { href: '/', target: '_blank' }, 'View website'),
        h('button', { class: 'link', onclick: signOut }, 'Sign out')))),
    ...content);
}

/** False if there are words that couldn't be saved and the owner wants to stay with them. */
const canLeave = async () => !editor || await editor.flush() || !!await ask('Leave without saving?', 'Your last changes haven’t been saved yet.', 'Leave');

async function signOut() {
  if (!await canLeave()) return;
  if (await attempt(() => api('POST', 'logout'))) signIn();
}

async function route() {
  if (!await canLeave()) { history.replaceState(null, '', editor.hash); return; }
  leave();
  const [, name = 'pages', id] = location.hash.split('/');
  app.setAttribute('aria-busy', 'true');
  try {
    if (name === 'setup') await setupScreen();
    else if (name === 'edit') await editScreen(id);
    else if (name === 'settings') await editScreen('settings');
    else if (name === 'articles') await listScreen('post');
    else if (name === 'pictures') await pictureScreen();
    else await listScreen('page');
    scrollTo(0, 0);
    // Tells screen readers about the new screen, and keyboard users start from here.
    const title = app.querySelector('h1');
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  } catch (error) {
    if (error.status === 401) signIn();
    else if (error.setup) needsPassword(error.setup);
    else screen('', h('main', { class: 'frame' }, h('div', { class: 'stack' }, h('h1', {}, 'This couldn’t be opened'), h('p', {}, error.message),
      h('div', {}, h('button', { onclick: route }, 'Try again')))));
  } finally { app.removeAttribute('aria-busy'); }
}

// ---- Lists of pages and articles

const stateOf = item => (item.isLive ? (item.hasDraft ? 'Live, with changes to publish' : 'Live') : 'Draft, not on the website yet');

async function listScreen(kind) {
  const { items, name, setup } = await api('GET', 'items');
  siteName = name;
  if (setup === 'new') { history.replaceState(null, '', '#/setup'); return setupScreen(); }
  const isPost = kind === 'post';
  const found = items.filter(item => item.kind === kind);
  if (isPost) found.sort((a, b) => (b.date || '9').localeCompare(a.date || '9'));

  const add = async () => {
    let title = '';
    let start = '';
    // Pages with sample words that say what to write, unless there is one already.
    const starts = { '': { name: 'Empty' }, ...Object.fromEntries(Object.entries(PAGES).filter(([key, page]) => pageDoc[key] && !found.some(item => item.id === key || item.title === page.name))) };
    const titleField = field('Title', '', value => { title = value; }, { required: true, maxlength: 200, autofocus: true });
    const made = await openDialog(isPost ? 'New article' : 'New page', close => h('form', {
      onsubmit: event => { event.preventDefault(); close(!!title.trim()); }
    }, h('h2', {}, isPost ? 'New article' : 'New page'), titleField,
    !isPost && pick('Start with', starts, '', key => {
      const input = titleField.querySelector('input');
      if (!title.trim() || title === starts[start].name) title = input.value = key ? starts[key].name : '';
      start = key;
    }),
    h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: () => close(null) }, 'Cancel'), h('button', { class: 'primary' }, 'Create'))), 'short');
    if (!made) return;
    const item = await attempt(() => api('POST', 'items', { kind, title: title.trim(), start }));
    if (item) location.hash = `#/edit/${item.id}`;
  };

  const rows = h('ul', { class: 'rows' });
  const draw = () => rows.replaceChildren(...found.map((item, index) => {
    const move = by => async () => {
      found.splice(index + by, 0, ...found.splice(index, 1));
      draw();
      const button = rows.children[index + by].querySelector(by < 0 ? '.up' : '.down');
      (button.disabled ? rows.children[index + by].querySelector('button:not(:disabled)') : button)?.focus();
      say(`${item.title} is now number ${index + by + 1}`);
      await attempt(() => api('POST', 'order', { ids: found.map(entry => entry.id) }));
    };
    return h('li', {},
      h('a', { href: `#/edit/${item.id}` }, h('span', { class: 'name' }, item.title || 'No title'),
        h('span', { class: 'state' }, isPost && item.date ? `${formatDate.format(new Date(`${item.date}T12:00`))} – ` : '', stateOf(item), item.isLive && !isPost && !item.inMenu && item.id !== 'home' ? ', not in the menu' : '')),
      !isPost && h('div', { class: 'moves' },
        h('button', { class: 'link up', disabled: index === 0, 'aria-label': `Move ${item.title} up`, onclick: move(-1) }, 'Up'),
        h('button', { class: 'link down', disabled: index === found.length - 1, 'aria-label': `Move ${item.title} down`, onclick: move(1) }, 'Down')));
  }));
  draw();
  document.title = `${isPost ? 'Articles' : 'Pages'} – ${siteName}`;
  screen(isPost ? 'articles' : 'pages', h('main', { class: 'frame' },
    h('div', { class: 'title-row' }, h('h1', {}, isPost ? 'Articles' : 'Pages'),
      h('button', { class: 'primary', onclick: add }, isPost ? 'New article' : 'New page')),
    found.length ? rows : h('p', { class: 'quiet' }, 'There are no articles yet.'),
    !isPost && h('p', { class: 'quiet small section' }, 'This is the order of your menu. Moving a page changes the website at once.')));
}

// ---- Editing one page, article or the settings

let editor = null;

async function editScreen(id) {
  let item = await api('GET', `items/${id}`);
  const isSettings = item.kind === 'settings';
  const isPost = item.kind === 'post';
  const fixed = isSettings || id in FIXED;
  // Adds what a document saved by an earlier version doesn't have.
  let doc = clean(item.kind, item.draft ?? item.live);
  let version = 0;          // goes up with each change
  let saved = 0;            // the version the website has
  let timer, blocked = false;
  let saving = Promise.resolve();
  const unanswered = [];    // saves that got no answer: the website may have them or not

  const status = h('p', { class: 'status', role: 'status' });
  const message = h('div', { role: 'alert' });
  const publishButton = h('button', { class: 'primary', onclick: publish }, 'Publish');
  const draw = words => {
    const pending = version !== saved || !!item.draft;
    publishButton.disabled = !pending || blocked;
    status.textContent = words ?? (version !== saved ? 'Saving…'
      : item.draft ? (item.live ? 'Saved. Not on the website yet.' : 'Saved as a draft.') : 'The website is up to date.');
  };
  const show = (title, lines = [], action) => message.replaceChildren(h('div', { class: 'message' }, h('p', {}, title),
    lines.length > 0 && h('ul', {}, lines.map(words => h('li', {}, words))), action));

  function touch() {
    version++;
    if (blocked) return;    // the message that says why stays
    message.replaceChildren();
    draw();
    clearTimeout(timer);
    timer = setTimeout(save, 700);
  }

  // One request at a time: each needs the rev the last one returned.
  const queue = work => { saving = saving.then(work, work); return saving; };
  /** Saves the draft. True when the website has everything typed so far. */
  function save(options) {
    clearTimeout(timer);
    return queue(() => send(options));
  }
  /** Is this what the website has now, as the draft or published? */
  const isLatest = (latest, sent) => {
    const has = latest.draft ?? latest.live;
    const same = latest.draft || isSettings ? sent : { ...sent, slug: has.slug };
    return JSON.stringify(has) === JSON.stringify(same);
  };

  async function send(options) {
    if (version === saved) return true;
    if (blocked) return false;
    const sending = version;
    const sent = clean(item.kind, doc);
    try {
      const put = () => api('PUT', `items/${id}`, { rev: item.rev, doc }, options);
      let result;
      try { result = await put(); } catch (error) {
        if (!error.conflict) throw error;
        // An earlier save may have worked and only its answer got lost. Then this isn't a conflict.
        const latest = await api('GET', `items/${id}`);
        if (!unanswered.some(sent => isLatest(latest, sent))) throw error;
        item = latest;
        result = await put();
      }
      item = result;
      unanswered.length = 0;
      saved = sending;
      message.replaceChildren();
      draw();
      return version === saved;
    } catch (error) {
      if (error.conflict) block(error);
      else {
        if (error.status === 401) signedOut();
        else if (error.status !== 413) unanswered.push(sent);
        if (error.status !== 401) draw(`Not saved. ${error.message}`);
        clearTimeout(timer);
        timer = setTimeout(save, 5000);
      }
      return false;
    }
  }
  function block(error) {
    blocked = true;
    draw('Not saved.');
    show(`${error.message} Copy anything you typed here that you want to keep first.`, [], h('div', { class: 'actions' }, h('button', { onclick: () => location.reload() }, 'Reload')));
  }
  function signedOut() {
    draw(version === saved ? undefined : 'Not saved.');
    show('You’ve been signed out. Sign in from a new tab, then come back here. This page will carry on saving.', [], h('div', {}, h('a', { href: '/admin/', target: '_blank' }, 'Sign in')));
  }

  async function publish() {
    publishButton.disabled = true;
    await queue(async () => {
      const typed = version;
      // Words typed after this moment stay as the next draft.
      await send();
      if (saved < typed) return;
      const sent = item.draft;
      try {
        let result;
        try {
          result = await api('POST', `items/${id}/publish`, { rev: item.rev });
        } catch (error) {
          if (!error.conflict) throw error;
          result = await api('GET', `items/${id}`);
          if (result.draft || !isLatest(result, sent)) return block(error);
        }
        item = result;
        if (isSettings) siteName = result.live.name;
        if (version !== saved) return draw();
        draw('Published. It is on the website now.');
        if (result.unlisted) {
          show('Your article is online, but nothing on your website leads to it yet.', result.notes,
            h('div', { class: 'actions' }, h('button', { onclick: listArticles }, 'Add Articles to the menu')));
        } else if (result.notes?.length) show('Published. One more thing:', result.notes); else message.replaceChildren();
        if (!isSettings) {
          doc.slug = result.live.slug;
          if (!details.contains(document.activeElement)) details.replaceChildren(...pageDetails().filter(Boolean));
        }
      } catch (error) {
        draw();
        if (error.status === 401) signedOut();
        else if (error.problems) show('Before you publish:', error.problems);
        else { unanswered.push(sent); show(error.message); }
        message.scrollIntoView({ block: 'center' });
      }
    });
    if (version !== saved && !blocked) save();
  }

  /** Puts the Articles page in the menu, for a site that was set up without articles. */
  const listArticles = () => attempt(async () => {
    const page = await api('GET', 'items/articles');
    // Publishing would also publish changes they haven't finished, so let them look first.
    if (page.draft) { location.hash = '#/edit/articles'; return; }
    const { rev } = await api('PUT', 'items/articles', { rev: page.rev, doc: { ...page.live, inMenu: true } });
    await api('POST', 'items/articles/publish', { rev });
    show('Articles is in your menu now, and lists everything you publish.', [], h('div', {}, h('a', { href: '/articles/', target: '_blank' }, 'See it on the website')));
  });

  /** Runs an action that replaces the draft, then draws the screen again. */
  const replace = (path, body = {}, method = 'POST') => attempt(async () => {
    let failed;
    await queue(async () => {
      if (method !== 'DELETE' && !await send()) { failed = new Error('Your last changes haven’t been saved yet. Try again in a moment.'); return; }
      try { await api(method, `items/${id}${path}`, { rev: item.rev, ...body }); } catch (error) { failed = error; }
    });
    if (failed) throw failed;
    leave();
    if (method === 'DELETE') location.hash = isPost ? '#/articles' : '#/pages'; else await route();
  });

  function pageDetails() {
    const base = `${location.host}/${isPost ? 'articles/' : ''}`;
    return [
      field('Description', doc.description, value => { doc.description = value; touch(); }, { rows: 2, maxlength: 300, hint: isPost ? 'Shown in the list of articles and in search results.' : 'Shown in search results.' }),
      !fixed && field('Address', doc.slug, value => { doc.slug = value; touch(); }, {
        maxlength: 72, hint: `${base}${doc.slug || slugify(doc.title)}/${item.live ? '  Old links will still work if you change it.' : ''}`
      }),
      // The name of the site is the way back to the home page.
      !isPost && id !== 'home' && check('Show in the menu', doc.inMenu, value => { doc.inMenu = value; touch(); }),
      h('div', { class: 'actions' },
        h('button', { onclick: versions }, 'Earlier versions'),
        item.live && h('button', { onclick: async () => { if (await ask('Undo your changes?', 'This goes back to what is on the website now.', 'Undo changes')) replace('/discard'); } }, 'Undo changes'),
        !fixed && item.live && h('button', { onclick: async () => { if (await ask('Take this off the website?', 'You keep it here as a draft.', 'Take it off')) replace('/unpublish'); } }, 'Take off the website'),
        !fixed && h('button', { onclick: async () => { if (await ask(`Delete “${doc.title || 'this page'}”?`, 'This can’t be undone.', 'Delete')) replace('', {}, 'DELETE'); } }, 'Delete'))
    ];
  }

  async function versions() {
    const result = await attempt(() => api('GET', `items/${id}/history`));
    if (!result) return;
    const n = await openDialog('Earlier versions', close => h('div', { class: 'stack' }, h('h2', {}, 'Earlier versions'),
      result.versions.length ? h('ul', { class: 'rows' }, result.versions.map((entry, index) => h('li', {},
        h('span', { class: 'name' }, formatTime.format(new Date(entry.at)), index === 0 && item.live ? ' (on the website now)' : ''),
        h('button', { class: 'link', onclick: () => close(entry.n) }, 'Use this one')))) : h('p', { class: 'quiet' }, 'Nothing has been published yet.'),
      h('div', { class: 'buttons' }, h('button', { onclick: () => close(null) }, 'Close'))), 'short');
    if (n && await ask('Go back to this version?', 'It replaces what you see here. The website changes when you publish.', 'Go back to it')) replace('/restore', { n });
  }

  const details = h('div', { class: 'stack' });
  const form = isSettings ? settingsForm(doc, touch, (await api('GET', 'items')).setup) : [
    h('div', { class: 'stack' },
      field('Title', doc.title, value => { doc.title = value; touch(); }, { maxlength: 200, hint: isPost ? null : 'Also the name in the menu.' }),
      !isPost && field('Heading', doc.heading, value => { doc.heading = value; touch(); }, { maxlength: 200, hint: 'The big words at the top of the page. Leave empty to use the title.' }),
      isPost && field('Date', doc.date, value => { doc.date = value; touch(); }, { type: 'date' }),
      isPost && pictureField('Main picture', doc, 'picture', touch)),
    await blockList(doc, touch),
    h('section', { class: 'section' }, h('h2', {}, isPost ? 'About this article' : 'About this page'), details)
  ];
  if (!isSettings) details.append(...pageDetails().filter(Boolean));

  const onHide = () => { if (document.visibilityState === 'hidden') save({ keepalive: new Blob([JSON.stringify(doc)]).size < 60_000 }); };
  const onClose = event => { if (version !== saved) event.preventDefault(); };
  document.addEventListener('visibilitychange', onHide);
  addEventListener('beforeunload', onClose);
  leave = () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onHide);
    removeEventListener('beforeunload', onClose);
    editor = null;
    leave = () => {};
  };
  editor = { flush: async () => version === saved || await save(), hash: location.hash, signedOut };

  const preview = h('button', { onclick: async () => {
    // Open the tab first: browsers block one opened after waiting.
    const tab = open('', '_blank');
    await save();
    if (tab) tab.location = `/admin/preview/${id}`;
  } }, 'Preview');
  const heading = isSettings ? 'Settings' : isPost ? 'Edit article' : 'Edit page';
  document.title = `${isSettings ? 'Settings' : doc.title || heading} – Edit your website`;
  screen(isSettings ? 'settings' : isPost ? 'articles' : 'pages',
    h('div', { class: 'bar' }, h('div', { class: 'frame' }, status, preview, publishButton)),
    h('main', { class: 'frame' }, message, h('div', { class: 'title-row' }, h('h1', {}, heading)), form));
  draw();
}

// ---- The parts of a page

async function blockList(doc, touch) {
  const texts = doc.blocks.filter(block => 'md' in block);
  const { html } = texts.length ? await api('POST', 'markdown', { texts: texts.map(block => block.md) }) : { html: [] };
  const start = new Map(texts.map((block, index) => [block, html[index]]));
  const list = h('ul', { class: 'blocks' });

  function row(block) {
    const place = () => doc.blocks.indexOf(block);
    const name = BLOCKS[block.type];
    const move = by => event => {
      const from = place();
      const to = from + by;
      if (to < 0 || to >= doc.blocks.length) return;
      doc.blocks.splice(to, 0, ...doc.blocks.splice(from, 1));
      if (by < 0) node.previousElementSibling.before(node); else node.nextElementSibling.after(node);
      ends();
      (event.target.disabled ? node.querySelector('.block-head button:not(:disabled)') : event.target).focus();
      node.scrollIntoView({ block: 'nearest' });
      say(`${name} is now part ${to + 1} of ${doc.blocks.length}`);
      touch();
    };
    const remove = async () => {
      const empty = !(block.md || block.text || block.picture || block.pictures?.length || block.label || block.url || block.href || block.title);
      if (!empty && !await ask(`Remove this ${name.toLowerCase()}?`, null, 'Remove')) return;
      const next = node.nextElementSibling ?? node.previousElementSibling;
      doc.blocks.splice(place(), 1);
      node.remove();
      ends();
      (next?.querySelector('.block-head button:not(:disabled)') ?? adder.querySelector('button')).focus();
      touch();
    };
    const node = h('li', {},
      h('div', { class: 'block-head' }, h('h2', {}, name), h('div', { class: 'actions' },
        h('button', { class: 'link up', onclick: move(-1), 'aria-label': `Move ${name.toLowerCase()} up` }, 'Up'),
        h('button', { class: 'link down', onclick: move(1), 'aria-label': `Move ${name.toLowerCase()} down` }, 'Down'),
        h('button', { class: 'link', onclick: remove, 'aria-label': `Remove ${name.toLowerCase()}` }, 'Remove'))),
      h('div', { class: 'block-body' }, body(block)));
    return node;
  }
  function ends() {
    [...list.children].forEach((node, index, all) => {
      node.querySelector('.up').disabled = index === 0;
      node.querySelector('.down').disabled = index === all.length - 1;
    });
  }

  function body(block) {
    const set = key => value => { block[key] = value; touch(); };
    switch (block.type) {
      case 'text': return words(start.get(block) ?? '', set('md'));
      case 'split': return [pictureField('Picture', block, 'picture', touch),
        choices('Picture goes on the', { left: 'Left', right: 'Right' }, block.side, set('side')),
        check('On a tinted band', block.tint, set('tint')), words(start.get(block) ?? '', set('md'))];
      case 'picture': return [pictureField('Picture', block, 'picture', touch), field('Caption', block.caption, set('caption'), { maxlength: 300 }),
        choices('Width', { text: 'In line with the text', wide: 'As wide as the page' }, block.size, set('size'))];
      case 'gallery': return [galleryField(block, touch), field('Caption', block.caption, set('caption'), { maxlength: 300 })];
      case 'quote': return [field('Quote', block.text, set('text'), { rows: 3, maxlength: 2000 }), field('Who said it', block.by, set('by'), { maxlength: 300 }),
        choices('Size', { large: 'Large', small: 'Small, set in from the edge' }, block.size, set('size'))];
      case 'button': return [field('Words on the button', block.label, set('label'), { maxlength: 80 }),
        field('Where it goes', block.href, set('href'), { maxlength: 2000, inputmode: 'url', autocapitalize: 'off', hint: 'A web address, an email address, or a page here such as /contact/' })];
      case 'articles': return [field('Heading', block.heading, set('heading'), { maxlength: 300, hint: 'Shows your newest articles. It updates by itself. A second list on the same page carries on where the first stops.' }),
        choices('Show', { '': 'As chosen in Settings', titles: 'Titles only' }, block.list, set('list'))];
      case 'featured': return [field('Heading', block.heading, set('heading'), { maxlength: 300 }), articleField(block, touch)];
      case 'video': {
        const note = h('p', { class: 'hint small', role: 'status' });
        const look = () => { note.textContent = !block.url || videoId(block.url) ? '' : 'That isn’t the address of a YouTube video. Open the video, select Share, and copy the address.'; };
        look();
        return [field('YouTube address', block.url, value => { set('url')(value); look(); }, { maxlength: 2000, inputmode: 'url', autocapitalize: 'off', hint: 'Such as https://youtu.be/ and the letters after it. Nothing loads from YouTube until someone presses play.' }), note,
          field('Caption', block.caption, set('caption'), { maxlength: 300 }), pictureField('Picture shown before it plays', block, 'picture', touch)];
      }
      case 'preview': return [field('Where it goes', block.href, set('href'), { maxlength: 2000, inputmode: 'url', autocapitalize: 'off', hint: 'A web address, or a page here such as /contact/. For one of your articles you can leave the rest empty.' }),
        field('Title', block.title, set('title'), { maxlength: 200 }), field('Description', block.description, set('description'), { maxlength: 300 }), pictureField('Picture', block, 'picture', touch)];
    }
  }

  const blank = {
    text: { md: '' }, picture: { picture: null, caption: '', size: 'text' }, split: { picture: null, side: 'right', tint: false, md: '' },
    gallery: { pictures: [], caption: '' }, quote: { text: '', by: '', size: 'large' }, button: { label: '', href: '' }, articles: { heading: 'Latest articles', list: '' },
    featured: { heading: 'Featured', post: '' }, video: { url: '', picture: null, caption: '' }, preview: { href: '', title: '', description: '', picture: null }
  };
  const adder = h('div', { class: 'section' }, h('h2', {}, 'Add to the page'), h('div', { class: 'actions' },
    Object.entries(BLOCKS).map(([type, name]) => h('button', {
      onclick: () => {
        const block = { type, ...structuredClone(blank[type]) };
        doc.blocks.push(block);
        const node = row(block);
        list.append(node);
        ends();
        node.scrollIntoView({ block: 'center' });
        node.querySelector('.block-body :is([contenteditable], input, textarea, button)')?.focus();
        touch();
      }
    }, name))));
  list.append(...doc.blocks.map(row));
  ends();
  return [list, adder];
}

/** Which article a Featured article shows. */
function articleField(block, touch) {
  const shown = h('p', {});
  let live = [];
  const draw = () => { shown.textContent = block.post ? live.find(item => item.id === block.post)?.title ?? 'That article isn’t on the website now, so the newest is shown.' : 'Your newest article'; };
  const load = api('GET', 'items').then(({ items }) => { live = items.filter(item => item.kind === 'post' && item.isLive); draw(); }, () => { shown.textContent = 'The articles couldn’t be read.'; });
  const choose = async () => {
    await load;
    const picked = await openDialog('Choose an article', close => h('div', { class: 'stack' }, h('h2', {}, 'Choose an article'),
      h('ul', { class: 'rows' }, [{ id: '', title: 'Always the newest' }, ...live].map(item => h('li', {}, h('span', { class: 'name' }, item.title),
        h('button', { class: 'link', 'aria-label': `Use ${item.title}`, onclick: () => close({ id: item.id }) }, 'Use this one')))),
      h('div', { class: 'buttons' }, h('button', { onclick: () => close(null) }, 'Cancel'))), 'short');
    if (picked) { block.post = picked.id; draw(); touch(); }
  };
  return h('div', {}, h('span', { class: 'label' }, 'Article'), shown, h('div', { class: 'actions' }, h('button', { type: 'button', onclick: choose }, 'Choose an article')));
}

// ---- First-time setup: a few questions, with the real website beside them

// Kept in this tab, so a reload doesn't lose them.
const ANSWERS = 'setup-answers';

async function setupScreen() {
  const { setup, answers: last } = await api('GET', 'setup');
  const answers = { ...structuredClone(FIRST), ...last };
  try { Object.assign(answers, JSON.parse(sessionStorage.getItem(ANSWERS))); } catch { /* use the last ones */ }
  // Answers kept from before the site was updated can name choices that are gone.
  Object.assign(answers, cleanAnswers(answers), { email: answers.email });
  if (!(TYPEFACES.includes(answers.font))) answers.font = FIRST.font;
  let step = 0;
  if (!setup) {
    screen('', h('main', { class: 'frame' }, h('div', { class: 'stack' }, h('h1', {}, 'The setup is finished'),
      h('p', {}, 'You have changed something on this site, so going through it again would replace your words. Change your pages and settings instead.'),
      h('div', {}, h('a', { class: 'plain', href: '#/pages' }, 'Open Pages')))));
    return;
  }

  const frame = h('iframe', { title: 'Preview of your website', inert: true, tabindex: '-1' });
  const paper = h('div', { class: 'paper', role: 'img', 'aria-label': 'Preview of your website' }, frame);
  const WIDE = 1200;
  const fit = () => {
    const scale = paper.clientWidth / WIDE;
    // Measured from a small frame, because the page is always at least as tall as its window.
    frame.style.height = '800px';
    const height = frame.contentDocument?.body?.scrollHeight ?? 800;
    frame.style.cssText = `width: ${WIDE}px; height: ${height}px; transform: scale(${scale})`;
  };
  const size = new ResizeObserver(fit);
  size.observe(paper);
  frame.addEventListener('load', fit);
  let asked = 0;
  let timer;
  const change = wait => {
    sessionStorage.setItem(ANSWERS, JSON.stringify(answers));
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const mine = ++asked;
      try {
        const { html } = await api('POST', 'setup/preview', { answers, show: steps[step].show });
        if (mine === asked) frame.srcdoc = html;
      } catch (error) { if (error.status === 401) signIn(); else problem.textContent = `The preview couldn’t be drawn. ${error.message}`; }
    }, wait ? 400 : 0);
  };
  const problem = h('p', { role: 'alert' });
  const type = key => value => { answers[key] = value; change(true); };
  const set = key => value => { answers[key] = value; change(); };

  const steps = [
    { title: 'About you', draw: () => [
      field('Name of your site', answers.name, type('name'), { maxlength: 120, hint: 'Your own name, or your business.' }),
      field('What you do, in one sentence', answers.description, type('description'), { rows: 2, maxlength: 300 }),
      field('Email', answers.email, type('email'), { type: 'email', maxlength: 200, hint: 'Shown on your website. Leave empty if you don’t want that.' })
    ] },
    { title: 'What is it for?', draw: () => [pick('Choose the closest. You can change everything after this.', KINDS, answers.kind, kind => {
      // Going back to a kind brings back what was chosen for it.
      chosen[answers.kind] = Object.fromEntries(Object.keys(KINDS[kind].start).map(key => [key, answers[key]]));
      Object.assign(answers, { kind }, structuredClone(chosen[kind] ?? KINDS[kind].start));
      change();
    })] },
    { title: 'Your pages', draw: () => {
      const layout = pick('Layout', LAYOUTS, answers.layout, set('layout'));
      const fits = () => { layout.hidden = !answers.pages.length; };
      fits();
      return [pick('Home is always there. Which others do you want?', PAGES, answers.pages, value => { set('pages')(value); fits(); }, true), layout];
    } },
    { title: 'Your home page', draw: () => [pick('How it starts', OPENINGS, answers.opening, set('opening')),
      pick('What comes next', Object.fromEntries(Object.entries(HOME).filter(([key]) => answers.pages.includes('articles') || !['featured', 'latest'].includes(key))), answers.home, set('home'), true)] },
    { title: 'Your articles', show: 'articles', skip: () => !answers.pages.includes('articles'), draw: () => [pick('How they are listed', LISTS, answers.list, set('list'))] },
    { title: 'The look', draw: () => [swatches(answers.palette, set('palette')),
      pick('Typeface', Object.fromEntries(TYPEFACES.map(key => [key, { name: FONTS[key] }])), answers.font, set('font')),
      h('p', {}, 'Creating your website puts it online with sample words and pictures for you to replace. Search engines can’t list it yet.')] }
  ];
  const shown = () => steps.filter(item => !item.skip?.());

  const chosen = {};
  const title = h('h1', { tabindex: '-1' });
  const count = h('p', { class: 'quiet small' });
  const questions = h('div', { class: 'stack' });
  const back = h('button', { type: 'button', onclick: () => go(-1) }, 'Back');
  const next = h('button', { class: 'primary' });
  const go = by => {
    const list = shown();
    step = steps.indexOf(list[Math.min(Math.max(list.indexOf(steps[step]) + by, 0), list.length - 1)]);
    draw();
    title.focus({ preventScroll: true });
    scrollTo(0, 0);
  };
  const draw = () => {
    const list = shown();
    const at = list.indexOf(steps[step]);
    title.textContent = steps[step].title;
    count.textContent = `Step ${at + 1} of ${list.length}`;
    questions.replaceChildren(...steps[step].draw());
    problem.textContent = '';
    back.hidden = at === 0;
    next.textContent = at === list.length - 1 ? 'Create my website' : 'Next';
    change();
  };

  const finish = async () => {
    next.disabled = true;
    const done = await attempt(() => api('POST', 'setup', { answers: cleanAnswers(answers) }));
    next.disabled = false;
    if (!done) return;
    leave();
    sessionStorage.removeItem(ANSWERS);
    location.hash = '#/pages';
    await tell('Your website is ready', 'Open each page, replace the words and pictures, and select Publish. Search engines can’t list it until you turn that on in Settings.');
    app.querySelector('h1')?.focus();
  };
  const skip = async () => {
    if (setup === 'new' && !await ask('Skip the setup?', 'You keep the sample pages. You can come back to this in Settings until you change something.', 'Skip')) return;
    if (setup === 'again' || await attempt(() => api('POST', 'setup/skip', {}))) { leave(); sessionStorage.removeItem(ANSWERS); location.hash = '#/pages'; }
  };

  leave = () => { size.disconnect(); clearTimeout(timer); leave = () => {}; };
  document.title = 'Set up your website';
  app.replaceChildren(h('main', { class: 'setup' },
    h('form', { onsubmit: event => {
      event.preventDefault();
      if (answers.email.trim() && !cleanAnswers(answers).email) {
        problem.textContent = 'Check the email address, or leave it empty.';
        questions.querySelector('[type=email]')?.focus();
        return;
      }
      if (next.textContent === 'Next') go(1); else finish(); } },
      h('div', {}, count, title), questions, problem,
      h('div', { class: 'actions' }, back, next, h('button', { type: 'button', class: 'link', onclick: skip }, setup === 'new' ? 'Skip the setup' : 'Cancel'))),
    paper));
  draw();
}

// ---- A box for words, with headings, bold, italic, links and lists

function words(html, onchange) {
  const box = h('div', { class: 'box', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Text' });
  // The Worker made this HTML from Markdown and escaped everything the owner typed (src/markdown.js).
  box.innerHTML = html || '<p><br></p>';
  const changed = () => onchange(toMarkdown(box));
  const run = (command, value) => { box.focus(); document.execCommand(command, false, value); changed(); mark(); };
  const inside = tag => {
    let node = getSelection().anchorNode;
    while (node && node !== box) { if (node.nodeName === tag) return node; node = node.parentNode; }
    return null;
  };
  const toggleBlock = tag => () => run('formatBlock', inside(tag) ? 'P' : tag);

  const buttons = [
    ['Heading', () => !!inside('H2'), toggleBlock('H2')],
    ['Small heading', () => !!inside('H3'), toggleBlock('H3')],
    ['Bold', () => !!(inside('B') || inside('STRONG')), () => run('bold')],
    ['Italic', () => !!(inside('I') || inside('EM')), () => run('italic')],
    ['Link', () => !!inside('A'), addLink],
    ['List', () => !!inside('UL'), () => run('insertUnorderedList')],
    ['Numbered list', () => !!inside('OL'), () => run('insertOrderedList')]
  ].map(([label, on, act]) => {
    // Keep the selection in the box when the button is pressed.
    const button = h('button', { type: 'button', 'aria-pressed': 'false', onmousedown: event => event.preventDefault(), onclick: act }, label);
    button.update = () => button.setAttribute('aria-pressed', String(on()));
    return button;
  });
  const mark = () => buttons.forEach(button => button.update());

  async function addLink() {
    const selection = getSelection();
    if (!selection.rangeCount || !box.contains(selection.anchorNode)) box.focus();
    let range = selection.getRangeAt(0).cloneRange();
    const old = inside('A');
    if (old) { range = document.createRange(); range.selectNode(old); }
    const picked = range.toString();
    const answer = await openDialog('Link', close => {
      let href = old?.getAttribute('href') ?? '';
      let label = picked;
      const error = h('p', { role: 'alert', hidden: true }, 'That isn’t a web address, an email address or a page here.');
      return h('form', {
        onsubmit: event => {
          event.preventDefault();
          const url = link(href);
          if (!url) { error.hidden = false; return; }
          close({ url, label: label.trim() || href });
        }
      }, h('h2', {}, 'Link'), field('Words', label, value => { label = value; }),
      field('Where it goes', href, value => { href = value; }, { inputmode: 'url', autocapitalize: 'off', hint: 'A web address, an email address, or a page here such as /contact/', autofocus: true }), error,
      h('div', { class: 'buttons' }, old && h('button', { type: 'button', onclick: () => close({ remove: true }) }, 'Remove link'),
        h('button', { type: 'button', onclick: () => close(null) }, 'Cancel'), h('button', { class: 'primary' }, 'Save link')));
    }, 'short');
    box.focus();
    selection.removeAllRanges();
    selection.addRange(range);
    if (!answer) return;
    if (answer.remove) document.execCommand('insertText', false, picked);
    else document.execCommand('insertHTML', false, h('a', { href: answer.url }, answer.label).outerHTML);
    changed();
  }

  box.addEventListener('focus', () => document.execCommand('defaultParagraphSeparator', false, 'p'));
  box.addEventListener('input', () => {
    // An emptied box has to keep a paragraph, or the browser starts typing outside one.
    if (!box.firstElementChild && !box.textContent) box.innerHTML = '<p><br></p>';
    changed();
  });
  for (const event of ['keyup', 'mouseup', 'focus']) box.addEventListener(event, mark);
  box.addEventListener('drop', event => { if (event.dataTransfer.files.length) event.preventDefault(); });
  box.addEventListener('paste', async event => {
    event.preventDefault();
    const pastedHtml = event.clipboardData.getData('text/html');
    // Pasted pages are read without running them, and only their structure is kept.
    // Plain text is read as Markdown, which is how Claude and ChatGPT write.
    const markdown = pastedHtml ? toMarkdown(new DOMParser().parseFromString(pastedHtml, 'text/html').body) : event.clipboardData.getData('text/plain');
    if (!markdown) return;
    const range = getSelection().rangeCount ? getSelection().getRangeAt(0).cloneRange() : null;
    const result = await attempt(() => api('POST', 'markdown', { texts: [markdown] }));
    if (!result) return;
    box.focus();
    if (range) { getSelection().removeAllRanges(); getSelection().addRange(range); }
    const oneLine = result.html[0].trim().match(/^<p>((?:(?!<\/?p>)[\s\S])*)<\/p>$/);
    document.execCommand('insertHTML', false, oneLine ? oneLine[1] : result.html[0]);
    changed();
  });
  return h('div', { class: 'words' }, h('div', { class: 'tools', role: 'group', 'aria-label': 'Formatting' }, buttons), box);
}

// ---- Pictures

const canvasBlob = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));

/** Resizes a picture in the browser, then uploads it at two sizes. This also removes the photo's location. */
async function upload(file) {
  const fail = why => new Error(`“${file.name}” ${why}`);
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch {
    throw fail(/hei[cf]$/i.test(file.name) ? 'is an iPhone photo this browser can’t read. Save it as a JPEG, or add it from your phone.' : 'isn’t a picture this browser can read. Try a JPEG or PNG.');
  }
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map(byte => byte.toString(16).padStart(2, '0')).join('');
  let details;
  for (const [size, most] of [['large', 1800], ['small', 800]]) {
    const scale = Math.min(1, most / Math.max(bitmap.width, bitmap.height));
    const canvas = h('canvas', { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) });
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let blob = await canvasBlob(canvas, 'image/webp', 0.82);
    if (blob?.type !== 'image/webp') {
      // Safari can't make WebP. JPEG has no see-through parts, so put white behind them.
      context.globalCompositeOperation = 'destination-over';
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      blob = await canvasBlob(canvas, 'image/jpeg', 0.85);
    }
    if (!blob) throw fail('is too big for this browser to resize.');
    await api('PUT', `pictures/${id}/${size}`, blob);
    details ??= { w: canvas.width, h: canvas.height };
  }
  bitmap.close();
  return api('POST', `pictures/${id}`, { ...details, name: file.name, alt: '' });
}

async function uploadAll(files, status) {
  const done = [];
  const wrong = [];
  for (const [index, file] of [...files].entries()) {
    status.textContent = `Adding ${index + 1} of ${files.length}…`;
    try { done.push(await upload(file)); } catch (error) { wrong.push(error.message); }
  }
  status.textContent = '';
  if (wrong.length) await tell('Some pictures weren’t added', [...new Set(wrong)].join(' '));
  return done;
}

/** A button and a drop area for adding pictures from this computer. */
function uploader(onadd, multiple) {
  const status = h('p', { class: 'quiet small', role: 'status' });
  const take = async files => { if (files.length) { const done = await uploadAll(multiple ? files : [files[0]], status); if (done.length) onadd(done); } };
  const input = h('input', { type: 'file', accept: 'image/*', multiple, hidden: true, onchange: async () => { const files = [...input.files]; input.value = ''; await take(files); } });
  const area = h('div', {
    class: 'drop',
    ondragover: event => { event.preventDefault(); area.classList.add('over'); },
    ondragleave: () => area.classList.remove('over'),
    ondrop: event => { event.preventDefault(); area.classList.remove('over'); take(event.dataTransfer.files); }
  }, h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => input.click() }, multiple ? 'Add pictures' : 'Add a picture')),
  h('p', { class: 'quiet small' }, 'Or drop them here.'), status, input);
  return area;
}

/** Choose from the pictures already here, or add new ones. Resolves with a list. */
async function choosePictures(multiple) {
  const result = await attempt(() => api('GET', 'pictures'));
  if (!result) return [];
  const chosen = await openDialog('Choose a picture', close => h('div', { class: 'stack' },
    h('h2', {}, 'Choose a picture'), uploader(close, multiple),
    result.pictures.length > 0 && h('ul', { class: 'pictures' }, result.pictures.map(picture => h('li', {},
      h('button', { class: 'choose', 'aria-label': picture.alt || picture.name, onclick: () => close([picture]) }, h('img', { src: pictureUrl(picture.id, 'small'), alt: '', loading: 'lazy' }))))),
    h('div', { class: 'buttons' }, h('button', { onclick: () => close(null) }, 'Cancel'))));
  return (chosen ?? []).map(({ id, w, h, alt }) => ({ id, w, h, alt }));
}

const ALT_HINT = 'For people who can’t see the picture. Leave empty if it is only decoration.';
function pictureField(label, target, key, touch) {
  const area = h('div', { class: 'stack' });
  const draw = () => {
    const picture = target[key];
    const pick = async () => {
      const [picked] = await choosePictures(false);
      if (!picked) return;
      target[key] = picked;
      draw();
      area.querySelector('input')?.focus();
      touch();
    };
    area.replaceChildren(h('div', { class: 'stack' }, h('div', {}, h('span', { class: 'label' }, label),
      picture && h('img', { class: 'thumb', src: pictureUrl(picture.id, 'small'), width: picture.w, height: picture.h, alt: picture.alt })),
    h('div', { class: 'actions' }, h('button', { type: 'button', onclick: pick }, picture ? 'Change picture' : 'Choose a picture'),
      picture && h('button', { type: 'button', onclick: () => { target[key] = null; draw(); area.querySelector('button').focus(); touch(); } }, 'Remove picture')),
    picture && field('What the picture shows', picture.alt, value => { picture.alt = value; touch(); }, { maxlength: 300, hint: ALT_HINT })));
  };
  draw();
  return area;
}

function galleryField(block, touch) {
  const area = h('div', { class: 'stack' });
  const draw = () => area.replaceChildren(
    block.pictures.length ? h('ul', { class: 'pictures' }, block.pictures.map((picture, index) => {
      const move = by => () => { block.pictures.splice(index + by, 0, ...block.pictures.splice(index, 1)); draw(); area.querySelectorAll('li')[index + by].querySelector('button:not(:disabled)').focus(); touch(); };
      return h('li', {}, h('img', { src: pictureUrl(picture.id, 'small'), alt: picture.alt }),
        field('What it shows', picture.alt, value => { picture.alt = value; touch(); }, { maxlength: 300 }),
        h('div', { class: 'actions' },
          h('button', { class: 'link', disabled: index === 0, 'aria-label': 'Move earlier', onclick: move(-1) }, 'Back'),
          h('button', { class: 'link', disabled: index === block.pictures.length - 1, 'aria-label': 'Move later', onclick: move(1) }, 'Next'),
          h('button', { class: 'link', onclick: () => { block.pictures.splice(index, 1); draw(); area.querySelector('button')?.focus(); touch(); } }, 'Remove')));
    })) : '',
    h('div', {}, h('button', { onclick: async () => {
      const picked = await choosePictures(true);
      if (!picked.length) return;
      const room = MAX_GALLERY - block.pictures.length;
      block.pictures.push(...picked.slice(0, room));
      draw();
      touch();
      if (picked.length > room) await tell('This gallery is full', `A gallery can have ${MAX_GALLERY} pictures. Put the rest in a second gallery.`);
    } }, 'Add pictures')));
  draw();
  return area;
}

async function pictureScreen() {
  const { pictures } = await api('GET', 'pictures');
  const grid = h('ul', { class: 'pictures section' });
  const empty = h('p', { class: 'quiet section' }, 'There are no pictures yet.');
  const draw = () => {
    empty.hidden = pictures.length > 0;
    grid.replaceChildren(...pictures.map((picture, index) => h('li', {},
      h('img', { src: pictureUrl(picture.id, 'small'), alt: picture.alt || picture.name, loading: 'lazy' }),
      field('What it shows', picture.alt, () => {}, { maxlength: 300, onchange: event => { picture.alt = event.target.value; attempt(() => api('POST', `pictures/${picture.id}`, picture)); } }),
      h('button', { onclick: async () => {
        if (!await ask('Delete this picture?', 'This can’t be undone. Earlier versions of a page that show it will have a gap. Someone who has its address may still see it for up to an hour.', 'Delete')) return;
        if (await attempt(() => api('DELETE', `pictures/${picture.id}`, {}))) { pictures.splice(index, 1); draw(); }
      } }, 'Delete'))));
  };
  draw();
  document.title = 'Pictures – Edit your website';
  screen('pictures', h('main', { class: 'frame' }, h('div', { class: 'title-row' }, h('h1', {}, 'Pictures')),
    h('p', { class: 'quiet' }, 'A description you write here is used the next time you add that picture to a page.'),
    h('div', { class: 'section' }, uploader(added => { pictures.unshift(...added.reverse()); draw(); }, true)), empty, grid));
}

// ---- Settings

function settingsForm(doc, touch, setup) {
  const set = key => value => { doc[key] = value; touch(); };
  const warning = h('p', { role: 'status' });
  const checkColours = () => {
    const low = ['text', 'link'].filter(key => contrast(doc.colours[key], doc.colours.background) < 4.5);
    warning.textContent = low.length ? `The ${low.join(' and ')} colour is hard to read on this background. Make them more different.` : '';
  };
  const names = { background: 'Background', text: 'Text', link: 'Links and buttons', accent: 'Contact band' };
  const colours = h('div', { class: 'stack' });
  const same = set => Object.keys(names).every(key => set[key] === doc.colours[key]);
  let own = !Object.values(PALETTES).some(option => same(option.colours));
  const drawColours = () => {
    const chosen = Object.keys(PALETTES).find(key => same(PALETTES[key].colours));
    const pickers = Object.entries(names).map(([key, label]) => h('label', { class: 'field' }, h('span', {}, label),
      h('input', { type: 'color', value: doc.colours[key], oninput: event => { doc.colours[key] = event.target.value; checkColours(); touch(); }, onchange: () => {
        for (const input of colours.querySelectorAll('.swatches input')) input.checked = same(PALETTES[input.value].colours);
      } })));
    colours.replaceChildren(swatches(chosen, key => {
      doc.colours = { ...PALETTES[key].colours };
      drawColours();
      colours.querySelector('.swatches input:checked').focus();
      touch();
    }), own ? h('div', { class: 'choices' }, pickers) : h('div', {}, h('button', { onclick: () => { own = true; drawColours(); colours.querySelector('input[type=color]').focus(); } }, 'Choose your own colours')));
    checkColours();
  };
  drawColours();

  const links = h('div', { class: 'stack' });
  const drawLinks = () => links.replaceChildren(...doc.links.map((item, index) => h('div', { class: 'pair' },
    field('Name', item.label, value => { item.label = value; touch(); }, { maxlength: 80 }),
    field('Web address', item.href, value => { item.href = value; touch(); }, { maxlength: 2000, inputmode: 'url', autocapitalize: 'off' }),
    h('button', { class: 'link', 'aria-label': `Remove ${item.label || 'link'}`, onclick: () => { doc.links.splice(index, 1); drawLinks(); touch(); } }, 'Remove'))),
  h('div', {}, h('button', { disabled: doc.links.length >= 12, onclick: () => { doc.links.push({ label: '', href: '' }); drawLinks(); links.querySelectorAll('.pair:last-of-type input')[0]?.focus(); touch(); } }, 'Add a link')));
  drawLinks();

  const section = (title, ...content) => h('section', { class: 'section' }, h('h2', {}, title), h('div', { class: 'stack' }, content));
  return [
    h('div', { class: 'stack' },
      field('Name of your site', doc.name, set('name'), { maxlength: 120 }),
      field('Description', doc.description, set('description'), { rows: 2, maxlength: 300, hint: 'One sentence for search results.' }),
      check('Let Google and other search engines show this site', doc.searchable, set('searchable'))),
    section('Bottom of every page',
      field('Email', doc.email, set('email'), { type: 'email', maxlength: 200 }), field('Phone', doc.phone, set('phone'), { type: 'tel', maxlength: 40 }),
      links, field('Small print', doc.footer, set('footer'), { maxlength: 300, hint: 'Such as a professional registration.' })),
    section('Layout',
      setup && h('p', {}, 'You haven’t changed any of the sample words yet, so you can still ', h('a', { href: '#/setup' }, 'go through the setup'), '.'),
      pick('How pages are laid out', LAYOUTS, doc.layout, set('layout')), pick('How articles are listed', LISTS, doc.list, set('list'))),
    section('Look', colours, warning, choices('Typeface', FONTS, doc.font, set('font'))),
    section('Sharing', pictureField('Picture shown when someone shares a link', doc, 'picture', touch)),
    section('Write in Obsidian (optional)', ...obsidian()),
    section('Backup', h('p', { class: 'quiet' }, 'Your words and pictures are kept in your Cloudflare account. Download a copy now and then.'), backup())
  ];
}

function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const START_HERE = `Write your articles here and send them to your website.

1. On your website, open /admin/, then Settings, and make a connection code.
2. In Obsidian, open Settings, Community plugins, Free Website. Paste the code and select Connect.
3. Select the globe on the left, then Get articles from the website.

To write one, select the globe, then New article. When you are ready, select Send as a draft or Publish.

Words between two pairs of percent signs are private, like this one: %%a note to yourself%%. They stay in Obsidian.
`;

/** The plugin, a ready vault that has it, and the code that connects them to this website. */
function obsidian() {
  const read = async name => {
    const response = await fetch(`/admin/obsidian/${name}`);
    if (!response.ok) throw new Error('The plugin couldn’t be downloaded. Try again in a minute.');
    return response.text();
  };
  const plugin = async folder => ({ [`${folder}manifest.json`]: await read('manifest.json'), [`${folder}main.js`]: await read('main.js') });
  const vault = () => attempt(async () => saveFile(zip({
    'Website articles/Start here.md': START_HERE,
    'Website articles/.obsidian/community-plugins.json': '["free-website"]',
    ...await plugin('Website articles/.obsidian/plugins/free-website/')
  }), 'website-articles.zip'));
  const only = () => attempt(async () => saveFile(zip(await plugin('free-website/')), 'free-website-plugin.zip'));

  const state = h('div', { class: 'stack' });
  const draw = (made, code) => state.replaceChildren(...[
    h('p', { class: 'quiet', role: 'status' }, code ? 'Copy this code into Obsidian now. It isn’t shown again. Anyone who has it can publish articles here.'
      : made ? `Obsidian can connect with the code made on ${formatDate.format(new Date(made))}.` : 'Obsidian isn’t connected.'),
    code && h('div', { class: 'pair' }, field('Connection code', code, () => {}, { readonly: true, onfocus: event => event.target.select() }), copyButton(code)),
    h('div', { class: 'actions' },
      h('button', { onclick: async () => {
        if (made && !await ask('Make a new code?', 'The code Obsidian uses now stops working.', 'Make a new code')) return;
        const result = await attempt(() => api('POST', 'key', {}));
        if (result) { draw(new Date(), `${location.origin}/#${result.key}`); state.querySelector('input').focus(); }
      } }, made ? 'Make a new code' : 'Make a connection code'),
      made && h('button', { onclick: async () => {
        if (await ask('Disconnect Obsidian?', 'Your notes and your website stay as they are.', 'Disconnect') && await attempt(() => api('DELETE', 'key', {}))) draw(null);
      } }, 'Disconnect'))
  ].filter(Boolean));
  api('GET', 'key').then(({ made }) => draw(made), () => state.replaceChildren(h('p', { class: 'quiet' }, 'The connection couldn’t be checked. Reload the page.')));

  return [
    h('p', { class: 'quiet' }, 'Obsidian is a free writing app for your own computer or phone. Your articles become notes there, and you publish from it. A vault is its name for a folder of notes. You don’t need any of this to use your website.'),
    h('div', { class: 'actions' }, h('button', { onclick: vault }, 'Download a ready vault'), h('button', { onclick: only }, 'Download only the plugin')),
    state
  ];
}
function copyButton(text) {
  const button = h('button', { onclick: () => attempt(async () => {
    try { await navigator.clipboard.writeText(text); } catch { throw new Error('Select the code and copy it yourself.'); }
    button.textContent = 'Copied';
    say('Copied');
  }) }, 'Copy');
  return button;
}

const toBase64 = blob => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('A picture couldn’t be read.'));
  reader.readAsDataURL(blob);
});

function backup() {
  const status = h('p', { class: 'quiet small', role: 'status' });
  const download = () => attempt(async () => {
    if (editor && !await editor.flush()) throw new Error('Your last changes haven’t been saved yet. Try again in a moment.');
    const { pictures, ...content } = await api('GET', 'export');
    const data = newBackup(content);
    const missing = [];
    for (const [index, picture] of pictures.entries()) {
      status.textContent = `Copying picture ${index + 1} of ${pictures.length}…`;
      const files = {};
      for (const size of ['large', 'small']) {
        const response = await fetch(pictureUrl(picture.id, size));
        if (response.ok) files[size] = await toBase64(await response.blob());
      }
      if (!files.large) missing.push(picture.name);
      data.add({ ...picture, files });
    }
    saveFile(data.file(), `website-backup-${new Date().toISOString().slice(0, 10)}.json`);
    status.textContent = 'Downloaded.';
    if (missing.length) await tell('Some pictures aren’t in the backup', `These couldn’t be read: ${missing.join(', ')}. Download it again in a few minutes.`);
  }).finally(() => { if (status.textContent !== 'Downloaded.') status.textContent = ''; });

  const input = h('input', { type: 'file', accept: 'application/json,.json', hidden: true, onchange: () => {
    const [file] = input.files;
    input.value = '';
    if (file) attempt(async () => {
      let data;
      try { data = await openBackup(file); } catch { throw new Error('That file isn’t a whole backup of a site like this. Try another one.'); }
      if (!await ask('Replace your whole website?', `Everything here now is replaced by the backup from ${formatTime.format(new Date(data.content.at))}. This can’t be undone, so download a backup of the site as it is first.`, 'Replace everything')) return;
      // A picture is listed once all of it has arrived, so one that is listed needn't be sent again.
      const here = new Set((await api('GET', 'pictures')).pictures.map(picture => picture.id));
      let index = 0;
      try {
        for await (const { id, name, alt, w, h, files = {} } of data.pictures()) {
          status.textContent = `Adding picture ${++index} of ${data.count}…`;
          if (!here.has(id)) {
            if (!files.large) continue;
            for (const [size, content] of Object.entries(files)) {
              const [head, base64] = content.split(',');
              const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
              await api('PUT', `pictures/${id}/${size}`, new Blob([bytes], { type: head.slice(5).split(';')[0] }));
            }
          }
          await api('POST', `pictures/${id}`, { name, alt, w, h });
        }
      } catch (error) {
        error.message += ' Your pages haven’t changed. Restore the same file again and it carries on from here.';
        throw error;
      }
      await api('POST', 'import', data.content);
      leave();
      location.hash = '#/pages';
      location.reload();
    }).finally(() => { status.textContent = ''; });
  } });
  return [h('div', { class: 'actions' }, h('button', { onclick: download }, 'Download a backup'), h('button', { onclick: () => input.click() }, 'Restore a backup')), status, input];
}

addEventListener('hashchange', route);
route();
