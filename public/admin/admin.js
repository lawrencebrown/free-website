// The editing page. Every page, article and the settings is edited as one document ("item"):
// changes save as a private draft as you type, and Publish makes the draft live.
import { newBackup, openBackup } from './backup.js';
import { icon } from './icons.js';
import { BLOCKS, clean, contrast, FIXED, FONTS, LANGUAGES, LAYOUTS, link, isSample, MAX_GALLERY, pictureUrl, sharedPicture, slugify, videoId } from './model.js';
import { toMarkdown } from './markdown.js';
import { review } from './review.js';
import { cleanAnswers, FIRST, HOME, KINDS, LISTS, OPENINGS, pageDoc, PAGES, PALETTES, TYPEFACES } from './setup.js';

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

/** Opens a dialog and resolves with what `close(value)` was given, or null if it was dismissed. A computer puts it under `beside`. */
function openDialog(label, build, className, beside) {
  return new Promise(resolve => {
    const dialog = h('dialog', { 'aria-label': label, class: className });
    const close = value => { dialog.close(); dialog.remove(); resolve(value); };
    dialog.append(build(close));
    dialog.addEventListener('close', () => close(null));
    document.body.append(dialog);
    dialog.showModal();
    if (beside && matchMedia('(min-width: 900px)').matches) {
      const box = beside.getBoundingClientRect();
      dialog.style.margin = '0';
      dialog.style.left = `${Math.min(box.left, innerWidth - dialog.offsetWidth - 16)}px`;
      dialog.style.top = `${Math.max(16, Math.min(box.bottom + 8, innerHeight - dialog.offsetHeight - 16))}px`;
    }
    // Selecting outside the box closes it, like Cancel.
    dialog.addEventListener('pointerdown', event => {
      const box = dialog.getBoundingClientRect();
      if (className === 'sheet' && event.target === dialog && (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)) close(null);
    });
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
/** One choice from a long list. */
function choose(label, options, value, onchange, hint) {
  const id = `field-${++fieldCount}`;
  return h('div', { class: 'field' }, h('label', { class: 'label', for: id }, label),
    h('select', { id, 'aria-describedby': `${id}-hint`, onchange: event => onchange(event.target.value) },
      Object.entries(options).map(([key, name]) => h('option', { value: key, selected: key === value, lang: key }, name))),
    h('p', { class: 'hint small', id: `${id}-hint` }, hint));
}
/** Two or three short choices beside each other. */
function choices(label, options, value, onchange) {
  const name = `choice-${++fieldCount}`;
  return h('fieldset', {}, h('legend', { class: 'label' }, label), h('div', { class: 'segments' },
    Object.entries(options).map(([key, words]) => h('label', {},
      h('input', { type: 'radio', name, value: key, checked: key === value, onchange: () => onchange(key) }), h('span', {}, words)))));
}
/** Bigger choices, each with a line that explains it. `value` is one name, or a list when `many`. */
function pick(label, options, value, onchange, many, className = '') {
  const name = `choice-${++fieldCount}`;
  const chosen = new Set(many ? value : [value]);
  return h('fieldset', {}, h('legend', { class: 'label' }, label), h('div', { class: `pick ${className}` }, Object.entries(options).map(([key, option]) => {
    const id = `${name}-${key}`;
    return h('label', {}, h('input', {
      type: many ? 'checkbox' : 'radio', name, checked: chosen.has(key), 'aria-describedby': option.hint && id,
      onchange: event => { if (!many) return onchange(key); chosen[event.target.checked ? 'add' : 'delete'](key); onchange([...chosen]); }
    }), h('span', {}, option.name, option.hint && h('span', { class: 'hint small', id }, option.hint)));
  })));
}
/** Choices about a layout, each with a small drawing of it. */
function sketches(label, options, value, onchange) {
  const name = `choice-${++fieldCount}`;
  return h('fieldset', {}, h('legend', { class: 'label' }, label), h('div', { class: 'sketches' }, Object.entries(options).map(([key, option]) => h('label', {},
    h('input', { type: 'radio', name, value: key, checked: key === value, onchange: () => onchange(key) }), h('span', { class: `sketch sketch-${key}`, 'aria-hidden': 'true' }), option.name))));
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
/** A button that shows only a drawing. Its name is read out, and shows when the mouse rests on it. */
const iconButton = (name, label, onclick, props) => h('button', { type: 'button', class: 'icon', 'aria-label': label, title: label, onclick, ...props }, icon(name));

/** Opens a short list of actions under a button. `items()` gives [words, action, { disabled, current }] for each. */
function menu(button, items, { keepFocus, side } = {}) {
  const wrap = h('div', { class: `menu-wrap ${side ?? ''}` }, button);
  let panel;
  const close = () => {
    panel?.remove();
    panel = null;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside);
    document.removeEventListener('focusin', outside);
  };
  const outside = event => { if (!wrap.contains(event.target) || !wrap.isConnected) close(); };
  // Leaves the cursor in the words, for a menu that formats them.
  const hold = event => { if (keepFocus) event.preventDefault(); };
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('mousedown', hold);
  button.addEventListener('click', () => {
    if (panel) return close();
    panel = h('div', { class: 'menu' }, items().map(([words, act, { disabled, current } = {}]) => h('button', {
      type: 'button', disabled, 'aria-pressed': current === undefined ? null : String(current), onmousedown: hold, onclick: () => { close(); if (!keepFocus) button.focus(); act(); }
    }, words)));
    wrap.append(panel);
    button.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', outside);
    if (!keepFocus) { document.addEventListener('focusin', outside); panel.querySelector('button:not(:disabled)')?.focus(); }
  });
  wrap.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !panel) return;
    event.stopPropagation();
    event.preventDefault();
    close();
    if (!keepFocus) button.focus();
  });
  return wrap;
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
// An iPhone's keyboard covers the page and pushes it up, and the bars at the top and the dialogs with it.
// This says how much of the page is out of sight above and below, so they can stay where they can be seen.
const seen = window.visualViewport;
const followView = () => {
  const { clientHeight, style } = document.documentElement;
  const above = seen.scale > 1.01 ? 0 : Math.max(0, Math.round(seen.offsetTop));
  style.setProperty('--above', `${above}px`);
  style.setProperty('--below', `${seen.scale > 1.01 ? 0 : Math.max(0, Math.round(clientHeight - above - seen.height))}px`);
};
for (const type of ['resize', 'scroll']) seen?.addEventListener(type, followView);
/** The dots that move something in a list. They also work with the arrow keys. */
const grip = name => h('button', { type: 'button', class: 'grip', 'aria-label': `Move ${name}. Drag it, or use the arrow keys.` }, icon('grip'));
/**
 * Lets the items of a list be dragged by their dots. `moved(from, to)` is told once it is dropped.
 * The item keeps its place in the list and shows as a gap, while what is inside it follows the finger.
 */
function sortable(list, moved) {
  const isGrid = list.classList.contains('pictures');
  /** Moves the others around the item, so it keeps hold of the finger. */
  const shift = (item, to) => {
    const all = [...list.children];
    const from = all.indexOf(item);
    if (to === from) return;
    const others = to > from ? all.slice(from + 1, to + 1) : all.slice(to, from);
    const were = others.map(other => other.getBoundingClientRect());
    if (to > from) item.before(...others); else item.after(...others);
    if (!calm.matches) others.forEach((other, index) => {
      const now = other.getBoundingClientRect();
      other.animate([{ transform: `translate(${were[index].left - now.left}px, ${were[index].top - now.top}px)` }, { transform: 'none' }], { duration: 150, easing: 'ease-out' });
    });
  };
  list.addEventListener('pointerdown', event => {
    const handle = event.target.closest('.grip');
    const item = handle?.closest('li');
    if (!item || item.parentNode !== list || event.button || list.querySelector('.moving')) return;
    event.preventDefault();
    // The ring is for the keyboard. A finger doesn't leave one behind.
    handle.focus({ preventScroll: true, focusVisible: false });
    handle.setPointerCapture(event.pointerId);
    const from = [...list.children].indexOf(item);
    const inside = item.firstElementChild;
    const first = item.getBoundingClientRect();
    const [holdX, holdY] = [event.clientX - first.left, event.clientY - first.top];
    let [x, y] = [event.clientX, event.clientY];
    let frame;
    let pane = list;
    while (pane !== document.body && !(/auto|scroll/.test(getComputedStyle(pane).overflowY) && pane.scrollHeight > pane.clientHeight)) pane = pane.parentElement;
    const isPage = pane === document.body;
    item.classList.add('moving');

    const step = () => {
      // Near the top or bottom, the list scrolls by itself.
      const { top, bottom } = isPage ? { top: 0, bottom: innerHeight } : pane.getBoundingClientRect();
      const by = y < top + 72 ? -8 : y > bottom - 72 ? 8 : 0;
      if (by) (isPage ? window : pane).scrollBy(0, by);
      const others = [...list.children].filter(other => other !== item);
      if (isGrid) {
        // Where each one stands, even if it is still sliding there. Otherwise two pictures keep swapping back and forth.
        const { left, top: here } = item.getBoundingClientRect();
        const over = others.find(other => {
          const [atX, atY] = [x - left - other.offsetLeft + item.offsetLeft, y - here - other.offsetTop + item.offsetTop];
          return atX > 0 && atX < other.offsetWidth && atY > 0 && atY < other.offsetHeight;
        });
        if (over) shift(item, [...list.children].indexOf(over));
      } else {
        // It passes another one when its edge reaches the middle of it. Measured where the others stand, even if they are still sliding there.
        const { top: here } = item.getBoundingClientRect();
        const upper = y - holdY;
        const middle = other => here + other.offsetTop - item.offsetTop + other.offsetHeight / 2;
        shift(item, others.filter(other => middle(other) < (other.offsetTop > item.offsetTop ? upper + first.height : upper)).length);
      }
      const now = item.getBoundingClientRect();
      inside.style.transform = `translate(${isGrid ? x - holdX - now.left : 8}px, ${y - holdY - now.top}px)`;
      frame = requestAnimationFrame(step);
    };
    const follow = event => { x = event.clientX; y = event.clientY; };
    const end = keep => {
      cancelAnimationFrame(frame);
      stop.abort();
      inside.style.transform = '';
      item.classList.remove('moving');
      if (!keep) shift(item, from);
      const to = [...list.children].indexOf(item);
      if (to !== from) moved(from, to);
    };
    const stop = new AbortController();
    const { signal } = stop;
    handle.addEventListener('pointermove', follow, { signal });
    handle.addEventListener('pointerup', () => end(true), { signal });
    handle.addEventListener('pointercancel', () => end(false), { signal });
    addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); end(false); } }, { signal });
    frame = requestAnimationFrame(step);
  });
  list.addEventListener('keydown', event => {
    const by = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key];
    const handle = event.target.closest('.grip');
    const item = handle?.closest('li');
    if (!by || !item || item.parentNode !== list || list.querySelector('.moving')) return;
    event.preventDefault();
    const from = [...list.children].indexOf(item);
    const to = from + by;
    if (to < 0 || to >= list.children.length) return;
    shift(item, to);
    item.scrollIntoView({ block: 'nearest' });
    moved(from, to);
  });
  return list;
}
const place = (all, from, to) => all.splice(to, 0, ...all.splice(from, 1));

