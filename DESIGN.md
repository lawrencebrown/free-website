# Design

The website starts from three layouts on one grid. The owner chooses the layout, the colours and the typeface.

| | Website | Editing page |
| --- | --- | --- |
| Typeface | Geist. The owner can choose Inter, the one on each visitor's device, Warm or Rounded | System sans-serif |
| Type sizes | 16, 18, 24, 32, 40, 48, 56 | 14, 16, 24 |
| Weight | Regular. Bold only where the owner makes it bold | Regular, and medium for names, labels and buttons |
| Colours | Eight sets, or the owner's own four colours | Greys only. Words: `#1a1a1a`, `#4a4a4a`, `#6b6b6b`. White boxes on `#f7f7f7` |
| Spacing | 4, 8, 12, 16, 24, 32, 48, 64. Sections on a home page are 128 apart | 4, 8, 16, 24, 32, 48, and 12 inside a control |
| Corners | 4px on buttons, 8px on link previews. Pictures are square, or 8px in a journal | 8px, and 4px for things inside a box |
| Widths | Page 1152px, text 640px | Lists 816px, an open part 720px, a group of settings 640px |
| Breakpoints | 600px and 960px | 900px |

## The grid

From 960px there are 12 columns with 24px between them and at least 64px at each side. Below that, everything is in one column.

| Layout | How it uses the columns |
| --- | --- |
| Columns | Names of sections in 1–4, everything else in 5–12. The menu starts at 5, and so do the words of an article. The page ends with a band in the owner's colour |
| Journal | Newest article: picture in 1–8, words in 9–12. Others: date in 1–3, title from 4, picture in 11–12. An article sits in 3–10, with its main picture across all 12 |
| Sidebar | Name and menu in 1–4, the page in 5–12 |

- Big headings in a page's text start a section. Small headings with a sentence or two each become rows, with a thin line above each row.
- A button straight after words sits under those words.
- An article's first paragraph is larger when it is short.

## Colours

Four are stored: background, text, links and buttons, and the contact band. `src/render.js` works out the words that go on top of a colour. `public/assets/site.css` mixes the quiet text, thin lines and tinted areas from the four. The eight sets are `PALETTES` in `public/admin/setup.js`. Every pair has at least 4.5:1 contrast, and a test checks it.

## The editing page

- **On a computer** the menu is down the side. A page or article has its parts in a list on the left and the open one on the right. Settings works the same way.
- **On a phone** the menu is along the bottom. A list fills the screen, and what you open from it takes its place, with an arrow to go back.
- Things that can be put in another order have six dots to drag. The same dots work with the arrow keys, and a part's ••• menu has **Move up** and **Move down**, so nobody has to drag.
- What is chosen in a menu or list has a grey background, never an underline. A chosen answer has a dark border.

## Rules

- One main button on each screen.
- Buttons on the website have words, not icons. On the editing page an icon can stand beside words. Only common ones stand alone (back, remove, move, ••• and the formatting), and each has a name that is read out.
- On the website, dates are plain text and there are no chips.
- No gradients or cards inside cards. Only what floats has a shadow: a menu, a dialog and the thing being dragged.
- Controls are at least 44px tall on phones.
- Nothing loads from another site until a visitor asks for it. A video waits for someone to press play.

The typefaces are in `public/assets/fonts/` with their licences. The sample photos and their sources are in `public/assets/samples/`.
