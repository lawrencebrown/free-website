// Draws the public pages. The look is in public/assets/site.css.
import { FONTS, link, pictureUrl } from '../public/admin/model.js';
import { escape, toHtml } from './markdown.js';
import { pathOf } from './store.js';

const formatDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });
const time = date => (date ? `<time datetime="${date}">${formatDate.format(new Date(date))}</time>` : '');

function img(picture, sizes, eager) {
  const { id, w, h, alt } = picture;
  const small = w >= h ? 800 : Math.round(800 * w / h);
  const srcset = id === 'sample' || w <= small ? '' : ` srcset="${pictureUrl(id, 'small')} ${small}w, ${pictureUrl(id)} ${w}w" sizes="${sizes}"`;
  return `<img src="${pictureUrl(id)}"${srcset} width="${w}" height="${h}" alt="${escape(alt)}"${eager ? '' : ' loading="lazy"'}>`;
}

/** `list` is how the owner chose to show articles: 'words', 'titles' or 'pictures'. */
const postList = (posts, level, list = 'words') => `<ul class="articles ${list}">${posts.map(post => `<li>
${list === 'pictures' && post.picture ? img(post.picture, '(min-width: 720px) 512px, 100vw') : ''}<h${level}><a href="${pathOf('post', post.slug)}">${escape(post.title)}</a></h${level}>
${time(post.date)}${post.description && list !== 'titles' ? `<p>${escape(post.description)}</p>` : ''}</li>`).join('\n')}</ul>`;

const featuredIn = (item, posts) => posts.find(post => post.id === item.post) ?? posts[0];

function block(item, { posts, settings }, index, blocks) {
  const eager = index < 2;
  switch (item.type) {
    case 'text': return item.md.trim() ? `<div class="block prose">${toHtml(item.md)}</div>` : '';
    case 'picture': return item.picture ? `<figure class="block picture ${item.size}">${
      img(item.picture, item.size === 'wide' ? '(min-width: 1120px) 1056px, 100vw' : '(min-width: 720px) 640px, 100vw', eager)
    }${item.caption ? `<figcaption>${escape(item.caption)}</figcaption>` : ''}</figure>` : '';
    case 'split': {
      const words = item.md.trim() ? `<div class="prose">${toHtml(item.md)}</div>` : '';
      if (!item.picture) return words && `<div class="block">${words}</div>`;
      return `<div class="block split picture-${item.side}"><figure>${img(item.picture, '(min-width: 720px) 512px, 100vw', eager)}</figure>${words}</div>`;
    }
    case 'gallery': return item.pictures.length ? `<ul class="block gallery">${item.pictures.map(picture =>
      `<li><a href="${pictureUrl(picture.id)}">${img(picture, '(min-width: 720px) 336px, 50vw', eager)}</a></li>`).join('')}</ul>` : '';
    case 'quote': return item.text.trim() ? `<figure class="block quote"><blockquote><p>${escape(item.text).replace(/\n/g, '<br>')}</p></blockquote>${
      item.by ? `<figcaption>${escape(item.by)}</figcaption>` : ''}</figure>` : '';
    case 'button': {
      const href = link(item.href);
      return href && item.label ? `<p class="block"><a class="button" href="${escape(href)}">${escape(item.label)}</a></p>` : '';
    }
    case 'articles': {
      // An article that is featured on the same page isn't listed twice.
      const shown = blocks.filter(other => other.type === 'featured').map(other => featuredIn(other, posts));
      const rest = posts.filter(post => !shown.includes(post)).slice(0, settings.list === 'pictures' ? 4 : 3);
      return rest.length ? `<section class="block">${item.heading ? `<h2>${escape(item.heading)}</h2>` : ''}${
        postList(rest, item.heading ? 3 : 2, settings.list)}</section>` : '';
    }
    case 'featured': {
      const post = featuredIn(item, posts);
      if (!post) return '';
      const level = item.heading ? 3 : 2;
      const text = `<div><h${level}><a href="${pathOf('post', post.slug)}">${escape(post.title)}</a></h${level}>
${time(post.date)}${post.description ? `<p>${escape(post.description)}</p>` : ''}</div>`;
      return `<section class="block featured">${item.heading ? `<h2>${escape(item.heading)}</h2>` : ''}${
        post.picture ? `<div class="split"><figure>${img(post.picture, '(min-width: 720px) 512px, 100vw', eager)}</figure>${text}</div>` : text}</section>`;
    }
  }
}

const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** What search results say: the owner's description, or the start of the page. */
function describe(doc, settings, isHome) {
  if (doc.description) return doc.description;
  if (isHome && settings.description) return settings.description;
  const words = doc.blocks?.find(item => item.md?.trim());
  const start = words ? plain(toHtml(words.md)) : settings.description;
  return start.length > 155 ? `${start.slice(0, 155).replace(/\s\S*$/, '')}…` : start;
}