/** One line of a list that opens something: a drawing or a picture, a name, and a few words about it. */
function row({ href, name, detail, badge, icon: drawing, picture, move }) {
  const title = h('span', { class: 'name' });
  const about = h('span', { class: 'detail' });
  const state = h('span', { class: 'badge' });
  const tile = h('span', { class: 'tile' });
  const link = h('a', { href }, drawing && tile, h('span', { class: 'row-words' }, title, about), state, icon('next'));
  const node = h('li', {}, h('div', { class: 'row' }, move && grip(move), link));
  let shown;
  /** Shows the latest words, which change while someone types. */
  const update = () => {
    title.textContent = name();
    about.textContent = detail?.() || '';
    about.hidden = !about.textContent;
    state.textContent = badge?.() || '';
    state.hidden = !state.textContent;
    const now = picture?.()?.id ?? '';
    if (drawing && now !== shown) {
      shown = now;
      tile.replaceChildren(now ? h('img', { src: pictureUrl(now, 'small'), alt: '' }) : icon(drawing));
    }
  };
  update();
  return { node, link, update };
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
  h('div', {}, h('label', { class: 'label', for: 'password' }, 'Password'), password), error, h('button', { class: 'primary' }, 'Sign in'),
  h('p', { class: 'quiet small' }, 'This is the password you chose for ADMIN_PASSWORD when you created this website. If you have forgotten it, open Workers & Pages in Cloudflare, choose this website, then Settings, then Variables and Secrets. Edit ADMIN_PASSWORD and deploy.'));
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

/** The menu is down the side on a computer and along the bottom on a phone. */
function screen(current, ...content) {
  const tab = (key, words) => h('a', { href: `#/${key}`, 'aria-current': key === current && 'page' }, icon(key), h('span', {}, words));
  app.replaceChildren(h('div', { class: 'shell' },
    h('header', { class: 'side' }, h('p', { class: 'site-name' }, siteName || 'Your website'),
      h('nav', { 'aria-label': 'Main' }, tab('pages', 'Pages'), tab('articles', 'Articles'), tab('pictures', 'Pictures'), tab('settings', 'Settings')),
      h('div', { class: 'side-end' }, siteLinks())),
    ...content));
}
const siteLinks = () => [h('a', { href: '/', target: '_blank' }, icon('open'), h('span', {}, 'View website')),
  h('button', { type: 'button', onclick: signOut }, icon('out'), h('span', {}, 'Sign out'))];

/** False if there are words that couldn't be saved and the owner wants to stay with them. */
const canLeave = async () => !editor || await editor.flush() || !!await ask('Leave without saving?', 'Your last changes haven’t been saved yet.', 'Leave');

async function signOut() {
  if (!await canLeave()) return;
  if (await attempt(() => api('POST', 'logout'))) signIn();
}

async function route() {
  // #/pages, #/settings/look or #/edit/home/p2. The last piece is what is open inside the editor.
  const [, name = 'pages', ...rest] = location.hash.split('/');
  const id = name === 'settings' ? 'settings' : name === 'edit' ? rest.shift() : null;
  if (id && editor?.id === id) { editor.open(rest[0]); return; }
  if (!await canLeave()) { history.replaceState(null, '', editor.hash()); return; }
  leave();
  app.setAttribute('aria-busy', 'true');
  try {
    if (name === 'setup') await setupScreen();
    else if (id) await editScreen(id, rest[0]);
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
    else screen('', h('main', { class: 'page' }, h('div', { class: 'stack' }, h('h1', {}, 'This couldn’t be opened'), h('p', {}, error.message),
      h('div', {}, h('button', { onclick: route }, 'Try again')))));
  } finally { app.removeAttribute('aria-busy'); }
}

// ---- Lists of pages and articles

const stateOf = item => (item.isLive ? (item.hasDraft ? 'Changes to publish' : 'Live') : 'Draft');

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

  const rows = h('ul', { class: 'group' }, found.map(item => row({
    href: `#/edit/${item.id}`, name: () => item.title || 'No title', badge: () => stateOf(item), move: !isPost && (item.title || 'this page'),
    detail: () => [isPost && item.date && formatDate.format(new Date(`${item.date}T12:00`)), item.isSample && 'Still the sample words',
      item.isLive && !isPost && !item.inMenu && item.id !== 'home' && 'Not in the menu'].filter(Boolean).join(', ')
  }).node));
  if (!isPost) sortable(rows, async (from, to) => {
    place(found, from, to);
    say(`${found[to].title} is now number ${to + 1} of ${found.length}`);
    await attempt(() => api('POST', 'order', { ids: found.map(entry => entry.id) }));
  });
  document.title = `${isPost ? 'Articles' : 'Pages'} – ${siteName}`;
  screen(isPost ? 'articles' : 'pages', h('main', { class: 'page' },
    h('div', { class: 'title-row' }, h('h1', {}, isPost ? 'Articles' : 'Pages'),
      h('button', { class: 'primary', onclick: add }, icon('plus'), isPost ? 'New article' : 'New page')),
    found.length ? rows : h('p', { class: 'quiet' }, 'There are no articles yet.'),
    !isPost && h('p', { class: 'quiet small' }, 'This is the order of your menu. Drag the dots to change it. That changes the website at once.')));
}

