// The whole site: public pages, the editing page's API, and pictures.
import { clean, isPictureId, isSample } from '../public/admin/model.js';
import { handleApi } from './api.js';
import { isSignedIn } from './auth.js';
import { letterIcon } from './icon.js';
import { feed, mainOrigin, missing, page, sitemap, theme, themeKey } from './render.js';
import { get, livePages, load, loadStarter, prepare, redirectFor } from './store.js';

const SECURITY = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; frame-src 'self' https://www.youtube-nocookie.com; form-action 'self'; base-uri 'none'; frame-ancestors 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000'
};

function reply(body, type, { status = 200, cache = 'no-cache', ...headers } = {}) {
  return new Response(body, { status, headers: { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': cache, ...headers } });
}
/** Not kept by browsers, so an address can later be changed back. */
const redirect = (to, status = 302) => new Response(null, { status, headers: { Location: to, 'Cache-Control': 'no-cache' } });
const html = (body, options) => reply(body, 'text/html', options);

// Phones and older programs ask for the last two without being told to.
const ICONS = ['/icon.png', '/favicon.ico', '/apple-touch-icon.png'];

const isLocal = host => host === 'localhost' || host.endsWith('.localhost') || /^(\d+\.){3}\d+$|^\[/.test(host);

async function respond(request, env) {
  const url = new URL(request.url);
  const { origin, pathname: path } = url;
  const [first, ...rest] = path.split('/').slice(1);

  // Your own address also answers without encryption, which would show the password to others on the same network.
  // Behind a development tunnel the visitor's side is already encrypted.
  if (url.protocol === 'http:' && !isLocal(url.hostname) && request.headers.get('X-Forwarded-Proto') !== 'https') {
    url.protocol = 'https:';
    return redirect(url.href, 301);
  }

  // The page asks for its own colours, so a preview of new ones works before they are published.
  if (path === '/theme.css' && /^\?[0-9a-f]{24}(-|$)/.test(url.search)) {
    const [background, text, link, accent] = url.search.slice(1, 25).match(/.{6}/g).map(hex => `#${hex}`);
    const look = { colours: { background, text, link, accent } };
    return reply(theme(look), 'text/css', url.search === `?${themeKey(look)}` ? { cache: 'public, max-age=31536000, immutable' } : {});
  }

  // Previews of a pull request have no database: show the starter content, with no editing.
  const db = env.DB;
  if (db) await prepare(db);

  if (first === 'api') {
    return db ? handleApi(request, env, url) : Response.json({ error: 'This is a preview. Edit the live site instead.' }, { status: 503 });
  }
  if (!['GET', 'HEAD'].includes(request.method)) return reply('Method not allowed', 'text/plain', { status: 405, Allow: 'GET, HEAD' });

  if (first === 'admin') {
    if (path === '/admin') return redirect(`${origin}/admin/`);
    if (!db) return reply('This is a preview of a design change. To edit your website, open /admin/ on the live site.', 'text/plain', { status: 404 });
    if (rest[0] === 'preview') {
      if (!await isSignedIn(env, request)) return redirect(`${origin}/admin/`);
      const item = await get(db, rest[1] ?? '');
      if (!item) return reply('This page no longer exists.', 'text/plain', { status: 404 });
      const site = await load(db, 'page', '', true);
      if (item.kind === 'settings') {
        return html(page({ ...site, settings: clean('settings', item.draft ?? item.live) }, site.item, site.item.live, origin, { noindex: true }), { cache: 'no-store' });
      }
      return html(page(site, item, item.draft ?? item.live, origin, { noindex: true }), { cache: 'no-store' });
    }
    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body, asset);
    response.headers.set('X-Robots-Tag', 'noindex');
    response.headers.set('Cache-Control', 'no-cache');
    return response;
  }

  if (first === 'pictures') {
    const [id, size] = rest;
    if (!isPictureId(id ?? '') || !['small', 'large', 'share'].includes(size) || rest.length > 2 || !env.PICTURES) return reply('Not found', 'text/plain', { status: 404 });
    const read = size => env.PICTURES.getWithMetadata(`${id}/${size}`, { type: 'stream', cacheTtl: 3600 });
    let { value, metadata } = await read(size);
    // A backup can come back without the copy for sharing. The large one is nearly as good.
    const instead = !value && size === 'share';
    if (instead) ({ value, metadata } = await read('large'));
    if (!value) return reply('Not found', 'text/plain', { status: 404 });
    // A picture's address never changes what it shows, so browsers can keep it.
    return new Response(value, { headers: { 'Content-Type': metadata?.type ?? 'image/webp', 'Cache-Control': instead ? 'no-cache' : 'public, max-age=31536000, immutable' } });
  }

  const slugs = path.replace(/^\/|\/$/g, '');
  const isPost = first === 'articles' && rest[0];
  const [kind, slug] = isPost ? ['post', slugs.slice('articles/'.length)] : ['page', slugs];
  const site = db ? await load(db, kind, slug, path === '/feed.xml') : loadStarter(kind, slug);

  const { settings } = site;
  if (path === '/theme.css') return reply(theme(settings), 'text/css');
  if (ICONS.includes(path)) {
    const headers = type => ({ 'Content-Type': type, 'Cache-Control': 'public, max-age=86400' });
    const { value, metadata } = settings.icon && env.PICTURES && !isSample(settings.icon.id)
      ? await env.PICTURES.getWithMetadata(`${settings.icon.id}/small`, { type: 'stream', cacheTtl: 3600 }) : {};
    return value ? new Response(value, { headers: headers(metadata?.type ?? 'image/png') }) : new Response(letterIcon(settings), { headers: headers('image/png') });
  }

  // One website at two addresses looks like two copies to a search engine. The editing page still answers at both,
  // so the owner can always get back in, and what it shows is above this line.
  if (settings.address && url.hostname !== settings.address && !isLocal(url.hostname)) return redirect(`${mainOrigin(settings)}${path}${url.search}`, 301);

  if (path === '/sitemap.xml') return reply(sitemap(db ? await livePages(db) : [{ path: '/', published: new Date().toISOString() }], mainOrigin(settings, origin)), 'application/xml');
  if (path === '/feed.xml') return reply(feed(site, mainOrigin(settings, origin)), 'application/rss+xml');
  if (path === '/robots.txt') {
    // Pages say noindex until the owner turns search on. Crawlers have to be let in to read that.
    return reply(`User-agent: *\nDisallow: /admin/\nDisallow: /api/\n${settings.searchable ? `Sitemap: ${mainOrigin(settings, origin)}/sitemap.xml\n` : ''}`, 'text/plain');
  }

  if (site.item) {
    return path.endsWith('/') ? html(page(site, site.item, site.item.live, origin)) : redirect(`${origin}${path}/${url.search}`, 301);
  }
  const moved = db && await redirectFor(db, path.endsWith('/') ? path : `${path}/`);
  if (moved) return redirect(origin + moved, 301);
  return html(missing(site, origin), { status: 404 });
}

export default {
  async fetch(request, env) {
    let response;
    try {
      response = await respond(request, env);
    } catch (error) {
      console.error(error);
      const message = 'Something went wrong. Try again in a minute.';
      response = new URL(request.url).pathname.startsWith('/api/')
        ? Response.json({ error: message }, { status: 500 }) : reply(message, 'text/plain', { status: 500 });
    }
    const secured = new Response(response.body, response);
    for (const [name, value] of Object.entries(SECURITY)) secured.headers.set(name, value);
    return secured;
  }
};