export function layout(site, { title, description = '', path, body, picture, article, origin, noindex, fresh, saidAbove }) {
  const { settings, menu } = site;
  const isHome = path === '/';
  const share = picture ?? settings.picture;
  const nav = menu.map(page => {
    const href = pathOf('page', page.slug);
    const here = path === href || (page.id === 'articles' && path?.startsWith('/articles/'));
    return `<li><a href="${href}"${here ? ` aria-current="${path === href ? 'page' : 'true'}"` : ''}>${escape(page.title)}</a></li>`;
  }).join('');
  const side = settings.menu === 'side';
  const phone = settings.phone && link(`tel:${settings.phone.replace(/\(0\)|[^\d+]/g, '')}`);
  const email = settings.email && link(settings.email);
  const contact = [
    email && `<li><a href="${escape(email)}">${escape(settings.email)}</a></li>`,
    settings.phone && `<li>${phone ? `<a href="${escape(phone)}">${escape(settings.phone)}</a>` : escape(settings.phone)}</li>`,
    ...settings.links.map(item => link(item.href) && `<li><a href="${escape(link(item.href))}">${escape(item.label)}</a></li>`)
  ].filter(Boolean).join('');
  const fullTitle = isHome ? settings.name : `${title} – ${settings.name}`;
  return `<!doctype html>
<html lang="en" data-font="${settings.font in FONTS ? settings.font : 'system'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(fullTitle)}</title>
<meta name="description" content="${escape(description)}">
${noindex || !settings.searchable ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${origin}${path}">`}
<meta property="og:title" content="${escape(isHome ? settings.name : title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:type" content="${article ? 'article' : 'website'}">
<meta property="og:site_name" content="${escape(settings.name)}">
${path ? `<meta property="og:url" content="${origin}${path}">` : ''}
${share ? `<meta property="og:image" content="${origin}${pictureUrl(share.id)}">\n<meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="icon" href="data:,">
<link rel="alternate" type="application/rss+xml" title="${escape(settings.name)}" href="/feed.xml">
<link rel="stylesheet" href="/assets/site.css">
<link rel="stylesheet" href="/theme.css?${themeKey(settings)}">
</head>
<body${side ? ' class="side"' : ''}>
<a class="skip" href="#main">Skip to content</a>
${fresh ? '<div class="notice"><div class="frame"><p>Your website is online. Next, choose its pages and how it looks.</p><a class="button" href="/admin/">Set up my website</a></div></div>' : ''}
<header class="frame site-header">
<a class="site-name" href="/">${escape(settings.name)}</a>
${side && settings.description && !saidAbove ? `<p>${escape(settings.description)}</p>` : ''}
${menu.some(entry => entry.id !== 'home') ? `<nav aria-label="Main"><ul>${nav}</ul></nav>` : ''}
</header>
<main id="main" class="frame" tabindex="-1">
${body}
</main>
<footer class="frame site-footer">
${contact ? `<ul>${contact}</ul>` : ''}
${settings.footer ? `<p>${escape(settings.footer)}</p>` : ''}
</footer>
</body>
</html>
`;
}

/** One page or article. `doc` is the version to draw: live, or the draft for a preview. */
export function page(site, item, doc, origin, options = {}) {
  const isPost = item.kind === 'post';
  const isHome = item.id === 'home';
  const heading = `<h1>${escape(doc.heading || doc.title)}</h1>`;
  const blocks = doc.blocks.map((entry, index) => block(entry, site, index, doc.blocks)).join('\n');
  const lead = isPost && doc.picture ? `<figure class="block picture wide">${img(doc.picture, '(min-width: 1120px) 1056px, 100vw', true)}</figure>` : '';
  const index = item.id === 'articles'
    ? (site.posts.length ? postList(site.posts, 2, site.settings.list) : '<p>There are no articles yet.</p>') : '';
  const body = isPost
    ? `<article><header class="page-title">${heading}${time(doc.date)}</header>${lead}${blocks}</article>`
    : `<header class="page-title">${heading}</header>${blocks}${index}`;
  const first = doc.picture ?? doc.blocks.find(entry => entry.picture)?.picture ?? doc.blocks.find(entry => entry.pictures?.length)?.pictures[0];
  return layout(site, {
    title: doc.title, description: describe(doc, site.settings, isHome), path: pathOf(item.kind, item.slug ?? doc.slug),
    body, picture: first, article: isPost, origin, fresh: isHome && site.fresh,
    // The setup uses the description as the first heading, so a sidebar beside it needn't say it again.
    saidAbove: isHome && doc.heading === site.settings.description.replace(/\.$/, ''), ...options
  });
}

export const missing = (site, origin) => layout(site, {
  title: 'Page not found', path: null, origin, noindex: true,
  body: '<header class="page-title"><h1>Page not found</h1></header><p><a href="/">Go to the home page</a></p>'
});

const themeKey = ({ colours }) => Object.values(colours).join('').replace(/#/g, '');
export const theme = ({ colours }) =>
  `:root { --background: ${colours.background}; --text: ${colours.text}; --link: ${colours.link}; }\n`;

export function feed({ settings, posts }, origin) {
  const items = posts.slice(0, 30).map(post => {
    const url = `${origin}${pathOf('post', post.slug)}`;
    return `<item><title>${escape(post.title)}</title><link>${url}</link><guid>${url}</guid><pubDate>${new Date(post.date).toUTCString()}</pubDate><description>${escape(post.description)}</description></item>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel><title>${escape(settings.name)}</title><link>${origin}/</link><description>${escape(settings.description)}</description>
${items}
</channel></rss>`;
}

export const sitemap = (pages, origin) => `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(entry => `<url><loc>${origin}${entry.path}</loc><lastmod>${entry.published.slice(0, 10)}</lastmod></url>`).join('\n')}
</urlset>`;
