import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

// In-memory fake of the GitHub Git Data API + Telegram, enough to run the worker end to end.
function fakes() {
  const commits = { c0: { files: { 'content/now.md': '---\nupdated: 2026-01-01\n---\nold\n' } } };
  let head = 'c0', n = 0;
  const blobs = {}, trees = {};
  const sent = [];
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
      const sha = 'c' + ++n; commits[sha] = { files: trees[body.tree], parent: body.parents[0] }; return json({ sha });
    }
    if (p === '/git/refs/heads/master') {
      if (commits[body.sha].parent !== head) return json({ message: 'not fast forward' }, 422);
      head = body.sha; return json({});
    }
    const [, path, ref] = p.match(/^\/contents\/(.*)\?ref=(.*)$/) ?? [];
    if (path) {
      const files = commits[ref].files;
      if (files[path] !== undefined) return json({ content: b64(files[path]) });
      const names = Object.keys(files).filter((f) => f.startsWith(path + '/')).map((f) => ({ name: f.slice(path.length + 1) }));
      return names.length ? json(names) : json({}, 404);
    }
    throw new Error('unexpected ' + method + ' ' + url);
  };
  return { files: () => commits[head].files, sent };
}

const env = { TELEGRAM_TOKEN: 't', WEBHOOK_SECRET: 's', GITHUB_TOKEN: 'g', GITHUB_REPO: 'o/r', GITHUB_BRANCH: 'master', OWNER_ID: '42', SITE_URL: 'https://ksriv.in' };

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
    send({ media_group_id: '13800000000000001', photo: [{ file_id: 'a' }], caption: 'Lodhi Garden' }),
    send({ media_group_id: '13800000000000001', photo: [{ file_id: 'b' }] }),
    send({ media_group_id: '13800000000000001', photo: [{ file_id: 'c' }] }),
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
