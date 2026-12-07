// Telegram -> ksriv.in. Send the bot a message or photo; it commits a post to the site's repo,
// and the GitHub Pages build publishes it about a minute later.
//
// Secrets (wrangler secret put ...): TELEGRAM_TOKEN, WEBHOOK_SECRET, GITHUB_TOKEN
// Vars (wrangler.toml): OWNER_ID, GITHUB_REPO, GITHUB_BRANCH, SITE_URL

import { GitHub } from './github.js';
import { buildPost, addImages, entitiesToMarkdown, nowFile } from './post.js';

const HELP = `Send me anything and it goes on the site.

• text: a note
• photo(s) + caption: a photo post (albums work)
• first line "# Title": a piece of writing
• a URL on its own line: becomes the post's link

/now <text>: update the "now" line
/draft <text>: save without publishing
/undo: delete the latest post
/id: show your Telegram id`;

const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === 'GET' && url.pathname === '/') return new Response('ok');
    // One-time: point Telegram at this worker. Uses the stored token, so it never leaves Cloudflare.
    if (request.method === 'POST' && url.pathname === '/setup') {
      if (request.headers.get('x-setup-key') !== env.WEBHOOK_SECRET) return new Response('forbidden', { status: 403 });
      const call = (m, body) => fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/${m}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}),
      }).then((r) => r.json());
      const me = await call('getMe');
      const hook = await call('setWebhook', {
        url: `${url.origin}/telegram`, secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ['message', 'edited_message'], drop_pending_updates: true,
      });
      await call('setMyCommands', { commands: [
        { command: 'now', description: 'update the "now" line' },
        { command: 'draft', description: 'save without publishing' },
        { command: 'undo', description: 'delete the latest post' },
        { command: 'help', description: 'how this works' },
      ] });
      return Response.json({ bot: me.result?.username, webhook: hook });
    }
    if (request.method !== 'POST' || url.pathname !== '/telegram') return new Response('not found', { status: 404 });
    if (request.headers.get('x-telegram-bot-api-secret-token') !== env.WEBHOOK_SECRET) {
      return new Response('forbidden', { status: 403 });
    }

    const update = await request.json();
    // Answer Telegram straight away; do the work after, so slow commits never trigger retries.
    ctx.waitUntil(handle(update, env).catch((e) => console.error(e)));
    return new Response('ok');
  },
};

