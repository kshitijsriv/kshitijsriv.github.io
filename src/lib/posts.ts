import { getCollection, type CollectionEntry } from 'astro:content';

export type Post = CollectionEntry<'posts'>;
export type Kind = 'writing' | 'photo' | 'note';

const TZ = 'Asia/Kolkata';

export async function getPosts(): Promise<Post[]> {
  const all = await getCollection('posts', (p) => import.meta.env.DEV || !p.data.draft);
  return all.sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
}

export function kind(p: Post): Kind {
  if (p.data.title) return 'writing';
  if (p.data.images.length) return 'photo';
  return 'note';
}

export const url = (p: Post) => `/p/${p.id}/`;

export function dayKey(d: Date) {
  return d.toLocaleDateString('en-CA', { timeZone: TZ }); // 2026-12-07
}

export function dayLabel(d: Date) {
  return d.toLocaleDateString('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function timeLabel(d: Date) {
  return d.toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
}

export function shortDate(d: Date) {
  return d.toLocaleDateString('en-GB', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });
}

export function groupByDay(posts: Post[]) {
  const groups: { key: string; label: string; posts: Post[] }[] = [];
  for (const p of posts) {
    const key = dayKey(p.data.date);
    const last = groups.at(-1);
    if (last?.key === key) last.posts.push(p);
    else groups.push({ key, label: dayLabel(p.data.date), posts: [p] });
  }
  return groups;
}

export function excerpt(p: Post, n = 220) {
  const text = (p.body ?? '')
    .replace(/^#{1,6} .*$/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > n ? text.slice(0, n).replace(/\s+\S*$/, '') + '…' : text;
}

export function dotDate(d: Date) {
  const [y, m, day] = dayKey(d).split('-');
  return `${day}.${m}.${y}`;
}

export function year(d: Date) {
  return dayKey(d).slice(0, 4);
}

// 07.12: the timeline shows the year once, in a divider, so rows carry only day and month.
export function dotDay(d: Date) {
  const [, m, day] = dayKey(d).split('-');
  return `${day}.${m}`;
}

export const PAGE_SIZE = 30;
export const pageUrl = (n: number) => (n <= 1 ? '/' : `/page/${n}/`);

// Smaller copies made by src/integrations/thumbs.mjs. GIFs and anything outside /media stay as they are.
const THUMBABLE = /^\/media\/.+\.(jpe?g|png|webp)$/i;
export function thumb(src: string, w: 480 | 1000) {
  return THUMBABLE.test(src) ? `/t/${w}${src}.webp` : src;
}
export function srcset(src: string) {
  return THUMBABLE.test(src) ? `${thumb(src, 480)} 480w, ${thumb(src, 1000)} 1000w` : undefined;
}

// For "On this day": every post keyed by month-day, so the page can pick today's in the reader's browser.
export function onThisDayIndex(posts: Post[]) {
  const map: Record<string, { y: string; href: string; text: string }[]> = {};
  for (const p of posts) {
    const key = dayKey(p.data.date).slice(5);
    const text = p.data.title ?? (excerpt(p, 70) || (p.data.images.length ? 'a photo' : 'a note'));
    (map[key] ??= []).push({ y: year(p.data.date), href: url(p), text });
  }
  return map;
}