// ---- Editing one page, article or the settings

let editor = null;

async function editScreen(id, part) {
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

  // Shown in the bar, and beside the name of what is open on a phone, where the bar makes room for it.
  const status = h('p', { class: 'status', role: 'status' });
  const partStatus = h('p', { class: 'status', role: 'status' });
  const message = h('div', { class: 'notes', role: 'alert' });
  const publishButton = h('button', { class: 'primary', onclick: publish }, 'Publish');
  const draw = words => {
    const pending = version !== saved || !!item.draft;
    publishButton.disabled = !pending || blocked;
    status.textContent = partStatus.textContent = words ?? (version !== saved ? 'Saving…' : pending ? 'Saved' : 'Published');
    status.classList.toggle('is-pending', pending);
  };
  const show = (title, lines = [], action) => message.replaceChildren(h('div', { class: 'message' }, h('p', {}, title),
    lines.length > 0 && h('ul', {}, lines.map(words => h('li', {}, words))), action));

  function touch() {
    version++;
    update();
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
        if (error.status !== 401) {
          draw('Not saved');
          const why = `Your last changes aren’t saved yet. ${error.message}`;
          // It tries again every few seconds. Saying the same thing each time would interrupt a screen reader.
          if (message.textContent !== why) show(why);
        }
        clearTimeout(timer);
        timer = setTimeout(save, 5000);
      }
      return false;
    }
  }
  function block(error) {
    blocked = true;
    draw('Not saved');
    show(`${error.message} Copy anything you typed here that you want to keep first.`, [], h('div', { class: 'actions' }, h('button', { onclick: () => location.reload() }, 'Reload')));
  }
  function signedOut() {
    draw(version === saved ? undefined : 'Not saved');
    show('You’ve been signed out. Sign in from a new tab, then come back here. This page will carry on saving.', [], h('div', {}, h('a', { href: '/admin/', target: '_blank' }, 'Sign in')));
  }

  async function publish() {
    publishButton.disabled = true;
    await queue(async () => {
      const shared = sharedPicture(doc);
      if (shared && !isSample(shared.id) && doc.share !== shared.id && !blocked) {
        draw('Publishing…');
        publishButton.disabled = true;
        // Without it, shared links show the picture as it is, so this never stops the page from being published.
        try { await makeShare(shared); doc.share = shared.id; version++; } catch (error) { console.error(error); }
      }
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
        draw();
        say('Published. It is on the website now.');
        if (result.unlisted) {
          show('Your article is online, but nothing on your website leads to it yet.', result.notes,
            h('div', { class: 'actions' }, h('button', { onclick: listArticles }, 'Add Articles to the menu')));
        } else if (result.notes?.length) show('Published. One more thing:', result.notes); else message.replaceChildren();
        if (!isSettings) {
          doc.slug = result.live.slug;
          redraw(searchDetails);
          redraw(moreDetails);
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

  async function versions() {
    const result = await attempt(() => api('GET', `items/${id}/history`));
    if (!result) return;
    const n = await openDialog('Earlier versions', close => h('div', { class: 'stack' }, h('h2', {}, 'Earlier versions'),
      result.versions.length ? h('ul', { class: 'lines' }, result.versions.map((entry, index) => h('li', {},
        h('span', { class: 'name' }, formatTime.format(new Date(entry.at)), index === 0 && item.live ? ' (on the website now)' : ''),
        h('button', { class: 'soft', onclick: () => close(entry.n) }, 'Use this one')))) : h('p', { class: 'quiet' }, 'Nothing has been published yet.'),
      h('div', { class: 'buttons' }, h('button', { onclick: () => close(null) }, 'Close'))), 'short');
    if (n && await ask('Go back to this version?', 'It replaces what you see here. The website changes when you publish.', 'Go back to it')) replace('/restore', { n });
  }

  // What can be opened here: { key, name, detail, icon, draw } and, for a part of the page, its block.
  const summary = {
    text: block => plain(block.md), split: block => plain(block.md), picture: block => block.caption || block.picture?.alt, quote: block => block.text,
    gallery: block => `${block.pictures.length} ${block.pictures.length === 1 ? 'picture' : 'pictures'}`, button: block => block.label,
    articles: block => block.heading, featured: block => block.heading, video: block => block.caption || block.url, preview: block => block.title || block.href,
    kept: () => 'Your website can’t show this part'
  };
  let count = 0;
  const partOf = block => ({
    key: `p${++count}`, block, name: BLOCKS[block.type] ?? 'Not shown', icon: block.type, detail: () => summary[block.type]?.(block) || 'Empty',
    picture: () => block.picture ?? block.pictures?.[0], draw: () => blockBody(block, touch, startHtml.get(block))
  });
  const startHtml = isSettings ? null : await htmlOf(doc.blocks);
  const parts = isSettings ? [] : doc.blocks.map(partOf);
  const searchDetails = {
    key: 'search', name: 'Search and address', icon: 'info', detail: () => (doc.description || 'What people see before they open it'), draw: () => {
      const start = `${location.host}/${isPost ? 'articles/' : ''}`;
      return h('div', { class: 'card stack' },
        field('Description', doc.description, value => { doc.description = value; touch(); }, { rows: 2, maxlength: 300, hint: isPost ? 'Shown in the list of articles and in search results.' : 'Shown in search results.' }),
        !fixed && field('Address', doc.slug, value => { doc.slug = value; touch(); }, {
          maxlength: 72, hint: `${start}${doc.slug || slugify(doc.title)}/${item.live ? '  Old links will still work if you change it.' : ''}`
        }),
        // The name of the site is the way back to the home page.
        !isPost && id !== 'home' && check('Show in the menu', doc.inMenu, value => { doc.inMenu = value; touch(); }));
    }
  };
  const moreDetails = {
    key: 'more', name: 'More', icon: 'more', detail: () => (fixed ? 'Earlier versions, undo your changes' : 'Earlier versions, undo, delete'), draw: () => h('div', { class: 'card actions' },
      h('button', { onclick: versions }, 'Earlier versions'),
      item.live && h('button', { onclick: async () => { if (await ask('Undo your changes?', 'This goes back to what is on the website now.', 'Undo changes')) replace('/discard'); } }, 'Undo changes'),
      !fixed && item.live && h('button', { onclick: async () => { if (await ask('Take this off the website?', 'You keep it here as a draft.', 'Take it off')) replace('/unpublish'); } }, 'Take off the website'),
      !fixed && h('button', { onclick: async () => { if (await ask(`Delete “${doc.title || 'this page'}”?`, 'This can’t be undone.', 'Delete')) replace('', {}, 'DELETE'); } }, 'Delete'))
  };
  const first = isSettings ? settingsParts(doc, touch, (await api('GET', 'items')).setup) : [
    isPost ? { key: 'about', name: 'Title, date and picture', icon: 'pictures', picture: () => doc.picture, detail: () => (doc.date ? formatDate.format(new Date(`${doc.date}T12:00`)) : 'No date'), draw: () => [
      h('div', { class: 'card stack' }, field('Title', doc.title, value => { doc.title = value; touch(); }, { maxlength: 200 }),
        field('Date', doc.date, value => { doc.date = value; touch(); }, { type: 'date' })),
      pictureField('Main picture', doc, 'picture', touch)] }
      : { key: 'about', name: 'Title and heading', icon: 'pages', detail: () => doc.heading || doc.title, draw: () => h('div', { class: 'card stack' },
        field('Title', doc.title, value => { doc.title = value; touch(); }, { maxlength: 200, hint: 'Also the name in the menu.' }),
        field('Heading', doc.heading, value => { doc.heading = value; touch(); }, { maxlength: 200, hint: 'The big words at the top of the page. Leave empty to use the title.' })) },
    searchDetails];
  const last = isSettings ? [] : [moreDetails];
  const all = () => [...first, ...parts, ...last];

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
  const preview = h('button', { onclick: async () => {
    // Open the tab first: browsers block one opened after waiting.
    const tab = open('', '_blank');
    await save();
    if (tab) tab.location = `/admin/preview/${id}`;
  } }, 'Preview');

  // On a computer the list and what is open are side by side. On a phone it is one or the other.
  const base = isSettings ? '#/settings' : `#/edit/${id}`;
  const back = isPost ? ['#/articles', 'Articles'] : ['#/pages', 'Pages'];
  const heading = h('h1', {});
  const barTitle = h('span', { class: 'bar-title', 'aria-hidden': 'true' });
  const rowOf = part => {
    part.row = row({ href: `${base}/${part.key}`, name: () => part.name, detail: part.detail, icon: isSettings ? null : part.icon, picture: part.picture, move: part.block && part.name.toLowerCase() });
    return part.row.node;
  };
  const update = () => {
    for (const part of all()) part.row.update();
    heading.textContent = barTitle.textContent = isSettings ? 'Settings' : doc.title || 'No title';
  };
  const partList = h('ul', { class: 'group parts' }, parts.map(rowOf));
  const addButton = h('button', { type: 'button', class: 'soft', 'aria-label': 'Add a part', onclick: addPart }, icon('plus'), 'Add');
  const list = h('div', { class: 'list-pane' }, h('div', { class: 'title-row' }, heading), h('ul', { class: 'group' }, first.map(rowOf)),
    !isSettings && [h('div', { class: 'group-head' }, h('h2', {}, 'Parts'), addButton), partList, h('ul', { class: 'group' }, last.map(rowOf))],
    isSettings && h('div', { class: 'site-links' }, siteLinks()));

  const partTitle = h('h2', { tabindex: '-1' });
  const partMenu = menu(iconButton('more', 'More'), () => {
    const at = parts.indexOf(current);
    return [['Move up', () => move(at, at - 1), { disabled: at === 0 }], ['Move down', () => move(at, at + 1), { disabled: at === parts.length - 1 }], ['Remove', () => remove(current)]];
  }, { side: 'end' });
  const body = h('div', { class: 'part-body' });
  const toList = () => h('a', { class: 'icon', href: base, 'aria-label': isSettings ? 'Back to Settings' : 'Back to the list of parts' }, icon('back'));
  const pane = h('section', { class: 'part-pane', 'aria-label': 'What you are editing' }, h('div', { class: 'part-head' }, !isSettings && toList(), partTitle, partStatus, partMenu), body);
  const root = h('main', { class: `editor${isSettings ? ' is-settings' : ''}` },
    h('div', { class: 'bar' }, isSettings ? toList() : h('a', { class: 'back', href: back[0], 'aria-label': back[1] }, icon('back'), h('span', {}, back[1])), barTitle, status, preview, publishButton),
    message, h('div', { class: 'work' }, list, pane));

  let current;
  let listAt = 0;     // how far down the list was, on a phone
  let isNew = false;
  function openPart(key, instead) {
    const wanted = all().find(part => part.key === key);
    const wasOpen = root.classList.contains('is-open');
    if (wanted && !wasOpen) listAt = scrollY;
    root.classList.toggle('is-open', !!wanted);
    const before = current;
    // With nothing chosen, a computer shows the first part.
    current = wanted ?? instead ?? (all().includes(current) ? current : parts[0] ?? first[0]);
    for (const part of all()) part === current ? part.row.link.setAttribute('aria-current', 'true') : part.row.link.removeAttribute('aria-current');
    if (current !== before) {
      partTitle.textContent = current.name;
      partMenu.hidden = !current.block;
      body.replaceChildren(current.body ??= h('div', { class: 'stack' }, current.draw()));
      pane.scrollTop = 0;
    }
    if (!root.isConnected) return;
    if (wanted) {
      if (!wasOpen || current !== before) scrollTo(0, 0);
      const control = isNew && current.body.querySelector('[contenteditable], input, textarea, button:not([aria-expanded])');
      (control || partTitle).focus({ preventScroll: true });
      current.row.node.scrollIntoView({ block: 'nearest' });
    } else if (wasOpen) {
      scrollTo(0, listAt);
      current.row.link.focus({ preventScroll: true });
    }
    isNew = false;
  }
  /** Draws something again, after its values changed underneath it. */
  function redraw(part) {
    if (part.body?.contains(document.activeElement)) return;
    part.body = null;
    if (part === current) body.replaceChildren(part.body = h('div', { class: 'stack' }, part.draw()));
  }

  function moved(from, to) {
    place(parts, from, to);
    place(doc.blocks, from, to);
    say(`${parts[to].name} is now part ${to + 1} of ${parts.length}`);
    touch();
  }
  function move(from, to) {
    const { node } = parts[from].row;
    if (to < from) partList.children[to].before(node); else partList.children[to].after(node);
    node.scrollIntoView({ block: 'nearest' });
    moved(from, to);
  }
  async function remove(part) {
    const { block } = part;
    const empty = !(block.was || block.md || block.text || block.picture || block.pictures?.length || block.label || block.url || block.href || block.title);
    if (!empty && !await ask(`Remove this ${part.name.toLowerCase()}?`, null, 'Remove')) return;
    const at = parts.indexOf(part);
    parts.splice(at, 1);
    doc.blocks.splice(at, 1);
    part.row.node.remove();
    history.replaceState(null, '', base);
    openPart(undefined, parts[at] ?? parts[at - 1]);
    current.row.link.focus({ preventScroll: true });
    say(`${part.name} removed`);
    touch();
  }
  async function addPart() {
    const type = await openDialog('Add a part', close => h('div', { class: 'stack' }, h('div', { class: 'title-row' }, h('h2', { tabindex: '-1', autofocus: true }, 'Add a part'), h('button', { type: 'button', class: 'soft', onclick: () => close(null) }, 'Cancel')),
      h('div', { class: 'kinds' }, Object.entries(BLOCKS).map(([key, name]) => h('button', { type: 'button', onclick: () => close(key) }, icon(key), name)))), 'sheet', addButton);
    if (!type) return;
    const block = { type, ...structuredClone(blank[type]) };
    const part = partOf(block);
    doc.blocks.push(block);
    parts.push(part);
    partList.append(rowOf(part));
    touch();
    isNew = true;
    location.hash = `${base}/${part.key}`;
  }
  if (!isSettings) sortable(partList, moved);

  editor = { id, open: openPart, flush: async () => version === saved || await save(), hash: () => (root.classList.contains('is-open') ? `${base}/${current.key}` : base), signedOut };
  update();
  openPart(part);
  document.title = `${isSettings ? 'Settings' : doc.title || 'No title'} – Edit your website`;
  if (isSettings) { siteName = item.live?.name ?? doc.name; screen('settings', root); } else app.replaceChildren(root);
  draw();
}

// ---- The parts of a page

/** The words of every text box, as HTML. All in one request, because opening each part would need its own. */
async function htmlOf(blocks) {
  const texts = blocks.filter(block => 'md' in block);
  const { html } = texts.length ? await api('POST', 'markdown', { texts: texts.map(block => block.md) }) : { html: [] };
  return new Map(texts.map((block, index) => [block, html[index]]));
}
/** The first line, without its Markdown signs. */
const plain = md => (md ?? '').split('\n').find(line => line.trim())?.replace(/^\s*(#+|[-*]|\d+\.)\s+/, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`\\]/g, '').slice(0, 120);

const blank = {
  text: { md: '' }, picture: { picture: null, caption: '', size: 'text' }, split: { picture: null, side: 'right', tint: false, md: '' },
  gallery: { pictures: [], caption: '' }, quote: { text: '', by: '', size: 'large' }, button: { label: '', href: '' }, articles: { heading: 'Latest articles', list: '' },
  featured: { heading: 'Featured', post: '' }, video: { url: '', picture: null, caption: '' }, preview: { href: '', title: '', description: '', picture: null }
};

/** The boxes for one part of a page. `html` is what its words start as. */
function blockBody(block, touch, html = '') {
  const set = key => value => { block[key] = value; touch(); };
  const card = (...content) => h('div', { class: 'card stack' }, content);
  switch (block.type) {
    case 'kept': return card(h('p', {}, `This is a “${block.was.type}” part. Your website can’t show it, because the change that added it is no longer in the code. What you wrote is safe here. To bring it back, ask your AI agent to add that change again.`));
    case 'text': return words(html, set('md'));
    case 'split': return [pictureField(null, block, 'picture', touch,
      choices('Picture goes on the', { left: 'Left', right: 'Right' }, block.side, set('side')),
      check('On a tinted band', block.tint, set('tint'))), words(html, set('md'))];
    case 'picture': return pictureField(null, block, 'picture', touch, field('Caption', block.caption, set('caption'), { maxlength: 300 }),
      choices('Width', { text: 'In line with text', wide: 'Full width' }, block.size, set('size')));
    case 'gallery': return card(galleryField(block, touch), field('Caption', block.caption, set('caption'), { maxlength: 300 }));
    case 'quote': return card(field('Quote', block.text, set('text'), { rows: 3, maxlength: 2000 }), field('Who said it', block.by, set('by'), { maxlength: 300 }),
      choices('Size', { large: 'Large', small: 'Small' }, block.size, set('size')));
    case 'button': return card(field('Words on the button', block.label, set('label'), { maxlength: 80 }),
      field('Where it goes', block.href, set('href'), { maxlength: 2000, inputmode: 'url', autocapitalize: 'off', hint: 'A web address, an email address, or a page here such as /contact/' }));
    case 'articles': return card(field('Heading', block.heading, set('heading'), { maxlength: 300, hint: 'Shows your newest articles. It updates by itself. A second list on the same page carries on where the first stops.' }),
      choices('Show', { '': 'As in Settings', titles: 'Titles only' }, block.list, set('list')));
    case 'featured': return card(field('Heading', block.heading, set('heading'), { maxlength: 300 }), articleField(block, touch));
    case 'video': {
      const note = h('p', { class: 'hint small', role: 'status' });
      const look = () => { note.textContent = !block.url || videoId(block.url) ? '' : 'That isn’t the address of a YouTube video. Open the video, select Share, and copy the address.'; };
      look();
      return [card(field('YouTube address', block.url, value => { set('url')(value); look(); }, { maxlength: 2000, inputmode: 'url', autocapitalize: 'off', hint: 'Such as https://youtu.be/ and the letters after it. Nothing loads from YouTube until someone presses play.' }), note,
        field('Caption', block.caption, set('caption'), { maxlength: 300 })), pictureField('Picture shown before it plays', block, 'picture', touch)];
    }
    case 'preview': return [card(field('Where it goes', block.href, set('href'), { maxlength: 2000, inputmode: 'url', autocapitalize: 'off', hint: 'A web address, or a page here such as /contact/. For one of your articles you can leave the rest empty.' }),
      field('Title', block.title, set('title'), { maxlength: 200 }), field('Description', block.description, set('description'), { maxlength: 300 })), pictureField('Picture', block, 'picture', touch)];
  }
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
      h('ul', { class: 'lines' }, [{ id: '', title: 'Always the newest' }, ...live].map(item => h('li', {}, h('span', { class: 'name' }, item.title),
        h('button', { class: 'soft', 'aria-label': `Use ${item.title}`, onclick: () => close({ id: item.id }) }, 'Use this one')))),
      h('div', { class: 'buttons' }, h('button', { onclick: () => close(null) }, 'Cancel'))), 'short');
    if (picked) { block.post = picked.id; draw(); touch(); }
  };
  return h('div', { class: 'chosen' }, h('div', {}, h('span', { class: 'label' }, 'Article'), shown), h('button', { type: 'button', onclick: choose }, 'Choose an article'));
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
    screen('', h('main', { class: 'page' }, h('div', { class: 'stack' }, h('h1', {}, 'The setup is finished'),
      h('p', {}, 'You have changed something on this site, so going through it again would replace your words. Change your pages and settings instead.'),
      h('div', {}, h('a', { class: 'plain', href: '#/pages' }, 'Open Pages')))));
    return;
  }

  const frame = h('iframe', { title: 'Preview of your website', inert: true, tabindex: '-1' });
  const paper = h('div', { class: 'paper', role: 'img', 'aria-label': 'Preview of your website' }, frame);
  // A computer shows the website at the size of a computer, made smaller. A phone shows it as a phone does.
  const small = matchMedia('(max-width: 899px)');
  const fit = () => {
    if (!paper.clientWidth) return;
    const wide = small.matches ? paper.clientWidth : 1200;
    const scale = paper.clientWidth / wide;
    // Measured from a small frame, because the page is always at least as tall as its window.
    frame.style.width = `${wide}px`;
    frame.style.height = '600px';
    const height = frame.contentDocument?.body?.scrollHeight ?? 600;
    frame.style.cssText = `width: ${wide}px; height: ${height}px; transform: scale(${scale})`;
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
    { title: 'Your home page', draw: () => [sketches('How it starts', OPENINGS, answers.opening, set('opening')),
      pick('What comes next', Object.fromEntries(Object.entries(HOME).filter(([key]) => answers.pages.includes('articles') || !['featured', 'latest'].includes(key))), answers.home, set('home'), true, 'pairs')] },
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
  const meter = h('div', { class: 'meter', 'aria-hidden': 'true' });
  const see = on => { setupMain.classList.toggle('is-seeing', on); if (on) fit(); scrollTo(0, 0); (on ? hide : seeIt).focus(); };
  const seeIt = h('button', { type: 'button', class: 'see', onclick: () => see(true) }, 'See it');
  const hide = h('button', { type: 'button', class: 'icon', 'aria-label': 'Back to the questions', onclick: () => see(false) }, icon('back'));
  const back = h('button', { type: 'button', onclick: () => go(-1) }, 'Back');
  const next = h('button', { class: 'primary' });
  const skipButton = h('button', { type: 'button', class: 'soft', onclick: () => skip() });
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
    meter.replaceChildren(...list.map((item, index) => h('span', { class: index <= at && 'is-done' })));
    questions.replaceChildren(...steps[step].draw());
    problem.textContent = '';
    back.hidden = at === 0;
    const isLast = at === list.length - 1;
    next.textContent = isLast ? 'Create my website' : 'Next';
    // The last button is long, and a phone has no room for more words beside it.
    skipButton.textContent = setup === 'again' ? 'Cancel' : isLast ? 'Skip' : 'Skip the setup';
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
  const setupMain = h('main', { class: 'setup' },
    h('form', { onsubmit: event => {
      event.preventDefault();
      if (answers.email.trim() && !cleanAnswers(answers).email) {
        problem.textContent = 'Check the email address, or leave it empty.';
        questions.querySelector('[type=email]')?.focus();
        return;
      }
      if (next.textContent === 'Next') go(1); else finish(); } },
      h('div', { class: 'questions' }, meter, h('div', { class: 'title-row' }, h('div', {}, count, title), seeIt), questions, problem),
      h('div', { class: 'setup-bar' }, skipButton, back, next)),
    h('div', { class: 'preview-pane' }, h('div', { class: 'part-head' }, hide, h('h2', {}, 'Your website so far')), paper));
  app.replaceChildren(setupMain);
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
  const lists = [['UL', 'insertUnorderedList'], ['OL', 'insertOrderedList']];
  /** Turns the line the cursor is on into an ordinary paragraph. */
  const plainLine = () => {
    for (const [tag, command] of lists) if (inside(tag)) document.execCommand(command);
    if (inside('H2') || inside('H3')) document.execCommand('formatBlock', false, 'P');
  };
  /** Selecting a whole line also takes in the start of the next, so typing would join the two. Leave the next one out. */
  const keepNextLine = () => {
    const selection = getSelection();
    if (!selection.rangeCount || selection.isCollapsed) return;
    const range = selection.getRangeAt(0);
    const all = [...box.querySelectorAll('p, h2, h3, li')];
    const at = all.findLastIndex(line => line.contains(range.endContainer));
    if (at < 1 || all[at].contains(range.startContainer)) return;
    const before = document.createRange();
    before.setStart(all[at], 0);
    before.setEnd(range.endContainer, range.endOffset);
    if (before.toString()) return;
    range.setEnd(all[at - 1], all[at - 1].childNodes.length);
    selection.removeAllRanges();
    selection.addRange(range);
  };

  const kinds = [['Paragraph', () => !inside('H2') && !inside('H3'), () => { box.focus(); plainLine(); changed(); mark(); }],
    ['Heading', () => !!inside('H2'), () => run('formatBlock', 'H2')], ['Small heading', () => !!inside('H3'), () => run('formatBlock', 'H3')]];
  const kindName = h('span', {}, 'Paragraph');
  const kind = menu(h('button', { type: 'button', class: 'soft kind' }, h('span', { class: 'sr' }, 'Kind of line: '), kindName, icon('down')),
    () => kinds.map(([label, on, act]) => [label, act, { current: on() }]), { keepFocus: true });
  const buttons = [
    ['bold', 'Bold', () => !!(inside('B') || inside('STRONG')), () => run('bold')],
    ['italic', 'Italic', () => !!(inside('I') || inside('EM')), () => run('italic')],
    ['link', 'Link', () => !!inside('A'), addLink],
    ['list', 'List', () => !!inside('UL'), () => run('insertUnorderedList')],
    ['numbers', 'Numbered list', () => !!inside('OL'), () => run('insertOrderedList')]
  ].map(([drawing, label, on, act]) => {
    // Keep the selection in the box when the button is pressed.
    const button = iconButton(drawing, label, act, { 'aria-pressed': 'false', onmousedown: event => event.preventDefault() });
    button.update = () => button.setAttribute('aria-pressed', String(on()));
    return button;
  });
  const mark = () => { buttons.forEach(button => button.update()); kindName.textContent = kinds.find(([, on]) => on())[0]; };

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
  box.addEventListener('mouseup', event => { if (event.detail > 2) keepNextLine(); });
  box.addEventListener('input', event => {
    // Deleting everything can leave an empty heading or list behind, which would catch the next words.
    if (event.inputType?.startsWith('delete') && !box.textContent.trim()) plainLine();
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
    if (!oneLine) {
      // Paragraphs put inside a heading or a list would become part of it, so give them a line of their own.
      if (!getSelection().isCollapsed) document.execCommand('delete');
      const line = inside('H2') ?? inside('H3') ?? inside('LI');
      if (line) {
        if (line.textContent.trim()) {
          getSelection().selectAllChildren(line);
          getSelection().collapseToEnd();
          document.execCommand('insertParagraph');
        }
        plainLine();
      }
    }
    // Part of a sentence can start or end with a space.
    const [before, after] = [/^\s/, /\s$/].map(space => (space.test(markdown) ? ' ' : ''));
    document.execCommand('insertHTML', false, oneLine ? before + oneLine[1] + after : result.html[0]);
    changed();
  });
  return h('div', { class: 'words' }, h('div', { class: 'tools', role: 'group', 'aria-label': 'Formatting' }, kind, buttons), box);
}

// ---- Pictures

const canvasBlob = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));

