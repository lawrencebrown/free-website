// First-time setup: the questions, and the pages, menu and settings each answer makes.
// The Worker builds the site from this, and draws the preview from it too, so they always match.
import { COLOURS, link } from './model.js';

/** Each kind of site starts with answers that suit it. The owner can change every one. */
export const KINDS = {
  practice: {
    name: 'A practice or small business', hint: 'What you offer, who you are and how to reach you.',
    start: { pages: ['about', 'services', 'articles', 'contact'], menu: 'top', opening: 'beside', home: ['offer', 'latest', 'contact'], list: 'words' }
  },
  writing: {
    name: 'Writing', hint: 'Your articles come first.',
    start: { pages: ['about', 'articles'], menu: 'side', opening: 'words', home: ['featured', 'latest'], list: 'words' }
  },
  work: {
    name: 'Pictures of your work', hint: 'For art, design, photography or making things.',
    start: { pages: ['work', 'about', 'contact'], menu: 'top', opening: 'wide', home: ['work', 'contact'], list: 'pictures' }
  },
  single: {
    name: 'One page', hint: 'Everything on a single page, with no menu.',
    start: { pages: [], menu: 'top', opening: 'beside', home: ['about', 'offer', 'contact'], list: 'words' }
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
export const MENUS = {
  top: { name: 'Along the top', hint: 'Suits most websites.' },
  side: { name: 'In a sidebar', hint: 'Your name, a line about you and the menu stay on the left. On a phone they go on top.' }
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
  contact: { name: 'A way to get in touch' }
};
export const LISTS = {
  words: { name: 'Title and description' },
  titles: { name: 'Titles only', hint: 'Short, for when you have many.' },
  pictures: { name: 'With pictures', hint: 'Two across. Each article needs a picture.' }
};
export const PALETTES = {
  white: { name: 'White', colours: COLOURS },
  paper: { name: 'Warm paper', colours: { background: '#faf6ef', text: '#2b2520', link: '#7a3b1d' } },
  blue: { name: 'White with blue links', colours: { background: '#ffffff', text: '#1f1f1f', link: '#0b57a4' } },
  dark: { name: 'Dark', colours: { background: '#191a1c', text: '#ececec', link: '#ececec' } }
};
export const FIRST = { kind: 'practice', name: '', description: '', email: '', ...KINDS.practice.start, font: 'system', palette: 'white' };

const words = md => ({ type: 'text', md });
const sample = { id: 'sample', w: 720, h: 400, alt: 'A drawing of a notebook and a pencil' };
const gallery = () => ({ type: 'gallery', pictures: Array(3).fill(sample) });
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
  ['first-article', 'Your first article', 'A sentence that makes someone want to read it.', 'Articles use the same parts as pages: text, pictures, galleries, quotes and buttons. Replace this one with your own.'],
  ['second-article', 'A question people often ask you', 'Answer it once here, then share the link.', 'Think of the question you hear most. Write down what you say when someone asks it.'],
  ['third-article', 'Something you learned this year', 'A short story with one useful point.', 'Say what happened, what you learned and what you would do now.']
];

/** Every page, article and the settings for these answers, in menu order: [{ id, kind, doc }]. */
export function build(answers, now = new Date()) {
  const { pages, home, email } = answers;
  const has = name => pages.includes(name);
  const blog = has('articles');
  // What they said they do is the best first line. A long answer goes under a heading instead.
  const said = answers.description;
  const short = said.length <= 90;
  const intro = said && !short ? said : 'This is the first thing people read. Say who you help, what you help them with, and where you work.';
  const opening = {
    words: () => [words(intro)],
    beside: () => [{ type: 'split', side: 'right', picture: sample, md: `${intro}\n\nUse a photo of you, your room or your work.` }],
    wide: () => [{ type: 'picture', picture: sample, caption: '', size: 'wide' }, words(intro)]
  };
  const more = (name, label) => (has(name) ? `\n\n[${label}](/${name}/)` : '');
  const part = {
    about: () => [words(`## About me\n\n${ABOUT}${more('about', 'More about me')}`)],
    offer: () => [words(`## What I offer\n\n- Your first service, in a few words\n- Your second service\n- Your third service${more('services', 'See all services')}`)],
    work: () => [words(`## My work${more('work', 'See more of my work')}`), gallery()],
    featured: () => (blog ? [{ type: 'featured', heading: 'Featured', post: '' }] : []),
    latest: () => (blog ? [{ type: 'articles', heading: 'Latest articles' }] : []),
    quote: () => [{ type: 'quote', text: 'Put a sentence here from someone you worked with. Ask them first.', by: 'Their name' }],
    contact: () => (has('contact') || email
      ? [{ type: 'button', label: 'Get in touch', href: has('contact') ? '/contact/' : email }]
      : [words('## Get in touch\n\nWrite your email address or phone number here.')])
  };
  const day = back => new Date(now.getTime() - back * 86_400_000).toISOString().slice(0, 10);
  const inMenu = Object.keys(PAGES).filter(has);
  return [
    { id: 'settings', kind: 'settings', doc: {
      name: answers.name || 'Your name', description: answers.description || 'One sentence about what you do and who it is for.',
      email, menu: answers.menu, list: answers.list, font: answers.font, colours: PALETTES[answers.palette].colours
    } },
    { id: 'home', kind: 'page', doc: {
      title: 'Home', heading: (short ? said.replace(/\.$/, '') : answers.name) || 'Say what you do in one line', slug: '',
      blocks: [...opening[answers.opening](), ...Object.keys(HOME).filter(name => home.includes(name)).flatMap(name => part[name]())]
    } },
    ...inMenu.filter(name => name !== 'articles').map(name => ({ id: name, kind: 'page', doc: { title: PAGES[name].name, slug: name, ...pageDoc[name](answers) } })),
    // The articles page is always there. Without a blog it is only left out of the menu.
    { id: 'articles', kind: 'page', doc: { title: 'Articles', slug: 'articles', inMenu: blog, blocks: [] } },
    ...(blog ? ARTICLES : []).map(([id, title, description, md], index) => ({ id, kind: 'post', doc: {
      title, slug: id === 'first-article' ? 'your-first-article' : id, description, date: day(index * 7), picture: sample, blocks: [words(md)]
    } }))
  ].sort((a, b) => order(a) - order(b));
}
const MENU_ORDER = ['settings', 'home', ...Object.keys(PAGES)];
const order = ({ id }) => (MENU_ORDER.includes(id) ? MENU_ORDER.indexOf(id) : MENU_ORDER.length);

/** Answers from the browser, with anything unknown dropped. */
export function cleanAnswers(sent = {}) {
  const one = (value, options, fallback) => (typeof value === 'string' && Object.hasOwn(options, value) ? value : fallback);
  const some = (value, options) => Object.keys(options).filter(name => Array.isArray(value) && value.includes(name));
  const text = value => (typeof value === 'string' ? value.trim() : '');
  const pages = some(sent?.pages, PAGES);
  return {
    kind: one(sent?.kind, KINDS, 'practice'), name: text(sent?.name), description: text(sent?.description), email: link(text(sent?.email))?.startsWith('mailto:') ? text(sent.email) : '',
    // With no pages there is no menu to put anywhere.
    pages, menu: pages.length ? one(sent?.menu, MENUS, 'top') : 'top', opening: one(sent?.opening, OPENINGS, 'words'),
    home: some(sent?.home, HOME), list: one(sent?.list, LISTS, 'words'),
    font: text(sent?.font), palette: one(sent?.palette, PALETTES, 'white')
  };
}
