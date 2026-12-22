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
