// The shape of the site's content. Shared by the Worker (src/) and the editing page.
// Every document that is saved goes through clean(), so nothing else needs to check types.

export const BLOCKS = {
  text: 'Text',
  picture: 'Picture',
  split: 'Picture and text',
  gallery: 'Gallery',
  quote: 'Quote',
  button: 'Button',
  articles: 'Latest articles',
  featured: 'Featured article',
  video: 'Video',
  preview: 'Link preview'
};

/** The site sends Geist and Inter itself. The rest are on each visitor's device already. */
export const FONTS = { geist: 'Geist', inter: 'Inter', system: 'The one on each visitor’s device', humanist: 'Warm', rounded: 'Rounded' };
/** The first one is what a site uses until its owner chooses. src/words.js has the words the site adds itself in each. */
export const LANGUAGES = {
  en: 'English', 'en-US': 'English, with American dates', cs: 'Čeština', da: 'Dansk', de: 'Deutsch', el: 'Ελληνικά', es: 'Español', fr: 'Français',
  it: 'Italiano', hu: 'Magyar', nl: 'Nederlands', nb: 'Norsk', pl: 'Polski', 'pt-BR': 'Português (Brasil)', 'pt-PT': 'Português (Portugal)',
  ro: 'Română', fi: 'Suomi', sv: 'Svenska', tr: 'Türkçe', uk: 'Українська'
};
export const LAYOUTS = {
  columns: { name: 'Columns', hint: 'Names of sections on the left, the rest beside them. Suits most websites.' },
  journal: { name: 'Journal', hint: 'Your newest article is large, with the others in a dated list.' },
  side: { name: 'Sidebar', hint: 'Your name, a line about you and the menu stay on the left. On a phone they go on top.' }
};
const COLOURS = { background: '#ffffff', text: '#18201c', link: '#1f5b45', accent: '#1f5b45' };

export const MAX_GALLERY = 60;

// These pages always exist, at a fixed address.
export const FIXED = { home: '', articles: 'articles' };
const RESERVED = ['admin', 'api', 'assets', 'pictures', 'articles', 'cdn-cgi'];

// Invisible control characters, sometimes pasted from other programs, would break the feed.
const text = (value, max) => (typeof value === 'string' ? value : '').replace(/\r\n?/g, '\n')
  .replace(/[\0-\x08\v\f\x0e-\x1f\x7f\ufffe\uffff]/g, '').slice(0, max);
const line = (value, max = 300) => text(value, max).replace(/\s+/g, ' ').trim();
const list = (value, max) => (Array.isArray(value) ? value : []).slice(0, max);
const oneOf = (value, options) => (options.includes(value) ? value : options[0]);

// Letters that are not a plain letter with an accent.
const LETTERS = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };

export function slugify(value) {
  return line(value).toLowerCase().replace(/[ßæœøłđðþı]/g, letter => LETTERS[letter]).normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase()
    .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    .slice(0, 72).replace(/-$/, '');
}

/** An address the page's own slug can use: not empty, and not one the site needs. */
export function pageSlug(kind, value) {
  const slug = slugify(value) || kind;
  return kind === 'page' && RESERVED.includes(slug) ? `${slug}-page` : slug;
}

