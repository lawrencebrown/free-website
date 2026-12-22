// First-time setup: the questions, and the pages, menu and settings each answer makes.
// The Worker builds the site from this, and draws the preview from it too, so they always match.
import { LAYOUTS, link } from './model.js';

/** Each kind of site starts with answers that suit it. The owner can change every one. */
export const KINDS = {
  practice: {
    name: 'A practice or small business', hint: 'What you offer, who you are and how to reach you.',
    start: { pages: ['about', 'services', 'articles', 'contact'], layout: 'columns', opening: 'beside', home: ['offer', 'latest', 'contact'], list: 'words' }
  },
  writing: {
    name: 'Writing', hint: 'Your articles come first.',
    start: { pages: ['about', 'articles', 'contact'], layout: 'journal', opening: 'words', home: ['featured', 'latest', 'about', 'contact'], list: 'pictures' }
  },
  work: {
    name: 'Pictures of your work', hint: 'For art, design, photography or making things.',
    start: { pages: ['work', 'about', 'contact'], layout: 'columns', opening: 'wide', home: ['work', 'contact'], list: 'pictures' }
  },
  single: {
    name: 'One page', hint: 'Everything on a single page, with no menu.',
    start: { pages: [], layout: 'columns', opening: 'beside', home: ['about', 'offer', 'contact'], list: 'words' }
  }
};
export const PAGES = {
  about: { name: 'About', hint: 'Who you are and your experience.' },
  services: { name: 'Services', hint: 'What you offer and what it costs.' },
  work: { name: 'Work', hint: 'A gallery of pictures.' },
  articles: { name: 'Articles', hint: 'A blog, news or advice.' },
  questions: { name: 'Questions', hint: 'Answers to what people often ask.' },
  contact: { name: 'Contact', hint: 'How to reach you.' }
};
export const OPENINGS = {
  words: { name: 'Words only' },
  beside: { name: 'A picture beside words', hint: 'Good for a photo of you.' },
  wide: { name: 'A wide picture' }
};
export const HOME = {
  about: { name: 'A few lines about you' },
  offer: { name: 'What you offer' },
  work: { name: 'Pictures of your work' },
  featured: { name: 'A featured article', hint: 'One article shown large. You choose which.' },
  latest: { name: 'Latest articles', hint: 'Updates by itself.' },
  quote: { name: 'Something a client said' },
  contact: { name: 'A way to get in touch', hint: 'A button near the top.' }
};
export const LISTS = {
  words: { name: 'Title and description' },
  titles: { name: 'Titles only', hint: 'Short, for when you have many.' },
  pictures: { name: 'With small pictures', hint: 'Title, description and the article’s main picture.' }
};
const palette = (name, background, text, link, accent = link) => ({ name, colours: { background, text, link, accent } });
/** `link` is for links and buttons, `accent` for the contact band. The quieter shades come from these (public/assets/site.css). */
export const PALETTES = {
  green: palette('Green', '#ffffff', '#18201c', '#1f5b45'),
  blue: palette('Blue', '#ffffff', '#16181f', '#2340b8'),
  tomato: palette('Tomato', '#ffffff', '#1b1817', '#b9361a'),
  yellow: palette('Yellow', '#ffffff', '#1b1b18', '#1b1b18', '#f4c84a'),
  teal: palette('Teal', '#ffffff', '#172022', '#0e6470'),
  plum: palette('Plum', '#ffffff', '#201a1d', '#742c4a'),
  black: palette('Black', '#ffffff', '#1a1a1a', '#1a1a1a'),
  night: palette('Night', '#16181a', '#edefee', '#9fd3b8', '#24332d')
};
/** The typefaces the setup offers. Settings has them all. */
export const TYPEFACES = ['geist', 'inter', 'system'];
export const FIRST = { kind: 'practice', name: '', description: '', email: '', ...KINDS.practice.start, font: 'geist', palette: 'green' };

