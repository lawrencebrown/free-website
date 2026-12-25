// What is worth a look before search engines are let in. Nothing here stops the owner: these are only pointers.
import { isSample } from './model.js';
import { build, FIRST, HOME, OPENINGS, PAGES } from './setup.js';

const plain = words => words.replace(/\\/g, '').replace(/^\s*([-*>]|\d+[.)])\s+/, '').trim();
/** The lines that tell the owner what to write. Headings and links on their own can stay, so they don't count. */
const lines = doc => [doc.title, doc.heading, ...(doc.blocks ?? []).flatMap(item => [item.text, ...(item.md ?? '').split('\n').filter(line => !/^\s*(#|\[[^\]]*\]\([^)]*\)\s*$)/.test(line))])]
  .map(words => plain(words ?? '')).filter(words => words.length >= 15);

let known;
/** Every line any setup or ready-made page starts with. */
function samples() {
  const everything = { ...FIRST, pages: Object.keys(PAGES), home: Object.keys(HOME) };
  known ??= new Set([
    ...Object.keys(OPENINGS).flatMap(opening => ['columns', 'journal'].map(layout => ({ ...everything, opening, layout }))),
    { ...everything, pages: [] }
  ].flatMap(answers => build(answers)).flatMap(({ kind, doc }) => (kind === 'settings' ? [doc.description] : lines(doc))));
  return known;
}

const picturesOf = doc => [doc.picture, ...doc.blocks.flatMap(item => [item.picture, ...(item.pictures ?? [])])].filter(Boolean);

/** `items` as in a backup. Gives the published pages that still have sample content, pictures or words missing. */
export function review(items, settings) {
  const live = items.filter(item => item.live && item.kind !== 'settings');
  // Without articles, the list of them isn't shown to search engines.
  const shown = live.filter(item => item.id !== 'articles' || live.some(other => other.kind === 'post'));
  const which = test => shown.filter(({ id, kind, live }) => test(live, id, kind)).map(({ id, live }) => ({ id, title: live.title }));
  return {
    name: !settings.description || samples().has(settings.description),
    samples: which(doc => lines(doc).some(line => samples().has(line)) || picturesOf(doc).some(picture => isSample(picture.id))),
    // A link preview shows the picture of the thing it leads to, so nothing is read out for it.
    pictures: which(doc => picturesOf({ ...doc, blocks: doc.blocks.filter(item => item.type !== 'preview') }).some(picture => !picture.alt)),
    // The home page uses the website's own description.
    descriptions: which((doc, id) => !doc.description && !['home', 'articles'].includes(id))
  };
}
