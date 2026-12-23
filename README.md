# Free Website

A small website for one person: a few pages, articles and pictures, with its own editing page. It is free to run, and you set it up in your browser. There is nothing to install.

You get:

- The pages you choose, such as About, Services, Work, Articles and Contact. You can rename, reorder, add or remove them later.
- A menu along the top or in a sidebar, and a home page with the parts you pick.
- Text, pictures, pictures beside text, galleries, quotes, buttons, YouTube videos and link previews to build pages from.
- An editing page at `/admin/`. Your changes stay private until you select **Publish**. Then they are live at once.
- Words in any language. The few the website adds itself, such as **Contact** and the months in dates, are in English.
- No adverts, no cookies for your visitors and no tracking.

## Set it up

Allow about 20 minutes. You need an email address and somewhere safe to save a password.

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

You then see a page of technical messages. You don't need to read them. After about a minute, every stage along the top has a green tick, ending with **Deploying**. Select **Overview**, then **Visit**. If it says **No URLs enabled** and there is no **Visit** button, nothing is wrong. Wait a minute and reload the page.

That is your website. Its address ends in `workers.dev`. Bookmark it.

### 3. Make it yours

1. Open your website and select **Set up my website** at the top. Sign in with your password. The editing page is at your address with `/admin/` on the end, so bookmark that too.
2. Answer a few questions: what the site is for, which pages you want, the layout, what is on the home page, and the colours. You see your website change as you choose. Select **Create my website** at the end.
3. Open **Pages**, then **Home**. The sample words say what to write. Change them, choose a picture and select **Publish**.
4. Do the same for the other pages, and for **Articles** if you chose them.
5. Open **Settings** to add your phone number and links, then select **Publish**.

You can go through the questions again until you change something. After that, the layout, article list, colours and typeface are in **Settings**, and **New page** offers the same ready-made pages.

Search engines can't list the site while you work on it. When it is ready, open **Settings**, tick **Let Google and other search engines show this site**, and publish.

### Get help as you go

Paste this into Claude or ChatGPT if you want to be guided through it:

> Read https://github.com/lawrencebrown/free-website and help me set up my website. I can only use a browser. Give me one step at a time and wait for me to say it worked. Never ask me for a password.

## Write with Claude or ChatGPT

Ask for the words, copy the answer, and paste it into a **Text** box on the editing page. Headings, bold, links and lists are kept. For example:

> Write the About page for my website. I am a [job] in [place] and I help [people] with [problem]. Ask me what you need to know first. Use short, plain sentences and don't make anything up.

## Write articles in Obsidian (optional)