const words = md => ({ type: 'text', md });
const sample = (name, alt, w = 1200, h = 800) => ({ id: `sample-${name}`, w, h, alt });
const HANDS = sample('hands', 'Hands holding a clay pot of sprouting bulbs', 1200, 796);
const PATH = sample('path', 'A gravel path through tall grasses and pink flowers');
const PLANTING = sample('planting', 'A gloved hand beside a young tomato plant in a pot');
const TERRACE = sample('terrace', 'Low green plants beside stone steps', 800, 1000);
const POT = sample('pot', 'Muddy hands holding a small clay pot of soil', 800, 1000);
const BULB = sample('bulb', 'A hand putting a bulb into a pot of soil', 800, 1000);
const gallery = () => ({ type: 'gallery', pictures: [HANDS, PATH, PLANTING, TERRACE, POT, BULB], caption: '' });
const ABOUT = 'Write a few short paragraphs about yourself.';

/** The sample words for each page. They say what to write. */
export const pageDoc = {
  about: () => ({ blocks: [words(`${ABOUT}\n\n## Training and experience\n\n- Your qualification, and the year\n- A professional body you belong to`)] }),
  services: () => ({ blocks: [words('## Your first service\n\nWhat it is, who it is for, how long it takes and what it costs.\n\n## Your second service\n\nThe same again.')] }),
  work: () => ({ blocks: [words('Say what this work is in a sentence or two.'), gallery()] }),
  questions: () => ({ blocks: [words('## What happens the first time?\n\nWrite the answer as you would say it.\n\n## How long does it take?\n\nKeep each answer short.\n\n## What does it cost?\n\nPeople look for this, so give a price or a range.')] }),
  contact: ({ email = '' } = {}) => ({ blocks: [words('Tell people the best way to reach you and how soon you reply.'),
    ...(email ? [{ type: 'button', label: 'Send an email', href: email }] : [])] })
};

const ARTICLES = [
  ['first-article', 'Your first article', 'A sentence that makes someone want to read it.', PATH, [
    words('Start with the most useful thing you have to say. The first paragraph is a little larger, so people can tell at once whether to read on.\n\nThis article shows the parts you can use. Replace the words and pictures with your own, and remove the parts you don’t want. You can link to [another page](/articles/) from any word.\n\n## How to do one thing\n\n1. Say what to do first.\n2. Say what comes next.\n3. Say how to tell that it worked.'),
    { type: 'picture', picture: HANDS, caption: 'A caption says what a picture can’t.', size: 'text' },
    words('### What to remember\n\n- One short point\n- A second one\n- The one people forget'),
    { type: 'quote', text: 'A line worth remembering, in someone’s own words.', by: 'Who said it', size: 'large' },
    { type: 'gallery', pictures: [TERRACE, POT], caption: 'Two pictures go side by side.' },
    { type: 'preview', href: '/articles/second-article/', title: '', description: '', picture: null }
  ]],
  ['second-article', 'A question people often ask you', 'Answer it once here, then share the link.', HANDS, [words('Think of the question you hear most. Write down what you say when someone asks it.')]],
  ['third-article', 'Something you learned this year', 'A short story with one useful point.', BULB, [words('Say what happened, what you learned and what you would do now.')]]
];