const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(byte => byte.toString(16).padStart(2, '0')).join('');

/** Resizes a picture in the browser, then uploads it at two sizes. This also removes the photo's location. */
async function upload(file) {
  const fail = why => new Error(`“${file.name}” ${why}`);
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch {
    throw fail(/hei[cf]$/i.test(file.name) ? 'is an iPhone photo this browser can’t read. Save it as a JPEG, or add it from your phone.' : 'isn’t a picture this browser can read. Try a JPEG or PNG.');
  }
  const id = newId();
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

/** A square copy of a picture, for the icon. It is a PNG, because Google and phones don't all take the other kinds. */
async function squareIcon(picture) {
  const response = await fetch(pictureUrl(picture.id));
  if (!response.ok) throw new Error('That picture couldn’t be read. Try another one.');
  const bitmap = await createImageBitmap(await response.blob());
  const side = Math.min(bitmap.width, bitmap.height);
  const id = newId();
  for (const [size, wide] of [['large', 512], ['small', 192]]) {
    const canvas = h('canvas', { width: wide, height: wide });
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    // An iPhone shows see-through parts as black.
    context.fillStyle = '#fff';
    context.fillRect(0, 0, wide, wide);
    context.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, wide, wide);
    await api('PUT', `pictures/${id}/${size}`, await canvasBlob(canvas, 'image/png'));
  }
  bitmap.close();
  return api('POST', `pictures/${id}`, { w: 512, h: 512, name: 'Icon', alt: '' });
}

