// Draws the public pages. The look is in public/assets/site.css.
import { contrast, FONTS, isGoogleCode, link, pictureUrl, sharedPicture, videoId, wordsOn } from '../public/admin/model.js';
import { escape, sections, toHtml } from './markdown.js';
import { pathOf } from './store.js';
import { WORDS, writeDate } from './words.js';

const time = (date, { language }) => (date ? `<time datetime="${date}">${writeDate(date, language)}</time>` : '');

const WIDE = '(min-width: 1280px) 1152px, 100vw';
const BESIDE = '(min-width: 1280px) 760px, (min-width: 960px) 62vw, 100vw';
const SMALL = '(min-width: 960px) 172px, 80px';

function img(picture, sizes, eager) {
  const { id, w, h, alt } = picture;
  const small = w >= h ? 800 : Math.round(800 * w / h);
  const srcset = id === 'sample' || w <= small ? '' : ` srcset="${pictureUrl(id, 'small')} ${small}w, ${pictureUrl(id)} ${w}w" sizes="${sizes}"`;
  return `<img src="${pictureUrl(id)}"${srcset} width="${w}" height="${h}" alt="${escape(alt)}"${eager ? '' : ' loading="lazy"'}>`;
}
/** A picture that is taller than wide gets less room, so it doesn't fill the screen. */
const shape = picture => (picture.h > picture.w ? ' tall' : '');

/** `list` is how the owner chose to show articles: 'words', 'titles' or 'pictures'. */
const postList = (posts, level, list, settings) => `<ul class="articles ${list}">${posts.map(post => `<li>
<div><h${level}><a href="${pathOf('post', post.slug)}">${escape(post.title)}</a></h${level}>${post.description && list !== 'titles' ? `<p>${escape(post.description)}</p>` : ''}</div>
${time(post.date, settings)}${list === 'pictures' && post.picture ? img(post.picture, SMALL) : ''}</li>`).join('\n')}</ul>`;
const MOST = { words: 3, titles: 6, pictures: 4 };

const featuredIn = (item, posts) => posts.find(post => post.id === item.post) ?? posts[0];

function button(item) {
  const href = link(item.href);
  return href && item.label ? `<p class="action"><a class="button" href="${escape(href)}">${escape(item.label)}</a></p>` : '';
}

