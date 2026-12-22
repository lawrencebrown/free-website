// The owner's words are stored as Markdown. HTML typed into them is shown as text, never run.
import { Marked } from 'marked';
import { link as safeLink } from '../public/admin/model.js';

export const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

const markdown = new Marked({
  breaks: true,
  // HTML is only text here. Tables are off because the editing page can't show them,
  // so it would drop them on the next save.
  tokenizer: { html: () => undefined, tag: () => undefined, table: () => undefined },
  renderer: {
    html: ({ text }) => escape(text),
    checkbox: ({ checked }) => (checked ? '[x] ' : '[ ] '),
    // The page's own heading is the only h1.
    heading({ tokens, depth }) {
      const level = Math.min(Math.max(depth, 2), 3);
      return `<h${level}>${this.parser.parseInline(tokens)}</h${level}>\n`;
    },
    link({ href, tokens }) {
      const words = this.parser.parseInline(tokens);
      const url = safeLink(href);
      return url ? `<a href="${escape(url)}">${words}</a>` : words;
    },
    image: ({ text }) => escape(text)
  }
});

export const toHtml = text => markdown.parse(text);

const onlyLink = token => token.type === 'paragraph' && token.tokens.length === 1 && token.tokens[0].type === 'link';

/** Small headings that each have a short text can go side by side, as rows: { rows, rest }. Null when these can't. */
function asRows(tokens) {
  const rows = [];
  let rest = [];
  tokens = tokens.filter(token => token.type !== 'space');
  if (tokens.length > 1 && onlyLink(tokens.at(-1))) [tokens, rest] = [tokens.slice(0, -1), tokens.slice(-1)];
  for (const token of tokens) {
    if (token.type === 'heading') rows.push({ heading: token, words: [] });
    else if (rows.length && token.type === 'paragraph') rows.at(-1).words.push(token);
    else return null;
  }
  const short = ({ words }) => words.length && words.reduce((sum, token) => sum + token.raw.length, 0) <= 240;
  return rows.length > 1 && rows.every(short) ? { rows, rest } : null;
}

/** The words cut at each big heading: [{ heading, html }], as HTML. The first may have no heading. */
export function sections(text) {
  const parts = [{ heading: null, tokens: [] }];
  for (const token of markdown.lexer(text)) {
    if (token.type === 'heading' && token.depth <= 2) parts.push({ heading: token, tokens: [] });
    else parts.at(-1).tokens.push(token);
  }
  const html = tokens => markdown.parser(tokens);
  return parts.map(({ heading, tokens }) => {
    const found = heading && asRows(tokens);
    return {
      heading: heading ? html([heading]).trim() : '',
      html: found ? `<ul class="rows">${found.rows.map(row => `<li>${html([row.heading])}<div>${html(row.words)}</div></li>`).join('')}</ul>${html(found.rest)}` : html(tokens).trim(),
      rows: !!found
    };
  }).filter(part => part.heading || part.html);
}