/**
 * A copy of a picture in the shape and format that messages and social media show. It is a JPEG, because not all of them
 * take WebP. A picture that is nearly square or tall is kept whole on the website's background, so no heads are cut off.
 */
async function makeShare({ id }) {
  const response = await fetch(pictureUrl(id));
  if (!response.ok) throw new Error('The picture couldn’t be read.');
  const [bitmap, { live }] = await Promise.all([response.blob().then(createImageBitmap), api('GET', 'items/settings')]);
  const [w, tall] = [1200, 630];
  const canvas = h('canvas', { width: w, height: tall });
  const context = canvas.getContext('2d');
  context.imageSmoothingQuality = 'high';
  context.fillStyle = live.colours?.background ?? '#fff';
  context.fillRect(0, 0, w, tall);
  const fit = bitmap.width / bitmap.height >= 1.3 ? Math.max : Math.min;
  const scale = fit(w / bitmap.width, tall / bitmap.height);
  const [across, down] = [bitmap.width * scale, bitmap.height * scale];
  context.drawImage(bitmap, (w - across) / 2, (tall - down) / 2, across, down);
  bitmap.close();
  let blob;
  // WhatsApp is said to leave out pictures much over 300 KB.
  for (const quality of [0.85, 0.7, 0.55]) {
    blob = await canvasBlob(canvas, 'image/jpeg', quality);
    if (blob.size <= 300_000) break;
  }
  await api('PUT', `pictures/${id}/share`, blob);
}

