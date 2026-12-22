// Turns what is in a text box (HTML from the browser, or pasted from Word or Google Docs) into Markdown.
// It keeps headings, bold, italic, links, lists and code, and drops the rest of the styling.

const BLOCK = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'HR', 'TABLE', 'TBODY', 'THEAD', 'TR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'FIGURE', 'DL', 'DT', 'DD']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'HEAD', 'TITLE', 'META', 'LINK']);
const isBlock = node => node.nodeType === 1 && BLOCK.has(node.nodeName.toUpperCase());

// Characters that would otherwise be read as formatting. An underscore inside a word never is,
// and escaping it would break email addresses.
const escapeText = text => text.replace(/[\\`*~[\]<]|(?<!\w)_|_(?!\w)/g, '\\$&').replace(/&(?=#?\w+;)/g, '\\&');
const escapeStart = line => line.replace(/^(\s*)([#>+=|-])/, '$1\\$2').replace(/^(\s*\d+)([.)])(?=\s|$)/, '$1\\$2');
const safeUrl = href => href.trim().replace(/[\s\\<>]/g, encodeURIComponent).replace(/\(/g, '%28').replace(/\)/g, '%29');

/** The most backticks in a row, plus one, so the words can hold some themselves. */
const ticks = (text, least) => '`'.repeat(Math.max(least, ...(text.match(/`+/g) ?? []).map(run => run.length + 1)));
function codeText(text) {
  const mark = ticks(text, 1);
  const space = /^`|`$/.test(text) ? ' ' : '';
  return mark + space + text + space + mark;
}

/** The words of a code box as they look, whether its lines end with a newline, a <br> or a <div>. */
const codeLines = node => [...node.childNodes].reduce((all, child) => {
  if (child.nodeType === 3) return all + child.textContent;
  if (child.nodeName.toUpperCase() === 'BR') return `${all}\n`;
  const words = codeLines(child);
  return isBlock(child) ? `${all}${all && !all.endsWith('\n') ? '\n' : ''}${words.replace(/\n$/, '')}\n` : all + words;
}, '');

/** The words in a node as a flat list of runs: { text, bold, italic, code, href }. A line break is '\n'. */
function runsIn(node, style = {}) {
  if (node.nodeType === 3) return [{ ...style, text: node.textContent.replace(/\u200b/g, '').replace(/[\s\u00a0]+/g, ' ') }];
  if (node.nodeType !== 1) return [];
  const name = node.nodeName.toUpperCase();
  if (SKIP.has(name)) return [];
  if (name === 'BR') return [{ text: '\n' }];
  const css = node.getAttribute('style') ?? '';
  const weight = css.match(/font-weight:\s*(\w+)/)?.[1];
  const heavy = weight ? weight === 'bold' || Number(weight) >= 600 : ['B', 'STRONG'].includes(name);
  const slanted = /font-style:\s*italic/.test(css) || (['I', 'EM'].includes(name) && !/font-style:\s*normal/.test(css));
  const code = style.code || name === 'CODE';
  const href = style.href || (name === 'A' && node.getAttribute('href')) || '';
  // Code has no bold or italic: their marks don't work beside a backtick and a letter.
  return [...node.childNodes].flatMap(child => runsIn(child, { bold: !code && (style.bold || heavy), italic: !code && (style.italic || slanted), code, href }));
}

const sameStyle = (a, b) => !a.bold === !b.bold && !a.italic === !b.italic && !a.code === !b.code && (a.href || '') === (b.href || '');
function merge(runs) {
  const out = [];
  for (const run of runs) {
    if (!run.text) continue;
    if (out.length && sameStyle(out.at(-1), run)) out.at(-1).text += run.text; else out.push({ ...run });
  }
  return out;
}

/** Spaces, and punctuation that touches a letter, can't be at the edge of bold or italic in Markdown. Move them out. */
function trimSpaces(runs) {
  const out = [];
  for (const run of merge(runs)) {
    if (!run.bold && !run.italic && !run.code) { out.push(run); continue; }
    const [, before, middle, after] = run.text.match(/^(\s*)([\s\S]*?)(\s*)$/);
    out.push({ href: run.href, text: before }, { ...run, text: middle }, { href: run.href, text: after });
  }
  return merge(out);
}
function trimEdges(runs) {
  const list = trimSpaces(runs);
  const plain = run => !run.bold && !run.italic && !run.code;
  for (let i = 1; i < list.length; i++) {
    const [a, b] = [list[i - 1], list[i]];
    if ((a.href || '') !== (b.href || '') || plain(a) === plain(b) || a.code || b.code) continue;
    if (plain(a) && /[^\s\p{P}\p{S}]$/u.test(a.text)) {
      const edge = b.text.match(/^[\p{P}\p{S}]+/u)?.[0] ?? '';
      a.text += edge; b.text = b.text.slice(edge.length);
    }
    if (plain(b) && /^[^\s\p{P}\p{S}]/u.test(b.text)) {
      const edge = a.text.match(/[\p{P}\p{S}]+$/u)?.[0] ?? '';
      b.text = edge + b.text; a.text = a.text.slice(0, a.text.length - edge.length);
    }
  }
  return trimSpaces(list);
}

// An invisible space, dropped again by runsIn(). Written like this it counts as punctuation, which ends one mark and starts the next.
const GAP = '&#8203;';
/** Joins pieces so the marks of one can't run into the marks of the next. */
const join = pieces => pieces.filter(Boolean).reduce((all, piece) =>
  all + (/(^|[^\\])(\\\\)*\*$/.test(all) && piece.startsWith('*') ? GAP : '') + piece, '');

function group(runs, key, draw) {
  const groups = [];
  for (const run of runs) {
    if (groups.length && (groups.at(-1)[0][key] || '') === (run[key] || '')) groups.at(-1).push(run); else groups.push([run]);
  }
  return groups.map(part => draw(part, part[0][key]));
}
/** Each run gets its own marks. Nested ones that touch inside a word can be read two ways. */
const styled = runs => join(runs.map(run => {
  const mark = '*'.repeat((run.bold ? 2 : 0) + (run.italic ? 1 : 0));
  return mark + (run.code ? codeText(run.text) : escapeText(run.text)) + mark;
}));

// A bare web address becomes a proper link, so its symbols survive.
const ADDRESS = /((?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?'’”)\]*_])/gi;
const linkAddresses = runs => runs.flatMap(run => (run.href || run.code ? [run] : run.text.split(ADDRESS).map((text, index) =>
  (index % 2 ? { ...run, text, href: /^www/i.test(text) ? `https://${text}` : text } : { ...run, text }))));

function inline(runs) {
  const lines = [[]];
  for (const run of linkAddresses(merge(runs))) {
    run.text.split('\n').forEach((text, index) => { if (index) lines.push([]); lines.at(-1).push({ ...run, text }); });
  }
  return lines.map(line => {
    let out = '';
    for (const [words, href] of group(trimEdges(line), 'href', (part, url) => [styled(part), url])) {
      if (href && words.trim()) out = `${out.replace(/!$/, '\\!')}[${words}](${safeUrl(href)})`;
      else out = join([out, words]);
    }
    return escapeStart(out.trim());
  }).join('\n').replace(/^\n+|\n+$/g, '');
}

const indent = (text, by) => text.split('\n').map((line, i) => (i && line ? by + line : line)).join('\n');

function listItem(node, marker) {
  const parts = blocks(node);
  return marker + indent(parts.join('\n'), ' '.repeat(marker.length));
}

/** The Markdown blocks inside a node. Loose words between blocks become paragraphs. */
function blocks(node) {
  const out = [];
  let run = [];
  const flush = () => { const words = inline(run); if (words) out.push(words); run = []; };
  for (const child of node.childNodes) {
    if (!isBlock(child)) {
      // A wrapper such as Google Docs' <b> or a <span> can hold whole paragraphs.
      if (child.nodeType === 1 && [...child.childNodes].some(isBlock)) { flush(); out.push(...blocks(child)); }
      else run.push(...runsIn(child));
      continue;
    }
    flush();
    const name = child.nodeName.toUpperCase();
    if (/^H[1-6]$/.test(name)) {
      const words = inline([...child.childNodes].flatMap(part => runsIn(part)).map(run => ({ ...run, bold: false, text: run.text.replace('\n', ' ') })));
      if (words) out.push(`${Number(name[1]) <= 2 ? '##' : '###'} ${words.replace(/(#+)$/, '\\$1')}`);
    } else if (name === 'UL' || name === 'OL') {
      let number = Number(child.getAttribute('start')) || 1;
      const items = [];
      let marker = '- ';
      for (const part of child.childNodes) {
        const kind = part.nodeName.toUpperCase();
        if (kind === 'LI') {
          marker = name === 'OL' ? `${number++}. ` : '- ';
          items.push(listItem(part, marker));
        }
        // Some browsers put a nested list beside its item instead of inside it.
        else if ((kind === 'UL' || kind === 'OL') && items.length) {
          const space = ' '.repeat(marker.length);
          items[items.length - 1] += `\n${space}${indent(blocks({ childNodes: [part] }).join('\n'), space)}`;
        }
      }
      if (items.length) out.push(items.join('\n'));
    } else if (name === 'BLOCKQUOTE') {
      const words = blocks(child).join('\n\n');
      if (words) out.push(words.split('\n').map(line => (line ? `> ${line}` : '>')).join('\n'));
    } else if (name === 'PRE') {
      const words = codeLines(child).replace(/\n$/, '');
      const mark = ticks(words, 3);
      if (words.trim()) out.push(`${mark}\n${words}\n${mark}`);
    } else if (name === 'HR') out.push('---');
    else if (name === 'TR') {
      const words = [...child.childNodes].map(cell => blocks(cell).join(' ')).filter(Boolean).join(' – ');
      if (words) out.push(words);
    } else out.push(...blocks(child));
  }
  flush();
  return out;
}

export const toMarkdown = node => blocks(node).join('\n\n');