async function handle(update, env) {
  const tg = telegram(env);
  const msg = update.message;
  if (update.edited_message) {
    return tg.reply(update.edited_message, "Edits don't sync. Send /undo and post it again.");
  }
  if (!msg) return;

  const text = msg.text ?? msg.caption ?? '';
  const entities = msg.entities ?? msg.caption_entities ?? [];

  if (text.startsWith('/id') || (text.startsWith('/start') && !env.OWNER_ID)) {
    return tg.reply(msg, `Your Telegram id is ${msg.from.id}. Put it in OWNER_ID.`);
  }
  if (String(msg.from?.id) !== String(env.OWNER_ID)) return; // only you can post

  const gh = new GitHub({ token: env.GITHUB_TOKEN, repo: env.GITHUB_REPO, branch: env.GITHUB_BRANCH });
  const author = { name: 'ksriv bot', email: 'kshitijsriv@users.noreply.github.com' };
  const site = env.SITE_URL.replace(/\/$/, '');

  try {
    const [, cmd, rest = ''] = text.match(/^\/(\w+)(?:@\w+)?\s*([\s\S]*)$/) ?? [];

    if (cmd === 'start' || cmd === 'help') return tg.reply(msg, HELP);

    if (cmd === 'now') {
      if (!rest.trim()) return tg.reply(msg, 'Usage: /now what you are up to');
      await gh.commit(async () => ({
        message: 'now: ' + rest.trim().slice(0, 60),
        files: [{ path: 'content/now.md', content: nowFile(rest, new Date(msg.date * 1000)) }],
      }), author);
      return tg.reply(msg, `Updated "now". Live in about a minute.`);
    }

    if (cmd === 'undo') {
      const done = await gh.commit(async ({ list, read }) => {
        const latest = (await list('content/posts')).filter((n) => n.endsWith('.md')).sort().at(-1);
        if (!latest) return null;
        const path = `content/posts/${latest}`;
        const content = (await read(path)) ?? '';
        const images = [...content.matchAll(/^\s+- (\/media\/\S+)$/gm)].map((m) => 'public' + m[1]);
        return {
          message: `undo: ${latest}`,
          removed: content,
          files: [path, ...images].map((p) => ({ path: p, delete: true })),
        };
      }, author);
      if (!done) return tg.reply(msg, 'Nothing to undo.');
      const body = done.removed.replace(/^---[\s\S]*?---\n?/, '').trim();
      return tg.reply(msg, `Deleted the latest post${body ? `:\n\n${body.slice(0, 300)}` : ' (photo)'}.`);
    }

    if (cmd && cmd !== 'draft') return tg.reply(msg, `Unknown command /${cmd}.\n\n${HELP}`);

    // A post. Work out its images first.
    const draft = cmd === 'draft';
    let markdown = entitiesToMarkdown(text, entities);
    if (draft) markdown = markdown.replace(/^\/draft(@\w+)?\s*/, '');

    let photo = null;
    if (msg.photo?.length) photo = { fileId: msg.photo.at(-1).file_id, ext: 'jpg' };
    else if (msg.document) {
      const ext = IMAGE_TYPES[msg.document.mime_type];
      if (!ext) return tg.reply(msg, `I can't post a ${msg.document.mime_type || 'file like that'}. Send images as photos (or JPEG/PNG files).`);
      photo = { fileId: msg.document.file_id, ext };
    }
    if (!markdown.trim() && !photo) return tg.reply(msg, "I can only post text and photos for now.");

    const date = new Date(msg.date * 1000);
    const imageSha = photo ? await gh.blob(await tg.download(photo.fileId)) : null;

    // Albums arrive as one message per photo sharing a media_group_id: gather them into one post.
    const tag = msg.media_group_id ? 'g' + BigInt(msg.media_group_id).toString(36).slice(-5) : '';

    const result = await gh.commit(async ({ list, read }) => {
      if (tag) {
        const existing = (await list('content/posts')).find((n) => n.endsWith(`-${tag}.md`));
        if (existing) {
          const path = `content/posts/${existing}`;
          const current = await read(path);
          const count = (current.match(/^\s+- \/media\//gm) ?? []).length;
          const [, y, m] = existing.match(/^(\d{4})-(\d{2})/);
          const imgPath = `public/media/${y}/${m}/${existing.replace(/\.md$/, '')}-${count + 1}.${photo.ext}`;
          return {
            message: `post: add photo to ${existing}`,
            id: existing.replace(/\.md$/, ''),
            appended: true,
            files: [
              { path: imgPath, sha: imageSha },
              { path, content: addImages(current, [imgPath], markdown) },
            ],
          };
        }
      }
      const post = buildPost({ text: markdown, photos: photo ? [photo] : [], date, draft, tag });
      return {
        message: `post: ${post.id}`,
        id: post.id,
        files: [
          ...post.images.map((im) => ({ path: im.path, sha: imageSha })),
          { path: post.path, content: post.content },
        ],
      };
    }, author);

    if (result.appended) return; // one confirmation per album is enough
    const link = `${site}/p/${result.id}/`;
    return tg.reply(msg, draft ? `Saved as a draft (not shown on the site): ${result.id}` : `Posted. Live in about a minute:\n${link}`);
  } catch (e) {
    console.error(e);
    return tg.reply(msg, `That didn't work: ${String(e.message).slice(0, 300)}`);
  }
}

function telegram(env) {
  const api = (method, body) =>
    fetch(`https://api.telegram.org/bot${env.TELEGRAM_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).then((r) => r.json());

  return {
    reply: (msg, text) => api('sendMessage', {
      chat_id: msg.chat.id, text, reply_parameters: { message_id: msg.message_id }, link_preview_options: { is_disabled: true },
    }),
    async download(fileId) {
      const r = await api('getFile', { file_id: fileId });
      if (!r.ok) throw new Error(`Telegram getFile: ${r.description}`);
      const res = await fetch(`https://api.telegram.org/file/bot${env.TELEGRAM_TOKEN}/${r.result.file_path}`);
      if (!res.ok) throw new Error(`Telegram download: ${res.status}`);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}