/** One part of a page. `after` is a button that goes under its words. */
function block(item, { posts, settings, menu, shown, isPost }, index, blocks, after = '') {
  const eager = index < 2;
  const say = WORDS[settings.language];
  const caption = words => (words ? `<figcaption>${escape(words)}</figcaption>` : '');
  switch (item.type) {
    case 'text': {
      if (!item.md.trim()) return after && `<div class="block">${after}</div>`;
      if (isPost) {
        let html = toHtml(item.md);
        // The first paragraph is larger, unless it is long or the only one.
        if (blocks.find(other => other.type === 'text') === item && plain(html.split('</p>')[0]).length <= 280) html = html.replace(/^<p>(?=[\s\S]*?<\/p>\s*<)/, '<p class="lead">');
        return `<div class="block"><div class="prose">${html}${after}</div></div>`;
      }
      const parts = sections(item.md);
      return parts.map(({ heading, html, rows }, at) => {
        const words = html + (at === parts.length - 1 ? after : '');
        return heading ? `<section class="block named${rows ? ' has-rows' : ''}">${heading}${words && `<div class="${rows ? 'with-rows' : 'prose'}">${words}</div>`}</section>`
          : `<div class="block"><div class="prose">${words}</div></div>`;
      }).join('\n');
    }
    case 'picture': return item.picture ? `<figure class="block picture ${item.size}">${
      img(item.picture, item.size === 'wide' ? WIDE : BESIDE, eager)}${caption(item.caption)}</figure>` : '';
    case 'split': {
      const words = item.md.trim() || after ? `<div class="prose">${toHtml(item.md)}${after}</div>` : '';
      if (!item.picture) return words && `<div class="block${item.tint ? ' tint' : ''}">${words}</div>`;
      return `<div class="block split picture-${item.side}${item.tint ? ' tint' : shape(item.picture)}"><figure>${img(item.picture, item.tint ? '(min-width: 960px) 368px, 100vw' : BESIDE, eager)}</figure>${words}</div>`;
    }
    case 'gallery': return item.pictures.length ? `<figure class="block gallery${['', ' one', ' two'][item.pictures.length] ?? ''}"><ul>${item.pictures.map((picture, at) =>
      `<li><a href="${pictureUrl(picture.id)}"${picture.alt ? '' : ` aria-label="${say.picture.replace('{n}', at + 1)}"`}>${img(picture, item.pictures.length === 1 ? BESIDE : '(min-width: 960px) 368px, 50vw', eager)}</a></li>`).join('')}</ul>${caption(item.caption)}</figure>` : '';
    case 'quote': return item.text.trim() ? `<figure class="block quote ${item.size === 'small' ? 'small' : 'large'}"><blockquote><p>${escape(item.text).replace(/\n/g, '<br>')}</p></blockquote>${caption(item.by)}</figure>` : '';
    case 'button': return button(item) && `<div class="block">${button(item)}</div>`;
    case 'articles': {
      const list = item.list || settings.list;
      const left = posts.filter(post => !shown.has(post));
      const some = left.slice(0, MOST[list]);
      if (!some.length) return '';
      for (const post of some) shown.add(post);
      const more = left.length > some.length && !blocks.slice(index + 1).some(other => other.type === 'articles') ? `<p><a href="/articles/">${say.all}</a></p>` : '';
      return `<section class="block list${item.heading ? ' named' : ''}">${item.heading ? `<h2>${escape(item.heading)}</h2>` : ''}<div>${
        postList(some, item.heading ? 3 : 2, list, settings)}${more}</div></section>`;
    }
    case 'featured': {
      const post = featuredIn(item, posts);
      if (!post) return '';
      const level = item.heading ? 3 : 2;
      return `<section class="block featured${item.heading ? ' named' : ''}">${item.heading ? `<h2>${escape(item.heading)}</h2>` : ''}${
        post.picture ? `<figure>${img(post.picture, BESIDE, eager)}</figure>` : ''}<div><h${level}><a href="${pathOf('post', post.slug)}">${escape(post.title)}</a></h${level}>${
        post.description ? `<p>${escape(post.description)}</p>` : ''}${time(post.date, settings)}</div></section>`;
    }
    case 'video': {
      const id = videoId(item.url);
      // Nothing is asked of YouTube until someone presses play (public/assets/video.js). Without scripts it is a plain link.
      return id ? `<figure class="block video"><div class="player${item.picture ? '' : ' empty'}">${item.picture ? img(item.picture, BESIDE, eager) : ''}<a class="button" href="https://www.youtube.com/watch?v=${id}" data-video="${id}">${say.play}</a></div><figcaption>${
        item.caption ? `${escape(item.caption.replace(/[.!?]$/, ''))}. ` : ''}${say.loads}</figcaption></figure>` : '';
    }
    case 'preview': {
      const href = link(item.href);
      const slug = /^\/articles\/([^/?#]+)/.exec(href ?? '')?.[1];
      const post = slug && posts.find(entry => entry.slug === slug);
      const title = item.title || post?.title || menu.find(entry => pathOf('page', entry.slug) === href)?.title;
      const picture = item.picture ?? post?.picture;
      const description = item.description || post?.description;
      return href && title ? `<div class="block"><div class="preview">${picture ? img({ ...picture, alt: '' }, '144px', eager) : ''}<div><a href="${escape(href)}">${escape(title)}</a>${
        description ? `<p>${escape(description)}</p>` : ''}</div></div></div>` : '';
    }
  }
}

/** All the parts. A button straight after words belongs with them. */
function draw(blocks, site, isPost) {
  // An article that is featured on this page isn't listed as well.
  const shown = new Set(blocks.filter(item => item.type === 'featured').map(item => featuredIn(item, site.posts)));
  const joins = index => blocks[index].type === 'button' && ['text', 'split'].includes(blocks[index - 1]?.type);
  return blocks.map((item, index) => (joins(index) ? ''
    : block(item, { ...site, shown, isPost }, index, blocks, blocks[index + 1] && joins(index + 1) ? button(blocks[index + 1]) : ''))).filter(Boolean).join('\n');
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

/** The address search engines and shared links should use. */
export const mainOrigin = (settings, origin) => (settings.address ? `https://${settings.address}` : origin);

/** The title of the home page: the name, then what they do when that is short enough to be shown whole. */
function homeTitle({ name, description }) {
  const about = description.replace(/\.$/, '');
  return about && about.length <= 60 && !about.includes(name) ? `${name} – ${about}` : name;
}

/** Facts for search engines, as schema.org describes them. It is data, never run, and says only what the page shows. */
function facts(settings, { isHome, article, title, description, url, image, origin }) {
  const who = settings.who && { '@type': settings.who === 'person' ? 'Person' : 'Organization', name: settings.name, url: `${origin}/` };
  const data = isHome ? { '@type': 'WebSite', name: settings.name, inLanguage: settings.language, url: `${origin}/`, description: settings.description || undefined, publisher: who || undefined }
    : article ? { '@type': 'BlogPosting', headline: title, inLanguage: settings.language, description: description || undefined, image, datePublished: article.date || undefined,
      dateModified: article.changed, mainEntityOfPage: url, author: who || undefined } : null;
  return data ? `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...data }).replace(/</g, '\\u003c')}</script>\n` : '';
}

export function layout(site, { title, description = '', path, body, from, article, origin, noindex, fresh, saidAbove }) {
  const { settings, menu } = site;
  const say = WORDS[settings.language];
  origin = mainOrigin(settings, origin);
  const isHome = path === '/';
  // Where the picture for sharing comes from: this page, or the settings.
  const shared = from && sharedPicture(from) ? from : settings;
  const share = sharedPicture(shared);
  const made = share && shared.share === share.id;
  // The name of the site already leads home.
  const pages = menu.filter(page => page.id !== 'home');
  const nav = pages.map(page => {
    const href = pathOf('page', page.slug);
    const here = path === href || (page.id === 'articles' && path?.startsWith('/articles/'));
    return `<li><a href="${href}"${here ? ` aria-current="${path === href ? 'page' : 'true'}"` : ''}>${escape(page.title)}</a></li>`;
  }).join('');
  const { layout: look } = settings;
  const font = settings.font in FONTS ? settings.font : 'geist';
  const phone = settings.phone && link(`tel:${settings.phone.replace(/\(0\)|[^\d+]/g, '')}`);
  const email = settings.email && link(settings.email);
  const contact = [
    email && `<li class="email"><a href="${escape(email)}">${escape(settings.email)}</a></li>`,
    settings.phone && `<li>${phone ? `<a href="${escape(phone)}">${escape(settings.phone)}</a>` : escape(settings.phone)}</li>`,
    ...settings.links.map(item => link(item.href) && `<li><a href="${escape(link(item.href))}">${escape(item.label)}</a></li>`)
  ].filter(Boolean).join('');
  const image = share && `${origin}${pictureUrl(share.id, made ? 'share' : 'large')}`;
  const fullTitle = isHome ? homeTitle(settings) : `${title} – ${settings.name}`;
  return `<!doctype html>
<html lang="${settings.language}" data-font="${font}">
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
${article?.date ? `<meta property="article:published_time" content="${article.date}">\n` : ''}${article?.changed ? `<meta property="article:modified_time" content="${article.changed}">\n` : ''}${share ? `<meta property="og:image" content="${image}">
<meta property="og:image:width" content="${made ? 1200 : share.w}">
<meta property="og:image:height" content="${made ? 630 : share.h}">
${share.alt ? `<meta property="og:image:alt" content="${escape(share.alt)}">\n` : ''}<meta name="twitter:card" content="summary_large_image">` : ''}
${isHome && isGoogleCode(settings.google) ? `<meta name="google-site-verification" content="${escape(settings.google)}">\n` : ''}<link rel="icon" href="/icon.png" sizes="192x192">
<link rel="apple-touch-icon" href="/icon.png">
<link rel="alternate" type="application/rss+xml" title="${escape(settings.name)}" href="/feed.xml">
${['geist', 'inter'].includes(font) ? `<link rel="preload" href="/assets/fonts/${font}-latin.woff2" as="font" type="font/woff2" crossorigin>` : ''}
<link rel="stylesheet" href="/assets/site.css">
<link rel="stylesheet" href="/theme.css?${themeKey(settings)}">
${facts(settings, { isHome, article, title, description, url: `${origin}${path}`, image: image || undefined, origin })}${body.includes(' data-video=') ? '<script src="/assets/video.js" defer></script>\n' : ''}</head>
<body class="${look}${isHome ? ' home' : ''}${article ? ' article' : ''}">
<a class="skip" href="#main">${say.skip}</a>
${fresh ? '<div class="notice"><div class="frame"><p>Your website is online. Next, choose its pages and how it looks.</p><a class="button" href="/admin/">Set up my website</a></div></div>' : ''}
<header class="frame site-header">
<a class="site-name" href="/">${escape(settings.name)}</a>
${look === 'side' && settings.description && !saidAbove ? `<p>${escape(settings.description)}</p>` : ''}
${nav ? `<nav aria-label="${say.menu}"><ul>${nav}</ul></nav>` : ''}
</header>
<main id="main" tabindex="-1">
${body}
</main>
${contact || settings.footer ? `<footer class="site-footer"><div class="frame">
${contact ? `<h2>${say.contact}</h2>\n<ul>${contact}</ul>` : ''}
${settings.footer ? `<p>${escape(settings.footer)}</p>` : ''}
</div></footer>` : ''}
</body>
</html>
`;
}

/** One page or article. `doc` is the version to draw: live, or the draft for a preview. */
export function page(site, item, doc, origin, options = {}) {
  const isPost = item.kind === 'post';
  const isHome = item.id === 'home';
  const heading = `<h1>${escape(doc.heading || doc.title)}</h1>`;
  const blocks = draw(doc.blocks, site, isPost);
  const lead = isPost && doc.picture ? `<figure class="block picture main${shape(doc.picture)}">${img(doc.picture, site.settings.layout === 'journal' ? WIDE : BESIDE, true)}</figure>` : '';
  const index = item.id === 'articles'
    ? `<div class="block list"><div>${site.posts.length ? postList(site.posts, 2, site.settings.list, site.settings) : `<p>${WORDS[site.settings.language].none}</p>`}</div></div>` : '';
  const body = isPost
    ? `<article><header class="block page-title">${heading}${time(doc.date, site.settings)}</header>${lead}${blocks}</article>`
    : `<header class="block page-title">${heading}</header>${blocks}${index}`;
  return layout(site, {
    title: doc.title, description: describe(doc, site.settings, isHome), path: pathOf(item.kind, item.slug ?? doc.slug),
    // On the home page, the one chosen in the settings comes first.
    // The first picture is usually the largest thing on the screen, so browsers should fetch it early.
    body: body.replace(/<img (?![^>]*loading="lazy")/, '<img fetchpriority="high" '), from: isHome && site.settings.picture ? site.settings : doc, article: isPost && { date: doc.date, changed: item.published?.slice(0, 10) > doc.date ? item.published : undefined }, origin, fresh: isHome && site.fresh,
    // The setup uses the description as the first heading, so a sidebar beside it needn't say it again.
    saidAbove: isHome && doc.heading === site.settings.description.replace(/\.$/, ''), ...options
  });
}

export function missing(site, origin) {
  const say = WORDS[site.settings.language];
  return layout(site, {
    title: say.missing, path: null, origin, noindex: true,
    body: `<header class="block page-title"><h1>${say.missing}</h1></header><div class="block"><p><a href="/">${say.home}</a></p></div>`
  });
}

export const theme = ({ colours }) => {
  const { background, text, link, accent } = colours;
  const scheme = contrast(background, '#ffffff') > contrast(background, '#000000') ? 'dark' : 'light';
  return `:root { color-scheme: ${scheme}; --background: ${background}; --text: ${text}; --link: ${link}; --on-link: ${wordsOn(link, colours)}; --accent: ${accent}; --on-accent: ${wordsOn(accent, colours)}; }\n`;
};
/** The colours, then a mark that changes when theme() writes them differently, so browsers can keep the file. */
export function themeKey({ colours }) {
  const { background, text, link, accent } = colours;
  let mark = 0;
  for (const char of theme({ colours })) mark = Math.imul(mark, 31) + char.charCodeAt(0) >>> 0;
  return `${[background, text, link, accent].join('').replace(/#/g, '')}-${mark.toString(16)}`;
}

export function feed({ settings, posts }, origin) {
  const items = posts.slice(0, 30).map(post => {
    const url = `${origin}${pathOf('post', post.slug)}`;
    return `<item><title>${escape(post.title)}</title><link>${url}</link><guid>${url}</guid><pubDate>${new Date(post.date).toUTCString()}</pubDate><description>${escape(post.description)}</description></item>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel><title>${escape(settings.name)}</title><link>${origin}/</link><description>${escape(settings.description)}</description><language>${settings.language}</language>
${items}
</channel></rss>`;
}

export const sitemap = (pages, origin) => `<?xml version="1.0" encoding="utf-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(entry => `<url><loc>${origin}${entry.path}</loc><lastmod>${entry.published.slice(0, 10)}</lastmod></url>`).join('\n')}
</urlset>`;