/** Every page, article and the settings for these answers, in menu order: [{ id, kind, doc }]. */
export function build(answers, now = new Date()) {
  const { pages, home, email, layout } = answers;
  const has = name => pages.includes(name);
  const blog = has('articles');
  const journal = layout === 'journal';
  // What they said they do is the best first line. A long answer goes under a heading instead.
  const said = answers.description;
  const short = said.length <= 90;
  const intro = said && !short ? said : 'This is the first thing people read. Say who you help, what you help them with, and where you work.';
  const opening = {
    // A journal goes straight from its first line to the newest article.
    words: () => (journal && blog && intro !== said ? [] : [words(intro)]),
    beside: () => [{ type: 'split', side: 'right', picture: HANDS, md: `${intro}\n\nUse a photo of you, your room or your work.` }],
    wide: () => [{ type: 'picture', picture: PATH, caption: '', size: 'wide' }, words(intro)]
  };
  const more = (name, label) => (has(name) ? `\n\n[${label}](/${name}/)` : '');
  const part = {
    about: () => {
      const md = `## About me\n\n${ABOUT}${more('about', 'More about me')}`;
      return [journal ? { type: 'split', side: 'left', tint: true, picture: PLANTING, md } : words(md)];
    },
    offer: () => [words(`## What I offer\n\n### Your first service\n\nWhat it is and who it is for.\n\n### Your second service\n\nA few words are enough here.\n\n### Your third service\n\nRemove this one if you only have two.${more('services', 'See all services')}`)],
    work: () => [words(`## My work${more('work', 'See more of my work')}`), gallery()],
    featured: () => (blog ? [{ type: 'featured', heading: journal ? '' : 'Featured', post: '' }] : []),
    // The list of older ones shows by itself once there are enough articles.
    latest: () => (!blog ? [] : journal ? [{ type: 'articles', heading: '' }, { type: 'articles', heading: 'Older articles', list: 'titles' }]
      : [{ type: 'articles', heading: 'Latest articles' }]),
    quote: () => [{ type: 'quote', text: 'Put a sentence here from someone you worked with. Ask them first.', by: 'Their name', size: 'large' }],
    contact: () => (has('contact') || email
      ? [{ type: 'button', label: 'Get in touch', href: has('contact') ? '/contact/' : email }]
      : [words('## Get in touch\n\nWrite your email address or phone number here.')])
  };
  const day = back => new Date(now.getTime() - back * 86_400_000).toISOString().slice(0, 10);
  const inMenu = Object.keys(PAGES).filter(has);
  // The button to get in touch goes with the first words, or with the lines about you when there are none.
  const blocks = opening[answers.opening]();
  let place = blocks.length;
  // A journal shows its articles before it says who writes them.
  const parts = Object.keys(HOME).sort((a, b) => (journal ? (a === 'about') - (b === 'about') : 0));
  for (const name of parts) if (home.includes(name) && name !== 'contact') {
    blocks.push(...part[name]());
    if (!place && name === 'about') place = blocks.length;
  }
  if (home.includes('contact')) blocks.splice(has('contact') || email ? place || blocks.length : blocks.length, 0, ...part.contact());
  return [
    { id: 'settings', kind: 'settings', doc: {
      name: answers.name || 'Your name', description: answers.description || 'One sentence about what you do and who it is for.',
      email, layout, list: answers.list, font: answers.font, colours: PALETTES[answers.palette].colours
    } },
    { id: 'home', kind: 'page', doc: {
      title: 'Home', heading: (short ? said.replace(/\.$/, '') : answers.name) || 'Say what you do in one line', slug: '',
      blocks
    } },
    ...inMenu.filter(name => name !== 'articles').map(name => ({ id: name, kind: 'page', doc: { title: PAGES[name].name, slug: name, ...pageDoc[name](answers) } })),
    // The articles page is always there. Without a blog it is only left out of the menu.
    { id: 'articles', kind: 'page', doc: { title: 'Articles', slug: 'articles', inMenu: blog, blocks: [] } },
    ...(blog ? ARTICLES : []).map(([id, title, description, picture, blocks], index) => ({ id, kind: 'post', doc: {
      title, slug: id === 'first-article' ? 'your-first-article' : id, description, date: day(index * 7), picture, blocks
    } }))
  ].sort((a, b) => order(a, journal) - order(b, journal));
}
const MENU_ORDER = ['settings', 'home', ...Object.keys(PAGES)];
/** A journal's articles come first in its menu. */
const order = ({ id }, journal) => (journal && id === 'articles' ? 1.5 : MENU_ORDER.includes(id) ? MENU_ORDER.indexOf(id) : MENU_ORDER.length);

/** Answers from the browser, with anything unknown dropped. */
export function cleanAnswers(sent = {}) {
  const one = (value, options, fallback) => (typeof value === 'string' && Object.hasOwn(options, value) ? value : fallback);
  const some = (value, options) => Object.keys(options).filter(name => Array.isArray(value) && value.includes(name));
  const text = value => (typeof value === 'string' ? value.trim() : '');
  const pages = some(sent?.pages, PAGES);
  return {
    kind: one(sent?.kind, KINDS, 'practice'), name: text(sent?.name), description: text(sent?.description), email: link(text(sent?.email))?.startsWith('mailto:') ? text(sent.email) : '',
    // With one page there is no menu or list of articles, so only one layout suits it.
    pages, layout: pages.length ? one(sent?.layout, LAYOUTS, 'columns') : 'columns', opening: one(sent?.opening, OPENINGS, 'words'),
    home: some(sent?.home, HOME), list: one(sent?.list, LISTS, 'words'),
    font: text(sent?.font), palette: one(sent?.palette, PALETTES, 'green')
  };
}