/** A safe link: web, email, phone, or a page on this site. Adds what people leave out. Null if it can't be one. */
export function link(value) {
  const href = line(value, 2000);
  if (!href || /[\s\\]/.test(href)) return null;
  if (/^(https?:\/\/[^/]|mailto:[^@]+@|tel:\+?[\d-]+$)/i.test(href)) return href;
  if (/^(\/(?!\/)|#)/.test(href)) return href;
  if (/^[a-z][a-z\d+.-]*:/i.test(href)) return null;
  if (/^[^@/]+@[^@/]+\.[^@/]+$/.test(href)) return `mailto:${href}`;
  if (/^[a-z\d-]+(\.[a-z\d-]+)+([/?#].*)?$/i.test(href)) return `https://${href}`;
  return null;
}

// The first one is a drawing that sites made by an earlier version still use.
const SAMPLES = ['sample', 'sample-hands', 'sample-path', 'sample-planting', 'sample-terrace', 'sample-pot', 'sample-bulb'];
export const isSample = id => SAMPLES.includes(id);
export const isPictureId = id => isSample(id) || /^[0-9a-f]{32}$/.test(id);

/** The id of a YouTube video, from any of the addresses YouTube gives people. Null if it isn't one. */
export const videoId = value => /^(?:https?:\/\/)?(?:(?:www\.|m\.)?youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/i.exec(line(value, 2000))?.[1] ?? null;

function picture(value) {
  if (!value || !isPictureId(value.id)) return null;
  const side = n => Math.min(Math.max(Math.round(Number(n)) || 1, 1), 10000);
  return { id: value.id, w: side(value.w), h: side(value.h), alt: line(value.alt) };
}

function block(value) {
  switch (value?.type) {
    case 'text': return { type: 'text', md: text(value.md, 100000) };
    case 'picture': return {
      type: 'picture', picture: picture(value.picture), caption: line(value.caption),
      size: oneOf(value.size, ['text', 'wide'])
    };
    case 'split': return {
      type: 'split', picture: picture(value.picture), md: text(value.md, 100000),
      side: oneOf(value.side, ['left', 'right']), tint: value.tint === true
    };
    case 'gallery': return { type: 'gallery', pictures: list(value.pictures, MAX_GALLERY).map(picture).filter(Boolean), caption: line(value.caption) };
    case 'quote': return { type: 'quote', text: text(value.text, 2000), by: line(value.by), size: oneOf(value.size, ['large', 'small']) };
    case 'button': return { type: 'button', label: line(value.label, 80), href: line(value.href, 2000) };
    case 'articles': return { type: 'articles', heading: line(value.heading), list: oneOf(value.list, ['', 'titles']) };
    case 'featured': return { type: 'featured', heading: line(value.heading), post: /^[\w-]{1,64}$/.test(value.post) ? value.post : '' };
    case 'video': return { type: 'video', url: line(value.url, 2000), picture: picture(value.picture), caption: line(value.caption) };
    case 'preview': return {
      type: 'preview', href: line(value.href, 2000), title: line(value.title, 200), description: line(value.description), picture: picture(value.picture)
    };
    default: return kept(value);
  }
}

/**
 * A part this version doesn't know, such as one an agent added before an update or a revert. It is never shown,
 * but its words stay in the document, and it works again as soon as block() knows its type.
 */
function kept(value) {
  if (value?.type === 'kept') return value.was?.type && value.was.type !== 'kept' ? block(value.was) : null;
  if (typeof value?.type !== 'string' || !/^[\w-]{1,40}$/.test(value.type) || JSON.stringify(value).length > 100000) return null;
  return { type: 'kept', was: value };
}

/** The name of an address, such as www.example.com, or nothing. */
const hostname = value => (/^(?=.{4,253}$)([a-z\d]([a-z\d-]{0,61}[a-z\d])?\.)+[a-z][a-z\d-]*[a-z\d]$/.test(value) ? value : '');
/** Google gives people a whole tag to paste. Only the code in it is kept. */
const googleCode = value => /content\s*=\s*["'“”]?([\w=+/-]+)/i.exec(line(value, 1000))?.[1] ?? line(value);
export const isGoogleCode = value => /^[\w=+/-]{20,100}$/.test(value);

const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const colour = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback);

function colours(sent) {
  const [background, text, link] = ['background', 'text', 'link'].map(key => colour(sent?.[key], COLOURS[key]));
  // Earlier versions had no colour for the contact band.
  return { background, text, link, accent: colour(sent?.accent, link) };
}

/** Why a document is too big to keep whole, or null. clean() would cut it short. */
export function tooBig(doc) {
  const blocks = Array.isArray(doc?.blocks) ? doc.blocks : [];
  if (blocks.length > 200) return 'This page has more than 200 parts. Split it into two pages.';
  if (blocks.some(item => item?.md?.length > 100000)) return 'One of the texts is too long. Split it into two parts.';
  if (blocks.some(item => !(item?.type in BLOCKS) && JSON.stringify(item ?? '').length > 99000)) return 'One of the parts is too long. Split it into two.';
  if (blocks.some(item => item?.pictures?.length > MAX_GALLERY)) return `A gallery can have ${MAX_GALLERY} pictures. Put the rest in a second gallery.`;
  return null;
}

/** The picture shown when someone shares this page: its main one, or the first one on it. */
export const sharedPicture = doc => doc.picture ?? doc.blocks?.find(item => item.picture)?.picture ?? doc.blocks?.find(item => item.pictures?.length)?.pictures[0] ?? null;

/** `share` is the id of the picture that a copy for sharing was made from. It only counts while that is still the picture. */
export function clean(kind, doc = {}) {
  const cleaned = fields(kind, doc);
  return { ...cleaned, share: doc.share && doc.share === sharedPicture(cleaned)?.id ? doc.share : '' };
}
function fields(kind, doc) {
  if (kind === 'settings') {
    return {
      language: oneOf(doc.language, Object.keys(LANGUAGES)),
      // Nothing is said about who it is until the owner chooses.
      who: oneOf(doc.who, ['', 'person', 'business']),
      name: line(doc.name, 120), description: line(doc.description), footer: line(doc.footer),
      email: line(doc.email, 200), phone: line(doc.phone, 40),
      links: list(doc.links, 12).map(item => ({ label: line(item?.label, 80), href: line(item?.href, 2000) })),
      picture: picture(doc.picture), icon: picture(doc.icon),
      // Where visitors are sent, when the site answers at more than one address.
      address: hostname(doc.address), google: googleCode(doc.google),
      // Earlier versions only asked where the menu goes.
      layout: oneOf(doc.layout ?? doc.menu, Object.keys(LAYOUTS)), list: oneOf(doc.list, ['words', 'titles', 'pictures']),
      font: oneOf(doc.font, Object.keys(FONTS)),
      colours: colours(doc.colours),
      searchable: doc.searchable === true
    };
  }
  const page = {
    title: line(doc.title, 200), slug: slugify(doc.slug), description: line(doc.description),
    blocks: list(doc.blocks, 200).map(block).filter(Boolean)
  };
  if (kind === 'post') {
    return { ...page, date: isDate(doc.date) ? doc.date : '', picture: picture(doc.picture) };
  }
  return { ...page, heading: line(doc.heading, 200), inMenu: doc.inMenu !== false };
}

/** What has to be fixed before this can be published, in the words the owner sees. */
export function problems(kind, doc) {
  const found = [];
  const checkLink = (href, where) => { if (!link(href)) found.push(`${where} needs a web address, such as https://example.com.`); };
  if (kind === 'settings') {
    if (!doc.name) found.push('Add the name of your site.');
    if (doc.email && !link(doc.email)?.startsWith('mailto:')) found.push('Check the email address.');
    if (doc.google && !isGoogleCode(doc.google)) found.push('Check the code from Google. In Search Console choose HTML tag, then copy the whole tag.');
    for (const item of doc.links) {
      if (!item.label && !item.href) { found.push('One of the links is empty. Fill it in, or remove it.'); continue; }
      if (!item.label) found.push('Every link needs a name.');
      checkLink(item.href, item.label ? `The link “${item.label}”` : 'A link');
    }
    for (const [key, name] of [['text', 'text'], ['link', 'links']]) {
      if (contrast(doc.colours[key], doc.colours.background) < 3) found.push(`The ${name} can hardly be seen on this background. Choose colours that are further apart.`);
    }
    return found;
  }
  if (!doc.title) found.push('Add a title.');
  if (kind === 'post' && !doc.date) found.push('Add a date.');
  for (const item of doc.blocks) {
    if (item.type === 'button' && !item.label && !item.href) found.push('One of the buttons is empty. Fill it in, or remove it.');
    else if (item.type === 'button') {
      if (!item.label) found.push('A button needs some words on it.');
      checkLink(item.href, item.label ? `The button “${item.label}”` : 'A button');
    }
    if (item.type === 'video' && !videoId(item.url)) found.push('A video needs its YouTube address, such as https://youtu.be/ and the letters after it.');
    if (item.type === 'preview' && !item.title && !item.href) found.push('One of the link previews is empty. Fill it in, or remove it.');
    else if (item.type === 'preview') {
      checkLink(item.href, item.title ? `The link preview “${item.title}”` : 'A link preview');
      // The site knows the title of its own articles.
      if (!item.title && !item.href.startsWith('/articles/')) found.push('A link preview needs a title.');
    }
  }
  return found;
}

/** Has a page or article nothing on it yet? A list of articles only counts when there are some. */
export const isEmpty = (doc, hasPosts) => !doc.picture && (!doc.heading || doc.heading === doc.title) && !doc.blocks.some(item => item.md?.trim() || item.picture || item.pictures?.length || item.text || item.label || item.url || item.href
  || (hasPosts && ['articles', 'featured'].includes(item.type)));
/** Contrast between two #rrggbb colours, from 1 to 21. Text needs 4.5. */
export function contrast(a, b) {
  const light = hex => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** The colour for words on top of another colour. */
export function wordsOn(under, { background, text }) {
  const options = ['#ffffff', background, text, '#000000'];
  return options.find(option => contrast(option, under) >= 4.5) ?? options.sort((a, b) => contrast(b, under) - contrast(a, under))[0];
}

/** `size` is large, small or share: a JPEG of 1200 by 630, for programs that show a link. */
export const pictureUrl = (id, size = 'large') => (id === 'sample' ? '/assets/sample.png'
  : isSample(id) ? `/assets/samples/${id.slice('sample-'.length)}${size === 'small' ? '-small' : ''}.webp` : `/pictures/${id}/${size}`);
