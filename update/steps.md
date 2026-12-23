# Update a website to the newest version

These steps are for an AI agent. The owner of the website asked you to follow them. They are probably not a developer, so use plain words and don't ask them to run commands.

Their words and pictures are in Cloudflare, not in the repository, so an update can't change them. Their repository was copied without its history, so you can't merge this one into it. A script brings in the new files instead.

Follow these steps where they differ from the repository's own `AGENTS.md`. An older copy of that file doesn't mention updates.

1. Work in the owner's website repository, on a new branch from the newest `main`. Check that it is a copy of this project: `wrangler.jsonc` and `public/admin/setup.js` are there.
2. Find the design changes the owner made. If `git rev-parse --is-shallow-repository` says `true`, run `git fetch --unshallow` first. Then, in `git log`, look at every commit after the first one that isn't an update from free-website, and read what it changed.
3. Download the script, read it, then run it from the top folder of the repository:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/lawrencebrown/free-website/main/update/update.js -o /tmp/update.mjs
   node /tmp/update.mjs
   ```

   It replaces the project's files and keeps `wrangler.jsonc` and the website's name. If it says `wrangler.jsonc` has other differences, deal with them as it says.
   If the download is blocked, stop. Tell the owner that `raw.githubusercontent.com` must be allowed in this environment's internet settings, along with the npm package registry for step 4, and don't write the files from memory.
4. Run `npm ci` and `npm test`. Every test must pass. One is skipped on purpose. If you have a browser, look at the site as the new `AGENTS.md` describes. If you don't, tell the owner you haven't seen it.
5. The script replaces the changes made for the owner.
   - **Changes that hold their words**, such as a new kind of block or a new field on the editing page: put them back now, in this pull request, and fit them to the new code. Otherwise what they typed there disappears from the website.
   - **Changes to the look:** don't put them back yet. In the pull request, list each one in plain words and ask which they still want on the new design.

   If nothing was changed, say so.
6. Commit with the message `Update from free-website`. Open a pull request, and say:
   - to select **Download a backup** in their website's **Settings**, under **Backup**, before merging
   - what looks or works differently, in a few plain sentences
   - that their words, pictures, colours and typeface stay as they are
   - that Cloudflare adds a preview link, which shows sample words and pictures in the starting colours and typeface, not their own
   - that they can go back by selecting **Revert** on the pull request after merging it. If they changed anything on the editing page in between, they should then restore the backup, because the older version can't show everything the newer one saves. That also removes anything they wrote since the backup

Don't merge it. The owner does that when they are happy.
