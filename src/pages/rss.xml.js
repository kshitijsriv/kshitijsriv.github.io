import rss from '@astrojs/rss';
import { getPosts, excerpt } from '../lib/posts';

export async function GET(context) {
  const posts = await getPosts();
  return rss({
    title: 'Kshitij Srivastava',
    description: 'Notes, photos and writing.',
    site: context.site,
    items: posts.slice(0, 50).map((p) => ({
      title: p.data.title ?? (excerpt(p, 80) || 'Photo'),
      pubDate: p.data.date,
      link: `/p/${p.id}/`,
      description: [
        ...p.data.images.map((src) => `<img src="${new URL(src, context.site)}">`),
        excerpt(p, 600),
      ].join(''),
    })),
  });
}
