// /og/<post id>.jpg and /og/index.jpg: link-preview images, made at build time.
import type { APIRoute } from 'astro';
import { getPosts, shortDate, excerpt, type Post } from '../../lib/posts';
import { card } from '../../og/card.mjs';

export async function getStaticPaths() {
  const posts = await getPosts();
  return [
    { params: { id: 'index' }, props: { post: null } },
    ...posts.map((post) => ({ params: { id: post.id }, props: { post } })),
  ];
}

const firstLine = (p: Post) => excerpt({ ...p, body: (p.body ?? '').trim().split('\n')[0] } as Post, 400);

export const GET: APIRoute = async ({ props }) => {
  const post = props.post as Post | null;
  const jpg = post
    ? await card({ title: post.data.title, text: firstLine(post), date: shortDate(post.data.date), image: post.data.images[0] })
    : await card({ text: 'Joint PhD student, IIIT Delhi and QUT. Notes, photos and writing.' });
  return new Response(jpg, { headers: { 'content-type': 'image/jpeg' } });
};