/** What is worth a look before search engines are let in, with links to each page. */
function searchReview(doc) {
  const box = h('div', { class: 'card stack', role: 'status' }, h('p', { class: 'quiet' }, 'Checking your pages…'));
  const list = (title, hint, found) => found.length > 0 && h('div', {}, h('h3', {}, title), hint && h('p', { class: 'hint small' }, hint),
    h('ul', { class: 'lines' }, found.map(({ href, title }) => h('li', {}, h('a', { href }, title)))));
  const pages = found => found.map(({ id, title }) => ({ href: `#/edit/${id}`, title }));
  api('GET', 'export').then(({ items }) => {
    const found = review(items, doc);
    const parts = [
      list('Still has sample words or pictures', '', [...(found.name ? [{ href: '#/settings/name', title: 'The description of your site' }] : []), ...pages(found.samples)]),
      list('Has a picture with no description', 'People who can’t see it hear the description, and search engines read it. Leave it empty if the picture is only decoration.', pages(found.pictures)),
      list('No description for search results', 'Google shows words from the page instead, which is often fine. To write your own, open the page, then Search and address.', pages(found.descriptions))
    ].filter(Boolean);
    box.replaceChildren(...(parts.length ? [h('h2', {}, 'Worth a look first'), ...parts] : [h('p', {}, 'Your published pages look ready for search engines.')]));
  }).catch(() => box.remove());
  return box;
}