Skip this if you are happy with the editing page. [Obsidian](https://obsidian.md) is a free writing app that keeps your notes on your own computer or phone. You have to install it, so it won't suit a computer where you can't add apps.

1. [Install Obsidian](https://obsidian.md/download).
2. On your website, open `/admin/`, then **Settings**. Under **Write in Obsidian**, select **Download a ready vault**. A vault is a folder of notes.
3. Unzip the file and move the `Website articles` folder somewhere you will keep it, such as Documents.
4. In Obsidian, choose **Open folder as vault** and pick that folder. When it asks, select **Trust author and enable plugins**.
5. Back in your website's **Settings**, select **Make a connection code** and copy it.
6. In Obsidian, open **Settings**, then **Free Website** near the bottom of the list. Paste the code and select **Connect**.

Then use the globe on the left:

- **Get articles from the website** brings your articles in as notes.
- **New article** starts one. Drop pictures into the note, each on its own line.
- **Send as a draft** saves it privately on your website, with a preview.
- **Publish** makes it live.

Nothing is sent until you choose one of the last two. Words between `%%` marks stay private. Tables can't be shown on the website. If you change the same article in both places, you keep both versions and choose.

The connection code can read, add and change articles, including ones you haven’t published, and add pictures. It can’t do anything else. Treat it like a password. To turn it off, select **Disconnect** in **Settings** on your website.

Do you already have a vault? Select **Download only the plugin**, unzip it, and put the `free-website` folder in your vault's `.obsidian/plugins` folder. Then turn it on in **Settings**, **Community plugins**.

To update the plugin later, download it again and replace only `main.js` and `manifest.json` in that folder. Leave `data.json`, which remembers your articles. Then restart Obsidian. If you use the same vault on two devices, let it finish syncing before you write.

## Change the design with Claude or Codex

You don't need this to set up your website. You can change words, pictures, colours and the typeface on the editing page. For anything else, ask an AI agent that works in the cloud. It changes the code in your GitHub account, and you approve the change before it goes live.

1. Open [Claude Code](https://claude.ai/code) or [Codex](https://chatgpt.com/codex/cloud) in your browser and sign in. Claude Code needs a paid Claude plan. Check that your ChatGPT plan includes Codex. If you see a page that offers a download, you don't need it. Select **Log in** instead.
2. Connect GitHub if it asks, and give it access to your website's repository only. If you connected GitHub before you made this website, add the new repository: on GitHub, open [Installed GitHub Apps](https://github.com/settings/installations), select **Configure** beside **Claude** or **ChatGPT Codex Connector**, choose your website under **Select repositories**, then **Save**.
3. In Claude Code, choose that repository. In Codex, leave **Default environment** as it is and name your repository in the message. Then say what you want. For example:

   > In my GitHub repository `your-name/your-website`, make the headings larger and put my name in the middle at the top. Show me pictures of the result on a phone and a computer, then open a pull request.

4. Open the pull request on GitHub. After a minute or so, Cloudflare adds a comment with a **Preview** link. The preview shows the new design with sample words, because it can't touch your real website. If there is no link, open your website in Cloudflare, then **Settings**, **Build**, **Branch control**, and tick **Enable Preview Builds**.
5. If you like it, select **Merge pull request**. Your website changes a few minutes later. If you don't, ask for changes or close it.

Your words and pictures are not in GitHub, so a design change can't overwrite them.

## Get a newer version

Your website doesn't change when this project does. If you want what has been added since you made yours, ask the same AI agent. There is no need to update if you are happy with it.

1. In your website's **Settings**, select **Download a backup**.
2. Set up Claude Code or Codex as in steps 1 to 3 above. Then paste this, with your own repository's name:

   > In my GitHub repository `your-name/your-website`, follow the steps at https://raw.githubusercontent.com/lawrencebrown/free-website/main/update/steps.md to update my website. Then open a pull request and tell me what will change.

3. Look at the preview. It shows sample words in the starting colours, not your own. Then select **Merge pull request**. For a few minutes the website can look mixed up while Cloudflare changes it over. Wait, then reload the page.

Your words, pictures, colours and settings stay as they are. Design changes an agent made for you are replaced, so it lists them and asks which you still want. To go back, open the pull request on GitHub, select **Revert** and merge the new pull request it makes. If you changed anything on the editing page since the update, restore your backup too. That also removes anything you wrote since the backup.

If the agent says it can't download the files, open its environment settings, allow internet access to `raw.githubusercontent.com`, and ask again in a new chat.

## Look after it

- **Back it up.** In **Settings**, select **Download a backup**. Do it after any big change.
- **Undo a change.** Open the page, select **Earlier versions**, choose one and publish.
- **Change your password, or if you forget it.** In Cloudflare, open **Workers & Pages**, choose your website, then **Settings**, **Variables and Secrets**. Edit `ADMIN_PASSWORD` and deploy. This signs you out everywhere. If you use Obsidian, make a new connection code afterwards.
- **Use your own web address.** You pay a yearly fee for the name, and nothing else changes. Buy it from [Cloudflare](https://dash.cloudflare.com/?to=/:account/domains/register), then open your website in **Workers & Pages**, **Settings**, **Domains & Routes**, and add it as a custom domain.

## What free covers

These are Cloudflare's free limits in December 2026. A personal website uses a small part of them. If you reach one, that part of the website stops until the next day. You are not charged.

| | Free each day |
| --- | --- |
| Pages and pictures shown | 100,000 |
| Pictures added | About 500 |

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
