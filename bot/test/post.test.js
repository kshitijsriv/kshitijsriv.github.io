import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPost, addImages, entitiesToMarkdown, slugify, nowFile, isoIST } from '../src/post.js';

const date = new Date('2026-12-07T11:30:05Z'); // 17:00:05 IST

test('IST timestamps', () => {
  assert.equal(isoIST(date), '2026-12-07T17:00:05+05:30');
});

test('plain note', () => {
  const p = buildPost({ text: 'Chai at the depot, buses idling.', date });
  assert.equal(p.path, 'content/posts/2026-12-07-170005-chai-at-the-depot-buses-idling.md');
  assert.equal(p.content, '---\ndate: 2026-12-07T17:00:05+05:30\n---\nChai at the depot, buses idling.\n');
});

test('title makes writing', () => {
  const p = buildPost({ text: '# Why ETAs are hard\n\nBecause traffic.', date });
  assert.match(p.content, /title: "Why ETAs are hard"/);
  assert.match(p.content, /---\nBecause traffic\.\n$/);
  assert.match(p.id, /why-etas-are-hard$/);
});

test('trailing URL becomes link', () => {
  const p = buildPost({ text: 'Good read on GTFS\nhttps://example.com/a', date });
  assert.match(p.content, /link: "https:\/\/example.com\/a"/);
  assert.match(p.content, /---\nGood read on GTFS\n$/);
});

test('photo post', () => {
  const p = buildPost({ text: 'Lodhi Garden', photos: ['f1', 'f2'], date });
  assert.deepEqual(p.images.map((i) => i.path), [
    `public/media/2026/12/${p.id}-1.jpg`,
    `public/media/2026/12/${p.id}-2.jpg`,
  ]);
  assert.match(p.content, new RegExp(`images:\\n  - /media/2026/12/${p.id}-1.jpg\\n  - /media/2026/12/${p.id}-2.jpg`));
});

test('photo without caption gets fallback slug', () => {
  assert.match(buildPost({ photos: ['f'], date }).id, /-photo$/);
});

test('draft flag', () => {
  assert.match(buildPost({ text: 'x', date, draft: true }).content, /draft: true/);
});

test('addImages appends to an album', () => {
  const p = buildPost({ photos: ['a'], date });
  const out = addImages(p.content, ['public/media/2026/12/x-2.jpg'], 'caption later');
  assert.match(out, /images:\n  - \/media\/2026\/12\/.*-1\.jpg\n  - \/media\/2026\/12\/x-2\.jpg\n---\ncaption later\n$/);
});

test('addImages keeps existing caption and other frontmatter', () => {
  const start = '---\ndate: 2026-12-07T17:00:05+05:30\nimages:\n  - /media/a.jpg\nlink: "https://x.y"\n---\nhello\n';
  const out = addImages(start, ['public/media/b.jpg'], 'ignored');
  assert.equal(out, '---\ndate: 2026-12-07T17:00:05+05:30\nimages:\n  - /media/a.jpg\n  - /media/b.jpg\nlink: "https://x.y"\n---\nhello\n');
});

test('entities to markdown', () => {
  const text = 'see this link and bold';
  const md = entitiesToMarkdown(text, [
    { type: 'text_link', offset: 4, length: 9, url: 'https://a.b' },
    { type: 'bold', offset: 18, length: 4 },
  ]);
  assert.equal(md, 'see [this link](https://a.b) and **bold**');
});

test('nested entities at same position', () => {
  const md = entitiesToMarkdown('hey', [
    { type: 'bold', offset: 0, length: 3 },
    { type: 'italic', offset: 0, length: 3 },
  ]);
  assert.ok(md === '***hey***' || md === '***hey***'.replace('***', '**' + '*'), md);
});

test('slugify', () => {
  assert.equal(slugify('Hello, World! Ça va?'), 'hello-world-ca-va');
  assert.equal(slugify('🚌🚌'), 'note');
});

test('now file', () => {
  assert.equal(nowFile(' reading Seeing Like a State ', date), '---\nupdated: 2026-12-07\n---\nreading Seeing Like a State\n');
});

import { parseBackdate } from '../src/post.js';
test('parseBackdate', () => {
  const now = new Date('2026-12-07T11:30:05Z'); // 17:00:05 IST
  const iso = (t) => { const r = parseBackdate(t, now); return r && [r.date.toISOString(), r.rest]; };
  assert.deepEqual(iso('14 Mar 2025 hello'), ['2025-03-14T11:30:05.000Z', 'hello']);
  assert.deepEqual(iso('14 March 2025'), ['2025-03-14T11:30:05.000Z', '']);
  assert.deepEqual(iso('2025-03-14 18:30 tea'), ['2025-03-14T13:00:00.000Z', 'tea']);
  assert.deepEqual(iso('14/03/2025 x'), ['2025-03-14T11:30:05.000Z', 'x']);
  assert.deepEqual(iso('1.1.2024'), ['2024-01-01T11:30:05.000Z', '']);
  assert.equal(parseBackdate('31 Feb 2025', now), null);
  assert.equal(parseBackdate('tomorrow', now), null);
  assert.equal(parseBackdate('14 Foo 2025', now), null);
});