/** The website's icon: its first letter, or a picture. */
function iconField(doc, touch) {
  const area = h('div', { class: 'card stack' });
  const status = h('p', { class: 'quiet small', role: 'status' });
  const draw = () => {
    const choose = async () => {
      const [picked] = await choosePictures(false);
      if (!picked) return;
      status.textContent = 'Making the icon…';
      const made = await attempt(() => squareIcon(picked));
      status.textContent = '';
      if (!made) return;
      doc.icon = { id: made.id, w: made.w, h: made.h, alt: '' };
      draw();
      area.querySelector('button').focus();
      touch();
    };
    area.replaceChildren(h('p', {}, 'The small picture in a browser tab, in Google’s results and on a phone’s home screen.'),
      doc.icon ? h('img', { class: 'site-icon', src: pictureUrl(doc.icon.id, 'small'), width: 96, height: 96, alt: 'Your icon' })
        : h('p', { class: 'quiet' }, 'It is the first letter of your site’s name, in the colour of your contact band.'),
      h('div', { class: 'actions' }, h('button', { type: 'button', onclick: choose }, doc.icon ? 'Change picture' : 'Use a picture'),
        doc.icon && h('button', { type: 'button', onclick: () => { doc.icon = null; draw(); area.querySelector('button').focus(); touch(); } }, 'Use the letter')),
      h('p', { class: 'hint small' }, 'A simple picture works best. The middle of it is cut to a square. Browsers can take a day to show a new one, and Google longer.'), status);
  };
  draw();
  return area;
}

/** Which address visitors see, when the website has its own and the one from Cloudflare. */
function addressField(doc, touch) {
  const area = h('div', { class: 'card stack' });
  const here = location.hostname;
  const own = !/(^|\.)(workers\.dev|localhost)$|^[\d.]+$|^\[/.test(here);
  const draw = () => {
    const set = value => { doc.address = value; draw(); (area.querySelector('input') ?? area.querySelector('button'))?.focus(); touch(); };
    area.replaceChildren(...[
      h('p', {}, doc.address ? `Your main address is ${doc.address}. Visitors who use another one are sent there, and search engines list only that one.`
        : own ? 'Your website may answer at more than one address. Choose this one, so search engines don’t see two copies.'
          : 'Your website uses the free address from Cloudflare. If you buy your own, connect it in Cloudflare, open the editing page there and come back to this setting.'),
      own && check(`Make ${here} the main address`, doc.address === here, on => set(on ? here : '')),
      doc.address && doc.address !== here && h('div', {}, h('button', { type: 'button', onclick: () => set('') }, `Stop using ${doc.address}`)),
      (doc.address || own) && h('p', { class: 'hint small' }, 'If you ever stop paying for that address, turn this off first. The editing page always opens at the workers.dev address too.')
    ].filter(Boolean));
  };
  draw();
  return area;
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

/** Adds pictures from this device. `target` also takes pictures dropped on it. */
function uploader(onadd, multiple, target) {
  const status = h('p', { class: 'quiet small', role: 'status' });
  const take = async files => { if (files.length) { const done = await uploadAll(multiple ? files : [files[0]], status); if (done.length) onadd(done); } };
  const input = h('input', { type: 'file', accept: 'image/*', multiple, hidden: true, onchange: async () => { const files = [...input.files]; input.value = ''; await take(files); } });
  const button = h('button', { type: 'button', class: 'primary', onclick: () => input.click() }, icon('plus'), multiple ? 'Add pictures' : 'Add a picture');
  target.addEventListener('dragover', event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); target.classList.add('over'); } });
  target.addEventListener('dragleave', event => { if (!target.contains(event.relatedTarget)) target.classList.remove('over'); });
  target.addEventListener('drop', event => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    target.classList.remove('over');
    take(event.dataTransfer.files);
  });
  return { button, rest: [status, input] };
}

/** Choose from the pictures already here, or add new ones. Resolves with a list. */
async function choosePictures(multiple) {
  const result = await attempt(() => api('GET', 'pictures'));
  if (!result) return [];
  const chosen = await openDialog('Choose a picture', close => {
    const box = h('div', { class: 'stack' });
    const { button, rest } = uploader(close, multiple, box);
    box.append(h('div', { class: 'title-row' }, h('h2', {}, 'Choose a picture'), button), h('div', {}, rest));
    if (result.pictures.length) box.append(h('ul', { class: 'pictures' }, result.pictures.map(picture => h('li', {}, pictureButton(picture, () => close([picture]))))));
    box.append(h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: () => close(null) }, 'Cancel')));
    return box;
  });
  return (chosen ?? []).map(({ id, w, h, alt }) => ({ id, w, h, alt }));
}
const pictureButton = (picture, onclick) => h('button', { type: 'button', class: 'choose', 'aria-label': picture.alt || picture.name, onclick },
  h('img', { src: pictureUrl(picture.id, 'small'), alt: '', loading: 'lazy' }));

const ALT_HINT = 'For people who can’t see the picture. Leave empty if it is only decoration.';
/** A picture with its description. `more` are other boxes about it, which go beside the picture on a computer. */
function pictureField(label, target, key, touch, ...more) {
  const area = h('div', { class: 'card picture-field' });
  const draw = () => {
    const picture = target[key];
    const choose = async () => {
      const [picked] = await choosePictures(false);
      if (!picked) return;
      target[key] = picked;
      draw();
      area.querySelector('input')?.focus();
      touch();
    };
    area.replaceChildren(h('div', { class: 'stack' }, h('div', {}, label && h('span', { class: 'label' }, label),
      picture ? h('img', { class: 'thumb', src: pictureUrl(picture.id, 'small'), width: picture.w, height: picture.h, alt: picture.alt }) : h('div', { class: 'no-picture' }, icon('pictures'))),
    h('div', { class: 'actions fill' }, h('button', { type: 'button', onclick: choose }, picture ? 'Change picture' : 'Choose a picture'),
      picture && h('button', { type: 'button', onclick: () => { target[key] = null; draw(); area.querySelector('button').focus(); touch(); } }, 'Remove picture'))),
    ...[picture || more.length ? h('div', { class: 'stack' }, picture && field('What the picture shows', picture.alt, value => { picture.alt = value; touch(); }, { maxlength: 300, hint: ALT_HINT }), more) : ''].filter(Boolean));
  };
  draw();
  return area;
}

function galleryField(block, touch) {
  const area = h('div', { class: 'stack' });
  const draw = () => {
    const list = h('ul', { class: 'pictures' }, block.pictures.map(picture => h('li', {}, h('div', { class: 'gallery-item' },
      h('img', { src: pictureUrl(picture.id, 'small'), alt: picture.alt }), grip(picture.alt || 'picture'),
      field('What it shows', picture.alt, value => { picture.alt = value; touch(); }, { maxlength: 300 }),
      h('button', { type: 'button', onclick: () => { block.pictures.splice(block.pictures.indexOf(picture), 1); draw(); area.querySelector('button')?.focus(); touch(); } }, 'Remove')))));
    sortable(list, (from, to) => { place(block.pictures, from, to); say(`Picture ${to + 1} of ${block.pictures.length}`); touch(); });
    area.replaceChildren(...[block.pictures.length > 0 && list, h('div', {}, h('button', { type: 'button', onclick: async () => {
      const picked = await choosePictures(true);
      if (!picked.length) return;
      const room = MAX_GALLERY - block.pictures.length;
      block.pictures.push(...picked.slice(0, room));
      draw();
      touch();
      if (picked.length > room) await tell('This gallery is full', `A gallery can have ${MAX_GALLERY} pictures. Put the rest in a second gallery.`);
    } }, icon('plus'), 'Add pictures'))].filter(Boolean));
  };
  draw();
  return area;
}

