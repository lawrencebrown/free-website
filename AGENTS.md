# Instructions for agents

This is a personal website with its own editing page, run by one Cloudflare Worker. The owner is probably not a developer and may only have a browser. Use plain words. Give them one step at a time, and never ask for a password or a token.

## If they don't have a website yet

Someone may ask you to help them set up their own website from `lawrencebrown/free-website`. Don't change any code. Follow **For the AI agent** in `README.md`: start with their two free accounts and guide them, one step at a time, until their website is live.

## What the owner does without you

Words, pictures, page order, colours and typeface are changed at `/admin/` on the live site. They are stored in Cloudflare, not in this repository. You can't read or change them from here.

- If the owner asks for new words, write them in Markdown for them to paste into a **Text** part at `/admin/`.
- Don't put the owner's words in `public/admin/setup.js`. It fills a new site once, and after that only previews show it.

## Change the design or the code

1. Work on a branch. A push to `main` goes live.
2. Run `npm ci`, then make the change. Most design changes only need `public/assets/site.css`.
3. Run `npm test`. Add or update a test when behaviour changes.
4. Look at the result. Copy `.dev.vars.example` to `.dev.vars`, set any 12-character password in it for this machine, and run `npm run dev`. If you have a browser, check 375px and 1280px wide.
   The site refuses to be shown inside another site, so the preview panel in Codex looks broken. Tell the owner to select **Open in browser** there.

   To test everything in a browser, run `test/browser.js`. The commands are at the top of that file. It sets up every kind of site, writes awkward words, checks each page on a phone and a computer, and saves pictures in `.wrangler/pictures/`. In Codex cloud, WebKit needs extra Linux packages, and Firefox may only start with its content sandbox turned off (`MOZ_DISABLE_CONTENT_SANDBOX=1`). If your environment limits internet access, allow `cdn.playwright.dev` for the browser download.
5. Open a pull request. Say what changed in plain words and include screenshots if you can. Cloudflare comments with a preview link when preview builds are on. The preview uses the sample content and has no editing page.
6. Let the owner merge it. Don't merge it yourself unless they ask you to.

## Update to a newer version

If the owner asks for the newest version of free-website, follow https://raw.githubusercontent.com/lawrencebrown/free-website/main/update/steps.md. Don't merge or copy the files by hand.

## Where things are

| Path | What it does |
| --- | --- |
| `src/index.js` | Addresses, security headers, pictures |
| `src/render.js` | The HTML of the public pages |
| `public/assets/site.css` | The look of the public pages. `DESIGN.md` explains the grid and the colours |
| `public/assets/fonts/`, `samples/` | The typefaces, and the photos on a new site |
| `public/assets/video.js` | Loads a YouTube video when someone presses play. The only script on the public pages |
| `src/icon.js`, `src/letters.js` | The website's icon: a letter in the owner's colours, until they choose a picture |
| `src/words.js` | The few words the website adds itself, in each language |
| `src/store.js` | The database: tables, drafts, publishing, backup |
| `src/api.js`, `src/auth.js` | What the editing page calls, and signing in |
| `src/markdown.js` | Markdown to safe HTML |
| `public/admin/` | The editing page. `model.js` is shared with the Worker. `icons.js` has the drawings |
| `public/admin/review.js` | What the editing page points out before search engines are let in |
| `public/admin/setup.js` | The first-time questions, and the sample pages and settings each answer makes. The Worker builds the site from it, and `src/starter.js` uses its first answers |
| `docs/` | The pictures in `README.md`. The website doesn't use them |
| `update/` | Brings an older website up to date. `steps.md` says how. `files.txt` lists every file in the project |

To add a new kind of block, change `BLOCKS` and `block()` in `public/admin/model.js`, `block()` in `src/render.js`, and `blockBody()`, `blank` and `summary` in `public/admin/admin.js`. Give it a drawing with the same name in `public/admin/icons.js`. If it holds words, make `isEmpty()` in `model.js` count them. If it shows articles, add it to `POSTS` in `src/store.js` too, or it will find none.

## Keep these true

- **Free, with no payment card.** Use only D1 and KV. R2 needs a card. The free plan allows 10 ms of processor time and 50 database queries per request.
- **Old content still opens.** The database and backups hold documents saved by earlier versions. `clean()` must accept them. Add columns and tables without removing any, because the database is only created once. A block it doesn't know is kept, not dropped.
- **Nothing unsafe is shown.** Everything the owner types goes through `escape()`, `link()` or `toHtml()`. Keep the content security policy, with no inline scripts or styles.
- **The setup never replaces the owner's words.** `applySetup()` only runs while nothing has been edited.
- **The owner can always get in.** `/admin/` answers at every address. Only visitors are sent to the main one, and it can only be chosen from a page open at that address.
- **A save never overwrites a newer one.** Every change sends the `rev` it was made from.
- **Older websites can update.** In the project itself, `update/files.txt` must list every file, and a test checks it. If `wrangler.jsonc` needs a change, `update/update.js` tells the agent.
- **No account details in the repository.** Leave database ids and secrets out of a copy that will be shared. Cloudflare may add ids to the owner's own copy. Leave those in place.
- **Private and light for visitors.** No trackers, cookies, fonts or scripts from other sites unless the owner asks for one and knows what it means.

If this checkout has a `.beads/` folder, track work with `bd` (run `bd prime`).
