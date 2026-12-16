// Pure helpers: turn a Telegram message into a post file. No network here, so it's testable.

const TZ = 'Asia/Kolkata';

// Date parts in IST, regardless of where the worker runs.
export function istParts(date) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const o = Object.fromEntries(f.formatToParts(date).map((p) => [p.type, p.value]));
  return { y: o.year, m: o.month, d: o.day, H: o.hour, M: o.minute, S: o.second };
}

export function isoIST(date) {
  const p = istParts(date);
  return `${p.y}-${p.m}-${p.d}T${p.H}:${p.M}:${p.S}+05:30`;
}

export function slugify(text, fallback = 'note') {
  const s = (text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 6)
    .join('-')
    .replace(/_/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 48)
    .replace(/-$/, '');
  return s || fallback;
}

// Telegram formatting (bold, links, ...) arrives as "entities" over plain text. Rebuild markdown.
const MARK = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  strikethrough: ['~~', '~~'],
  code: ['`', '`'],
  pre: ['\n```\n', '\n```\n'],
  blockquote: null, // handled per line below
};

export function entitiesToMarkdown(text = '', entities = []) {
  if (!entities.length) return text;
  const inserts = []; // [pos, order, str]
  for (const e of entities) {
    const start = e.offset, end = e.offset + e.length;
    if (e.type === 'text_link') {
      inserts.push([start, 1, '['], [end, 0, `](${e.url})`]);
    } else if (MARK[e.type]) {
      const [open, close] = MARK[e.type];
      inserts.push([start, 1, open], [end, 0, close]);
    }
  }
  // Apply from the end so earlier offsets stay valid. At equal positions, closers go after openers
  // when walking backwards (so they end up first in the output).
  inserts.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  let out = text;
  for (const [pos, , str] of inserts) out = out.slice(0, pos) + str + out.slice(pos);
  return out;
}

const URL_ONLY_LINE = /^\s*(https?:\/\/\S+)\s*$/;

// Build the post: { path, content, id, images: [{ path, fileId }] }.
// `photos` is a list of Telegram file ids, `text` already in markdown.
export function buildPost({ text = '', photos = [], date, draft = false, tag = '' }) {
  let body = text.trim();
  let title;
  let link;

  // "# Title" on the first line makes it a piece of writing.
  const m = body.match(/^#\s+(.+)\n?/);
  if (m) {
    title = m[1].trim();
    body = body.slice(m[0].length).trim();
  }

  // A URL on its own line (the last one) becomes the post's link card.
  const lines = body.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const u = lines[i].match(URL_ONLY_LINE);
    if (u) {
      link = u[1];
      lines.splice(i, 1);
      body = lines.join('\n').trim();
      break;
    }
  }

  const p = istParts(date);
  const fallback = photos.length ? 'photo' : link ? 'link' : 'note';
  const id = `${p.y}-${p.m}-${p.d}-${p.H}${p.M}${p.S}-${slugify(title || body, fallback)}${tag ? '-' + tag : ''}`;
  const images = photos.map((ph, i) => {
    const { fileId, ext = 'jpg', n } = typeof ph === 'string' ? { fileId: ph } : ph;
    return { fileId, path: `public/media/${p.y}/${p.m}/${id}-${n ?? i + 1}.${ext}` };
  });

  const fm = [`date: ${isoIST(date)}`];
  if (title) fm.push(`title: ${JSON.stringify(title)}`);
  if (images.length) fm.push(`images:\n${images.map((im) => `  - ${im.path.replace(/^public/, '')}`).join('\n')}`);
  if (link) fm.push(`link: ${JSON.stringify(link)}`);
  if (draft) fm.push('draft: true');

  return {
    id,
    path: `content/posts/${id}.md`,
    content: `---\n${fm.join('\n')}\n---\n${body ? body + '\n' : ''}`,
    images,
  };
}

// Add more images to an existing post file (Telegram albums arrive one photo per message).
export function addImages(content, newPaths, caption = '') {
  const [, fm, body] = content.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const items = newPaths.map((p) => `  - ${p.replace(/^public/, '')}`).join('\n');
  let newFm = /^images:/m.test(fm)
    ? fm.replace(/^(images:\n(?:  - .*\n?)*)/m, (blk) => blk.replace(/\n?$/, '\n') + items + '\n').replace(/\n$/, '')
    : `${fm}\nimages:\n${items}`;
  newFm = newFm.replace(/\n{2,}/g, '\n');
  // Album photos arrive concurrently; their file names end in the Telegram message id, so sort by it.
  newFm = newFm.replace(/^(images:\n)((?:  - .*\n?)*)/m, (_, head, list) => {
    const num = (l) => +(l.match(/-(\d+)\.\w+$/)?.[1] ?? 0);
    const lines = list.split('\n').filter(Boolean).sort((a, b) => num(a) - num(b));
    return head + lines.join('\n') + (list.endsWith('\n') ? '\n' : '');
  });
  const newBody = body.trim() || caption.trim();
  return `---\n${newFm}\n---\n${newBody ? newBody + '\n' : ''}`;
}

export function nowFile(text, date) {
  const p = istParts(date);
  return `---\nupdated: ${p.y}-${p.m}-${p.d}\n---\n${text.trim()}\n`;
}

// "/date 14 Mar 2025 rest…": the date (and optional HH:MM, IST) at the start of `text`.
// Accepts 14 Mar 2025, 14 March 2025, 14/03/2025, 14.03.2025 and 2025-03-14.
// Without a time it keeps the time of day from `now`, so posts on that day stay in sending order.
// Returns { date, rest } or null.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function parseBackdate(text, now = new Date()) {
  const m = text.match(/^\s*(?:(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})(?:\s+|[/.-])([a-z]{3,9}|\d{1,2})(?:\s+|[/.-]),?\s*(\d{4}))(?:(?:\s+|T|,\s*)(\d{1,2})[:.](\d{2}))?(?=\s|$)/i);
  if (!m) return null;
  let [, Y, Mo, D] = m;
  if (!Y) {
    [Y, D] = [m[6], m[4]];
    Mo = /^\d+$/.test(m[5]) ? m[5] : String(MONTHS.indexOf(m[5].slice(0, 3).toLowerCase()) + 1);
  }
  const t = istParts(now);
  const pad = (n) => String(n).padStart(2, '0');
  const [H, Mi, S] = m[7] ? [pad(m[7]), m[8], '00'] : [t.H, t.M, t.S];
  const iso = `${Y}-${pad(Mo)}-${pad(D)}T${H}:${Mi}:${S}+05:30`;
  const date = new Date(iso);
  if (isNaN(date) || isoIST(date) !== iso) return null; // 31 Feb, month 13, 25:00 ...
  return { date, rest: text.slice(m[0].length).trim() };
}

// Replace a post's body, keeping its front matter (used to add a caption after the photo).
export function setBody(content, body) {
  const [, fm] = content.match(/^---\n([\s\S]*?)\n---\n?/);
  return `---\n${fm}\n---\n${body.trim() ? body.trim() + '\n' : ''}`;
}

// Front matter and body of a post file, enough to decide whether it still wants a caption.
export function postInfo(content) {
  const [, fm = '', body = ''] = content.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/) ?? [];
  return { hasTitle: /^title:/m.test(fm), hasImages: /^images:/m.test(fm), body: body.trim() };
}

export function shortDate(date) {
  return date.toLocaleDateString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });
}
