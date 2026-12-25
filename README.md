# Free Website

A small website for one person: a few pages, articles and pictures, with its own editing page. It is free to run, and you set it up in your browser. There is nothing to install.

## Start here

Copy this and paste it into [Claude](https://claude.ai), [ChatGPT](https://chatgpt.com) or another AI agent that can open web pages:

```text
Read https://github.com/lawrencebrown/free-website
and help me set up my own free website.
I'm starting from scratch and I can only use a browser.
Help me make the accounts I need, then guide me until my website is live.
Give me one step at a time and wait for me to say it worked.
Never ask me for a password.
```

It takes you through everything, starting with two free accounts. Allow about 20 minutes. You need an email address and somewhere safe to save a password.

Would you rather do it without an agent? [Follow the steps yourself](#set-it-up).

## What you get

| Your website | The page where you edit it |
| --- | --- |
| ![A gardener’s home page, with a heading, a few words, a Get in touch button and a large photo](docs/website.webp) | ![The same home page being edited: a list of its parts on the left, and on the right the photo and the words of the part that is open](docs/editing-page.webp) |

- The pages you choose, such as About, Services, Work, Articles and Contact. You can rename, reorder, add or remove them later.
- A menu along the top or in a sidebar, and a home page with the parts you pick.
- Text, pictures, pictures beside text, galleries, quotes, buttons, YouTube videos and link previews to build pages from.
- An editing page at `/admin/`. Your changes stay private until you select **Publish**. Then they are live at once.
- Words in any language. The website adds a few itself, such as **Contact** and the months in dates. Choose from 18 languages under **Settings**, then **Language**. In any other language, those few stay in English.
- No adverts, no cookies for your visitors and no tracking.

## Set it up

These are the steps your agent follows with you. You can also follow them on your own.

### 1. Make two free accounts

1. [Sign up for GitHub](https://github.com/signup). It keeps the code of your website.
2. [Sign up for Cloudflare](https://dash.cloudflare.com/sign-up). It runs your website. Stay on the free plan. You don't need to add a payment card.

Open the confirmation email from each one before you go on.

### 2. Create your website

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/lawrencebrown/free-website)

1. Select the button above and sign in to Cloudflare.
2. Under **Git account**, choose your GitHub account. If it isn't there, choose **New GitHub connection** and follow the steps.
3. Tick **Create private Git repository**, so only you can see your copy of the code.
4. In **Project name**, enter a name such as `sam-jones`. It becomes part of your web address.
5. Check that **Select KV namespace** and **Select D1 database** both say **+ Create new**. They store your pictures and your words. If you have made a website like this before, Cloudflare may choose the old one's storage, and changing one website would then change the other. Choose **+ Create new** instead, and give each a new name, such as your project name.
6. Scroll down to **ADMIN_PASSWORD** and enter a new password of at least 12 characters. Save it in your password manager. You will use it to edit your website.
7. Leave all the other boxes as they are and select **Deploy**.

You then see a page of technical messages. You don't need to read them. After about a minute, every stage along the top has a green tick, ending with **Deploying**. Select **Overview**, then **Visit**. If it says **No URLs enabled** and there is no **Visit** button, nothing is wrong. Wait a minute and reload the page. If your website says **There is nothing here yet**, wait a few seconds and reload that too.

That is your website. Its address ends in `workers.dev`. Bookmark it.

### 3. Make it yours

1. Open your website and select **Set up my website** at the top. Sign in with your password. The editing page is at your address with `/admin/` on the end, so bookmark that too.
2. Answer a few questions: what the site is for, which pages you want, the layout, what is on the home page, and the colours. You see your website change as you choose. Select **Create my website** at the end.
3. Open **Pages**, then **Home**. A page is a list of parts. Open one to change it, and drag its dots to move it. The sample words say what to write. When you have changed them and chosen a picture, select **Publish**.
4. Do the same for the other pages, and for **Articles** if you chose them. The sample articles are on your website until you change or delete them. The lists say which ones are **still the sample words**.
5. Open **Settings** to add your phone number and links, then select **Publish**.

You can go through the questions again until you change something. After that, the layout, article list, colours and typeface are in **Settings**, and **New page** offers the same ready-made pages.

When someone shares a link to a page, it shows the page's first picture. For your home page you can choose one in **Settings**, then **Sharing picture**.

Your website's icon is the first letter of its name. To use a picture instead, open **Settings**, then **Icon**.

Search engines can't list the site while you work on it. When it is ready, [help people find it](#help-people-find-it).

### For the AI agent

If someone asked you to help them set up their website from this page, lead them through steps 1 to 3 above. They have probably never used GitHub or Cloudflare.

- **Begin with the accounts.** Say in a sentence or two what will happen, then ask whether they already have a GitHub or a Cloudflare account. Help them make the ones they are missing, one at a time, and check that they opened each confirmation email.
- **Give one step per message.** Include the full link, name the button to select, and say what they should see next. Then wait for their reply.
- **They do the signing in and the selecting.** Don't ask for a password, a code from an email, a token or access to their accounts. They choose `ADMIN_PASSWORD` themselves and save it before they select **Deploy**. If they send you a screenshot, remind them to leave passwords out of it.
- **They can't see the button on this page from your chat.** For step 2, give them this link: https://deploy.workers.cloudflare.com/?url=https://github.com/lawrencebrown/free-website
- **Go through the Cloudflare form one box at a time.** Take care with **Create private Git repository** and the two **+ Create new** boxes.
- **If their screen doesn't match these steps,** ask what they see. Don't guess, and don't send them to a paid plan or ask them to add a payment card.
- **Don't write or change any code.** Setting up needs none, and there is nothing to install.
- **Carry on after it is live.** Ask for their web address, take them to `/admin/` on it, and help them answer the questions. Then offer to write the words for each page. Ask about them first, and don't make anything up.
- **Finish properly.** Check that they have published, bookmarked both addresses and saved their password. Ask whether they want search engines to show the website. If they do, take them through [Help people find it](#help-people-find-it). Then tell them they can ask an agent to redesign it, as described under [Change the design](#change-the-design-with-claude-or-codex).

## Write with Claude or ChatGPT

Ask for the words, copy the answer, and paste it into a **Text** part on the editing page. Headings, bold, links and lists are kept. For example:

> Write the About page for my website. I am a [job] in [place] and I help [people] with [problem]. Ask me what you need to know first. Use short, plain sentences and don't make anything up.

## Change the design with Claude or Codex

You don't need this to set up your website. You can change words, pictures, colours and the typeface on the editing page. For anything else, ask an AI agent that works in the cloud. It changes the code in your GitHub account, and you approve the change before it goes live.

1. Open [Claude Code](https://claude.ai/code) or [Codex](https://chatgpt.com/codex/cloud) in your browser and sign in. Claude Code needs a paid Claude plan. Check that your ChatGPT plan includes Codex. If you see a page that offers a download, you don't need it. Select **Log in** instead.
2. Connect GitHub if it asks, and give it access to your website's repository only. If you connected GitHub before you made this website, add the new repository: on GitHub, open [Installed GitHub Apps](https://github.com/settings/installations), select **Configure** beside **Claude** or **ChatGPT Codex Connector**, choose your website under **Select repositories**, then **Save**. Do this again for each website you make.
3. In Claude Code, choose that repository. In Codex, leave **Default environment** as it is and name your repository in the message. Then say what you want. For example:

   > In my GitHub repository `your-name/your-website`, make the headings larger and put my name in the middle at the top. Show me pictures of the result on a phone and a computer, then open a pull request.

4. Open the pull request on GitHub. After a minute or so, Cloudflare adds a comment with a **Preview** link. The preview shows the new design with sample words, because it can't touch your real website. If there is no link, open your website in Cloudflare, then **Settings**, **Build**, **Branch control**, and tick **Enable Preview Builds**.
5. If you like it, select **Merge pull request**. Your website changes a few minutes later. If you don't, ask for changes or close it.

Your words and pictures are not in GitHub, so a design change can't overwrite them.

## Get a newer version

Your website doesn't change when this project does. If you want what has been added since you made yours, ask the same AI agent. There is no need to update if you are happy with it.

1. In your website's **Settings**, open **Backup** and select **Download a backup**.
2. Set up Claude Code or Codex as in steps 1 to 3 above. Then paste this, with your own repository's name:

   > In my GitHub repository `your-name/your-website`, follow the steps at https://raw.githubusercontent.com/lawrencebrown/free-website/main/update/steps.md to update my website. Then open a pull request and tell me what will change.

3. Look at the preview. It shows sample words in the starting colours, not your own. Then select **Merge pull request**. For a few minutes the website can look mixed up while Cloudflare changes it over. Wait, then reload the page.

Your words, pictures, colours and settings stay as they are. Changes an agent made to the design are replaced, so it lists them and asks which you still want. New parts it added to the editing page are kept. To go back, open the pull request on GitHub, select **Revert** and merge the new pull request it makes. If you changed anything on the editing page since the update, restore your backup too. That also removes anything you wrote since the backup.

If the agent says it can't download the files, open its environment settings, allow internet access to `raw.githubusercontent.com`, and ask again in a new chat.

## Help people find it

If you want [your own web address](#use-your-own-web-address), set that up first.

1. On the editing page, open **Settings**, then **Search engines**. It lists pages that still have sample words, or a picture with no description. Put those right first. Under **Name and description**, write one short sentence about what you do and say whether the name belongs to a person or a business. Then go back and tick **Let Google and other search engines show this site** and publish.
2. Open [Google Search Console](https://search.google.com/search-console) and sign in with a Google account. It is free. Choose **URL prefix** and enter your website's address, starting with `https://`.
3. Google asks you to prove the website is yours. Choose **HTML tag** and copy the whole tag.
4. Go back to **Settings**, **Search engines**, paste it under **Code from Google**, and publish. Then select **Verify** in Search Console. Leave the code there afterwards.
5. In Search Console, open **Sitemaps**, enter `sitemap.xml` and submit it. This tells Google about all your pages.

It can take days or weeks for a new website to show in Google. For Bing, sign in to [Bing Webmaster Tools](https://www.bing.com/webmasters) and import your website from Search Console.

If people visit you or you travel to them, also make a free [Google Business Profile](https://www.google.com/business/). That is what puts a business on the map.

## Use your own web address

You pay a yearly fee for the name, and nothing else changes.

1. Buy it from [Cloudflare](https://dash.cloudflare.com/?to=/:account/domains/register).
2. Open your website in **Workers & Pages**, then **Settings**, **Domains & Routes**, and add the name as a custom domain, such as `sam-jones.com`.
3. Add it a second time with `www.` in front, such as `www.sam-jones.com`. Without this, people who type `www` find nothing.
4. Open the editing page at the address you want people to see, such as `https://sam-jones.com/admin/`, and sign in. Open **Settings**, then **Web address**, tick the box to make it the main address, and publish.

Your other addresses now lead to that one, so search engines see one website and not three copies. If you ever give the name up, turn this off first.

## Look after it

- **Back it up.** In **Settings**, open **Backup** and select **Download a backup**. Do it after any big change.
- **Undo a change.** Open the page, then **More**, and select **Earlier versions**. Choose one and publish.
- **Change your password, or if you forget it.** In Cloudflare, open **Workers & Pages**, choose your website, then **Settings**, **Variables and Secrets**. Edit `ADMIN_PASSWORD` and deploy. This signs you out everywhere.

## What free covers

These are Cloudflare's free limits in December 2026. A personal website uses a small part of them. If you reach one, that part of the website stops until the next day. You are not charged.

| | Free each day |
| --- | --- |
| Pages and pictures shown | 100,000 |
| Pictures added | About 500, or fewer on a day you publish many pages with a new picture |

With a lot of articles, pages that list them can be shown less often: about 10,000 times a day with 200 articles.

You can keep up to 500 MB of words and 1 GB of pictures, which is around 2,000 photos.

## For developers

One Cloudflare Worker with no framework and no build step. Text is in D1 and pictures are in KV.

```sh
npm ci
cp .dev.vars.example .dev.vars   # then set a password of 12 characters or more
npm run dev
npm test
```

[AGENTS.md](AGENTS.md) explains how the code is laid out. [DESIGN.md](DESIGN.md) has the design rules. MIT licence.
