import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

// In-memory fake of the GitHub Git Data API + Telegram, enough to run the worker end to end.
function fakes() {
  const commits = { c0: { files: { 'content/now.md': '---\nupdated: 2026-01-01\n---\nold\n' } } };
  let head = 'c0', n = 0;
  const blobs = {}, trees = {};
  const sent = [], menus = [];
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status });
  const b64 = (s) => Buffer.from(s).toString('base64');

  globalThis.fetch = async (url, init = {}) => {
    url = String(url);
    const body = init.body ? JSON.parse(init.body) : null;
    const method = init.method ?? 'GET';
    if (url.includes('api.telegram.org/file/')) return new Response(new Uint8Array([1, 2, 3]));
    if (url.includes('api.telegram.org')) {
      if (url.endsWith('/getFile')) return json({ ok: true, result: { file_path: 'photos/x.jpg' } });
      if (url.endsWith('/sendMessage')) { sent.push(body.text); return json({ ok: true }); }
      if (url.endsWith('/setMyCommands')) { menus.push(body.commands.map((c) => c.command)); return json({ ok: true }); }
    }
    const p = url.replace('https://api.github.com/repos/o/r', '');
    await new Promise((r) => setTimeout(r, Math.random() * 5)); // let requests interleave
    if (p === '/git/ref/heads/master') return json({ object: { sha: head } });
    if (p.startsWith('/git/commits/')) return json({ tree: { sha: 't-' + p.split('/').pop() } });
    if (p === '/git/blobs') { const sha = 'b' + n++; blobs[sha] = body.content; return json({ sha }); }
    if (p === '/git/trees') {
      const base = commits[body.base_tree.slice(2)].files;
      const files = { ...base };
      for (const e of body.tree) {
        if (e.sha === null) delete files[e.path];
        else files[e.path] = e.content ?? `<blob ${e.sha}>`;
      }
      const sha = 'tree' + n++; trees[sha] = files; return json({ sha });
    }
    if (p === '/git/commits' && method === 'POST') {
      const sha = 'c' + ++n; commits[sha] = { files: trees[body.tree], parent: body.parents[0], message: body.message, date: new Date(Date.now()).toISOString() }; return json({ sha });
    }
    if (p === '/git/refs/heads/master') {
      if (commits[body.sha].parent !== head) return json({ message: 'not fast forward' }, 422);
      head = body.sha; return json({});
    }
    if (p.startsWith('/commits?')) {
      const out = [];
      for (let c = head; commits[c]?.message; c = commits[c].parent) {
        out.push({ sha: c, commit: { message: commits[c].message, committer: { date: commits[c].date } } });
      }
      return json(out);
    }
    const [, path, ref] = p.match(/^\/contents\/(.*)\?ref=(.*)$/) ?? [];
    if (path) {
      const files = commits[ref === 'master' ? head : ref].files;
      if (files[path] !== undefined) return json({ content: b64(files[path]) });
      const names = Object.keys(files).filter((f) => f.startsWith(path + '/')).map((f) => ({ name: f.slice(path.length + 1) }));
      return names.length ? json(names) : json({}, 404);
    }
    throw new Error('unexpected ' + method + ' ' + url);
  };
  return { files: () => commits[head].files, sent, menus, posts: () => Object.keys(commits[head].files).filter((k) => k.startsWith('content/posts/')) };
}

const env = { TELEGRAM_TOKEN: 't', WEBHOOK_SECRET: 's', GITHUB_TOKEN: 'g', GITHUB_REPO: 'o/r', GITHUB_BRANCH: 'master', OWNER_ID: '42', SITE_URL: 'https://ksriv.in', ALBUM_WAIT_MS: '30' };

async function send(message, from = 42) {
  const waits = [];
  const res = await worker.fetch(new Request('https://bot/telegram', {
    method: 'POST',
    headers: { 'x-telegram-bot-api-secret-token': 's' },
    body: JSON.stringify({ message: { message_id: 1, chat: { id: from }, from: { id: from }, date: Date.parse("2026-12-07T11:30:05Z") / 1000, ...message } }),
  }), env, { waitUntil: (p) => waits.push(p) });
  assert.equal(res.status, 200);
  await Promise.all(waits);
}