async function pictureScreen() {
  const [{ pictures }, { name }] = await Promise.all([api('GET', 'pictures'), api('GET', 'items')]);
  siteName = name;
  const grid = h('ul', { class: 'pictures' });
  const empty = h('p', { class: 'quiet' }, 'There are no pictures yet.');
  const draw = () => {
    empty.hidden = pictures.length > 0;
    grid.replaceChildren(...pictures.map(picture => h('li', {}, pictureButton(picture, () => edit(picture)))));
  };
  async function edit(picture) {
    let { alt } = picture;
    const answer = await openDialog('Picture', close => h('form', { onsubmit: event => { event.preventDefault(); close('save'); } }, h('h2', {}, 'Picture'),
      h('img', { class: 'thumb', src: pictureUrl(picture.id, 'small'), width: picture.w, height: picture.h, alt: picture.alt || picture.name }),
      field('What it shows', alt, value => { alt = value; }, { maxlength: 300, hint: 'Used the next time you add this picture to a page.' }),
      h('div', { class: 'buttons' }, h('button', { type: 'button', class: 'first', onclick: () => close('delete') }, 'Delete'),
        h('button', { type: 'button', onclick: () => close(null) }, 'Cancel'), h('button', { class: 'primary' }, 'Save'))), 'short');
    if (answer === 'save' && alt !== picture.alt) {
      if (await attempt(() => api('POST', `pictures/${picture.id}`, { ...picture, alt }))) picture.alt = alt;
      draw();
    }
    if (answer !== 'delete' || !await ask('Delete this picture?', 'This can’t be undone. Earlier versions of a page that show it will have a gap. Someone who has its address may still see it for up to an hour.', 'Delete')) return;
    if (await attempt(() => api('DELETE', `pictures/${picture.id}`, {}))) { pictures.splice(pictures.indexOf(picture), 1); draw(); }
  }
  draw();
  document.title = 'Pictures – Edit your website';
  const main = h('main', { class: 'page' });
  const { button, rest } = uploader(added => { pictures.unshift(...added.reverse()); draw(); }, true, main);
  main.append(h('div', { class: 'title-row' }, h('h1', {}, 'Pictures'), button), ...rest, empty, grid);
  screen('pictures', main);
}

// ---- Settings

/** The groups of settings, each opened from the list. */
function settingsParts(doc, touch, setup) {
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
    }), own ? h('div', { class: 'own-colours' }, pickers) : h('div', {}, h('button', { onclick: () => { own = true; drawColours(); colours.querySelector('input[type=color]').focus(); } }, 'Choose your own colours')));
    checkColours();
  };
  drawColours();

  const links = h('div', { class: 'stack' });
  const drawLinks = () => {
    const list = h('ul', { class: 'group' }, doc.links.map(item => h('li', {}, h('div', { class: 'pair' }, grip(item.label || 'link'),
      field('Name', item.label, value => { item.label = value; touch(); }, { maxlength: 80 }),
      field('Web address', item.href, value => { item.href = value; touch(); }, { maxlength: 2000, inputmode: 'url', autocapitalize: 'off' }),
      iconButton('remove', `Remove ${item.label || 'link'}`, () => { doc.links.splice(doc.links.indexOf(item), 1); drawLinks(); links.querySelector('button').focus(); touch(); })))));
    sortable(list, (from, to) => { place(doc.links, from, to); say(`Link ${to + 1} of ${doc.links.length}`); touch(); });
    links.replaceChildren(h('div', { class: 'group-head' }, h('h3', {}, 'Links'), h('button', { type: 'button', class: 'soft', 'aria-label': 'Add a link', disabled: doc.links.length >= 12, onclick: () => {
      doc.links.push({ label: '', href: '' });
      drawLinks();
      links.querySelector('li:last-child input').focus();
      touch();
    } }, icon('plus'), 'Add')), ...(doc.links.length ? [list] : []));
  };
  drawLinks();

  const card = (...content) => h('div', { class: 'card stack' }, content);
  const palette = () => Object.values(PALETTES).find(option => same(option.colours))?.name ?? 'Your own colours';
  return [
    { key: 'name', name: 'Name and description', detail: () => doc.name, draw: () => card(field('Name of your site', doc.name, set('name'), { maxlength: 120 }),
      field('Description', doc.description, set('description'), { rows: 2, maxlength: 300, hint: 'One sentence for search results. If it is short, it is also in the title of your home page.' }),
      choices('The name belongs to', { person: 'A person', business: 'A business or group' }, doc.who, set('who')),
      h('p', { class: 'hint small' }, 'Search engines are told who writes your articles.')) },
    { key: 'language', name: 'Language', detail: () => LANGUAGES[doc.language], draw: () => card(choose('The language you write in', LANGUAGES, doc.language, set('language'),
      'Tells search engines and screen readers. It also changes the dates and the few words the website adds itself, such as “Contact”. It doesn’t translate your own words or the names of your pages.')) },
    { key: 'search', name: 'Search engines', detail: () => (doc.searchable ? 'Your site can be listed' : 'Not listed'), draw: () => [card(check('Let Google and other search engines show this site', doc.searchable, set('searchable')),
      field('Code from Google', doc.google, set('google'), { maxlength: 1000, autocapitalize: 'off', spellcheck: false,
        hint: 'Optional. Google Search Console asks you to prove the website is yours. Choose HTML tag there, copy the whole tag, paste it here and publish.' })), searchReview(doc)] },
    { key: 'address', name: 'Web address', detail: () => doc.address || 'Any address that works', draw: () => addressField(doc, touch) },
    { key: 'bottom', name: 'Bottom of every page', detail: () => 'Email, phone, links', draw: () => [card(h('div', { class: 'two' }, field('Email', doc.email, set('email'), { type: 'email', maxlength: 200 }),
      field('Phone', doc.phone, set('phone'), { type: 'tel', maxlength: 40 })), field('Small print', doc.footer, set('footer'), { maxlength: 300, hint: 'Such as a professional registration.' })), links] },
    { key: 'layout', name: 'Layout', detail: () => LAYOUTS[doc.layout]?.name, draw: () => card(setup && h('p', {}, 'You haven’t changed any of the sample words yet, so you can still ', h('a', { href: '#/setup' }, 'go through the setup'), '.'),
      pick('How pages are laid out', LAYOUTS, doc.layout, set('layout')), pick('How articles are listed', LISTS, doc.list, set('list'))) },
    { key: 'look', name: 'Colours and typeface', detail: () => `${palette()}, ${FONTS[doc.font]}`, draw: () => card(colours, warning,
      pick('Typeface', Object.fromEntries(Object.entries(FONTS).map(([key, name]) => [key, { name }])), doc.font, set('font'))) },
    { key: 'icon', name: 'Icon', detail: () => (doc.icon ? 'Your picture' : 'First letter of the name'), draw: () => iconField(doc, touch) },
    { key: 'sharing', name: 'Sharing picture', detail: () => (doc.picture ? 'Chosen' : 'None chosen'), draw: () => pictureField('Picture shown when someone shares your home page, or a page with no picture', doc, 'picture', touch) },
    { key: 'backup', name: 'Backup', detail: () => 'Download or restore', draw: () => card(h('p', {}, 'Your words and pictures are kept in your Cloudflare account. Download a copy now and then.'), backup()) }
  ];
}

function saveFile(blob, name) {
  const url = URL.createObjectURL(blob);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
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
    const shared = new Set(content.items.flatMap(item => [item.live?.share, item.draft?.share]));
    for (const [index, picture] of pictures.entries()) {
      status.textContent = `Copying picture ${index + 1} of ${pictures.length}…`;
      const files = {};
      for (const size of ['large', 'small', ...(shared.has(picture.id) ? ['share'] : [])]) {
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
