import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// One file per post in content/posts. The Telegram bot writes these; so can you.
// A post with a title is "writing", one with images and no title is a "photo",
// anything else is a "note".
const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './content/posts' }),
  schema: z.object({
    date: z.coerce.date(),
    title: z.string().optional(),
    images: z.array(z.string()).default([]),
    link: z.string().url().optional(),
    draft: z.boolean().default(false),
  }),
});

// content/now.md: the one-line "now" shown on the homepage. The bot's /now edits it.
const now = defineCollection({
  loader: glob({ pattern: 'now.md', base: './content' }),
  schema: z.object({ updated: z.coerce.date() }),
});

export const collections = { posts, now };