test('note, album, now, undo, stranger', async () => {
  const f = fakes();

  await send({ text: 'hello *world*', entities: [{ type: 'bold', offset: 6, length: 7 }] });
  let posts = Object.keys(f.files()).filter((k) => k.startsWith('content/posts/'));
  assert.equal(posts.length, 1);
  assert.match(f.files()[posts[0]], /hello \*\*\*world\*\*\*/);
  assert.match(f.sent.at(-1), /Posted\. .*\nhttps:\/\/ksriv\.in\/p\/2026-12-07-170005-hello-world\/$/);

  // An album of three, arriving concurrently.
  await Promise.all([
    send({ message_id: 11, media_group_id: '13800000000000001', photo: [{ file_id: 'a' }], caption: 'Lodhi Garden' }),
    send({ message_id: 12, media_group_id: '13800000000000001', photo: [{ file_id: 'b' }] }),
    send({ message_id: 13, media_group_id: '13800000000000001', photo: [{ file_id: 'c' }] }),
  ]);
  posts = Object.keys(f.files()).filter((k) => k.startsWith('content/posts/'));
  assert.equal(posts.length, 2, posts.join());
  const album = posts.find((p) => p.includes('-g'));
  const content = f.files()[album];
  assert.equal((content.match(/- \/media\//g) ?? []).length, 3, content);
  assert.match(content, /Lodhi Garden/);
  assert.equal(Object.keys(f.files()).filter((k) => k.startsWith('public/media/')).length, 3);

  await send({ text: '/now reading about bus bunching' });
  assert.match(f.files()['content/now.md'], /updated: 2026-12-07\n---\nreading about bus bunching/);

  await send({ text: '/undo' });
  assert.equal(Object.keys(f.files()).filter((k) => k.startsWith('public/media/')).length, 0, 'album images removed');
  assert.equal(Object.keys(f.files()).filter((k) => k.startsWith('content/posts/')).length, 1);

  const before = JSON.stringify(f.files());
  await send({ text: 'spam' }, 7);
  assert.equal(JSON.stringify(f.files()), before);

  await send({ document: { file_id: 'd', mime_type: 'application/pdf' } });
  assert.match(f.sent.at(-1), /can't post/);
});

test('caption after a photo, backdated posts, undo of a backdated post', async () => {
  const f = fakes();

  await send({ photo: [{ file_id: 'p' }] });
  assert.match(f.sent.at(-1), /Caption\?/);
  await send({ text: 'Sunset over the Yamuna' });
  assert.match(f.sent.at(-1), /Added the caption/);
  assert.equal(f.posts().length, 1);
  assert.match(f.files()[f.posts()[0]], /images:[\s\S]*---\nSunset over the Yamuna\n$/);

  // Once it has a caption, the next text is its own note.
  await send({ text: 'unrelated thought' });
  assert.equal(f.posts().length, 2);

  // A photo with a caption doesn't ask.
  await send({ photo: [{ file_id: 'q' }], caption: 'Lodhi' });
  assert.doesNotMatch(f.sent.at(-1), /Caption\?/);

  // Too late: after the window a text is a new note.
  await send({ photo: [{ file_id: 'r' }] });
  const n = f.posts().length;
  const realNow = Date.now;
  Date.now = () => realNow() + 10 * 60 * 1000;
  try { await send({ text: 'later note' }); } finally { Date.now = realNow; }
  assert.equal(f.posts().length, n + 1);

  // ...but replying to the bot's message still works.
  const photoPost = f.posts().find((p) => p.includes('photo') && !/---\n\S/.test(f.files()[p].split('---').slice(-1)[0]) && !f.files()[p].includes('Sunset') && !f.files()[p].includes('Lodhi'));
  const id = photoPost.replace('content/posts/', '').replace('.md', '');
  await send({ text: 'Late caption', reply_to_message: { from: { is_bot: true }, text: `Posted. Live in about a minute:\nhttps://ksriv.in/p/${id}/` } });
  assert.match(f.files()[photoPost], /Late caption/);

  // An album without a caption asks once, after the album has arrived.
  const asked = f.sent.filter((t) => /Caption\?/.test(t)).length;
  await Promise.all([
    send({ message_id: 14, media_group_id: '13800000000000002', photo: [{ file_id: 'a' }] }),
    send({ message_id: 15, media_group_id: '13800000000000002', photo: [{ file_id: 'b' }] }),
  ]);
  assert.equal(f.sent.filter((t) => /Caption\?/.test(t)).length, asked + 1);

  // Backdated.
  await send({ text: '/date 14 Mar 2025 Holi at home' });
  assert.match(f.sent.at(-1), /Dated 14 Mar 2025/);
  const holi = f.posts().find((p) => p.includes('holi'));
  assert.match(holi, /content\/posts\/2025-03-14-170005-holi-at-home\.md/);
  assert.match(f.files()[holi], /date: 2025-03-14T17:00:05\+05:30\n---\nHoli at home\n/);

  await send({ photo: [{ file_id: 'h' }], caption: '/date 2025-03-15 18:30 Colours' });
  const colours = f.posts().find((p) => p.includes('2025-03-15-183000'));
  assert.ok(colours, f.posts().join());
  assert.match(f.files()[colours], /images:\n  - \/media\/2025\/03\//);

  await send({ text: '/date someday' });
  assert.match(f.sent.at(-1), /^Usage: \/date/);

  // /undo removes the backdated photo just sent, not the newest-dated file.
  const count = f.posts().length;
  await send({ text: '/undo' });
  assert.equal(f.posts().length, count - 1);
  assert.ok(!f.posts().includes(colours));
});

test('/essay, stacked /draft /date /essay, /help refreshes the menu', async () => {
  const f = fakes();
  const body = (needle) => f.files()[f.posts().find((p) => p.includes(needle))];

  await send({ text: '/essay Why buses bunch\nBecause the one in front picks up everyone.' });
  assert.match(body('why-buses-bunch'), /title: "Why buses bunch"\n---\nBecause the one in front picks up everyone\.\n$/);

  await send({ text: '/draft /date 2 Jan 2025 /essay Old draft\nText.' });
  const old = body('old-draft');
  assert.match(old, /date: 2025-01-02T17:00:05\+05:30/);
  assert.match(old, /title: "Old draft"/);
  assert.match(old, /draft: true/);
  assert.match(f.sent.at(-1), /Saved as a draft[\s\S]*Dated 2 Jan 2025/);

  await send({ text: '/draft # Titled draft\nBody' });
  assert.match(body('titled-draft'), /title: "Titled draft"[\s\S]*draft: true/);

  await send({ text: '/essay' });
  assert.match(f.sent.at(-1), /^Usage: \/essay/);

  await send({ text: '/help' });
  assert.ok(f.menus.at(-1).includes('essay'));
});
