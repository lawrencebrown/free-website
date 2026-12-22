// The shape of the site's content. Shared by the Worker (src/) and the editing page.
// Every document that is saved goes through clean(), so nothing else needs to check types.

export const BLOCKS = {
  text: 'Text',
  picture: 'Picture',
  split: 'Picture beside text',
  gallery: 'Gallery',
  quote: 'Quote',
  button: 'Button',
  articles: 'Latest articles',
  featured: 'Featured article'
};

export const FONTS = { system: 'Plain', humanist: 'Warm', rounded: 'Rounded' };
export const COLOURS = { background: '#ffffff', text: '#1f1f1f', link: '#1f1f1f' };

export const MAX_GALLERY = 60;

// These pages always exist, at a fixed address.
export const FIXED = { home: '', articles: 'articles' };
const RESERVED = ['admin', 'api', 'assets', 'pictures', 'articles', 'cdn-cgi'];

const text = (value, max) => (typeof value === 'string' ? value : '').replace(/\r\n?/g, '\n').slice(0, max);
const line = (value, max = 300) => text(value, max).replace(/\s+/g, ' ').trim();
const list = (value, max) => (Array.isArray(value) ? value : []).slice(0, max);
const oneOf = (value, options) => (options.includes(value) ? value : options[0]);

export function slugify(value) {
  return line(value).normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase()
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

export const isPictureId = id => id === 'sample' || /^[0-9a-f]{32}$/.test(id);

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
      side: oneOf(value.side, ['left', 'right'])
    };
    case 'gallery': return { type: 'gallery', pictures: list(value.pictures, MAX_GALLERY).map(picture).filter(Boolean) };
    case 'quote': return { type: 'quote', text: text(value.text, 2000), by: line(value.by) };
    case 'button': return { type: 'button', label: line(value.label, 80), href: line(value.href, 2000) };
    case 'articles': return { type: 'articles', heading: line(value.heading) };
    case 'featured': return { type: 'featured', heading: line(value.heading), post: /^[\w-]{1,64}$/.test(value.post) ? value.post : '' };
    default: return null;
  }
}

const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const colour = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback);

/** Why a document is too big to keep whole, or null. clean() would cut it short. */
export function tooBig(doc) {
  const blocks = Array.isArray(doc?.blocks) ? doc.blocks : [];
  if (blocks.length > 200) return 'This page has more than 200 parts. Split it into two pages.';
  if (blocks.some(item => item?.md?.length > 100000)) return 'One of the texts is too long. Split it into two parts.';
  if (blocks.some(item => item?.pictures?.length > MAX_GALLERY)) return `A gallery can have ${MAX_GALLERY} pictures. Put the rest in a second gallery.`;
  return null;
}

export function clean(kind, doc = {}) {
  if (kind === 'settings') {
    return {
      name: line(doc.name, 120), description: line(doc.description), footer: line(doc.footer),
      email: line(doc.email, 200), phone: line(doc.phone, 40),
      links: list(doc.links, 12).map(item => ({ label: line(item?.label, 80), href: line(item?.href, 2000) })),
      picture: picture(doc.picture),
      menu: oneOf(doc.menu, ['top', 'side']), list: oneOf(doc.list, ['words', 'titles', 'pictures']),
      font: oneOf(doc.font, Object.keys(FONTS)),
      colours: Object.fromEntries(Object.entries(COLOURS).map(([key, value]) => [key, colour(doc.colours?.[key], value)])),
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
    for (const item of doc.links) {
      if (!item.label) found.push('Every link needs a name.');
      checkLink(item.href, `The link “${item.label || 'without a name'}”`);
    }
    for (const [key, name] of [['text', 'text'], ['link', 'links']]) {
      if (contrast(doc.colours[key], doc.colours.background) < 3) found.push(`The ${name} can hardly be seen on this background. Choose colours that are further apart.`);
    }
    return found;
  }
  if (!doc.title) found.push('Add a title.');
  if (kind === 'post' && !doc.date) found.push('Add a date.');
  for (const item of doc.blocks) {
    if (item.type === 'button') {
      if (!item.label) found.push('A button needs some words on it.');
      checkLink(item.href, `The button “${item.label || 'without words'}”`);
    }
  }
  return found;
}

/** Contrast between two #rrggbb colours, from 1 to 21. Text needs 4.5. */
/** Has a page or article nothing on it yet? A list of articles only counts when there are some. */
export const isEmpty = (doc, hasPosts) => !doc.picture && (!doc.heading || doc.heading === doc.title) && !doc.blocks.some(item => item.md?.trim() || item.picture || item.pictures?.length || item.text || item.label
  || (hasPosts && ['articles', 'featured'].includes(item.type)));
export function contrast(a, b) {
  const light = hex => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [light(a), light(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

export const pictureUrl = (id, size = 'large') => (id === 'sample' ? '/assets/sample.png' : `/pictures/${id}/${size}`);
