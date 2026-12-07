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
