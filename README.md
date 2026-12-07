# ksriv.in

A small site that's easy to post to. Astro builds it, GitHub Pages hosts it, and a Telegram bot writes to it.

## Posting

**From your phone:** message the Telegram bot.

| send | becomes |
|---|---|
| any text | a note |
| photo(s), optional caption | a photo post (albums become one post) |
| first line `# Title` | a piece of writing (listed under /writing) |
| a URL on its own line | the post's link |
| `/now reading X` | the "now" line on the homepage |
| `/draft …` | saved, not shown |
| `/undo` | deletes the latest post |

Share from Apple Notes, or forward from WhatsApp, straight to the bot.

**From the laptop:** add a file to `content/posts/` and push.

```md
---
date: 2026-12-07T17:00:00+05:30
title: Optional title          # makes it "writing"
images: [/media/2026/12/x.jpg] # files in public/media
link: https://example.com      # optional
draft: true                    # optional
---
Markdown body.
```

Each push to `master` deploys in about a minute (`.github/workflows/deploy.yml`).

## Local

```sh
npm install
npm run dev     # http://localhost:4321 (drafts are shown in dev)
```

## The bot (`bot/`)

A Cloudflare Worker. Telegram calls it; it commits to this repo through the GitHub API.

```sh
cd bot
npm test
npx wrangler login
npx wrangler secret put TELEGRAM_TOKEN   # from @BotFather
npx wrangler secret put WEBHOOK_SECRET   # any random string
npx wrangler secret put GITHUB_TOKEN     # fine-grained, this repo, Contents: read & write
npx wrangler deploy
curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  -d url=https://ksriv-bot.<you>.workers.dev/telegram \
  -d secret_token=<WEBHOOK_SECRET> \
  -d 'allowed_updates=["message","edited_message"]'
```

Then send the bot `/id`, put the number in `OWNER_ID` in `bot/wrangler.toml`, and `npx wrangler deploy` again. Only that account can post.
