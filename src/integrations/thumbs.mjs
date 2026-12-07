// Smaller copies of the photos in public/media, for the timeline and the photos grid.
// /media/2026/12/x.jpg -> /t/480/media/2026/12/x.jpg.webp (and /t/1000/...).
// The build writes them into dist; `astro dev` makes them on request.
import { readdir, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export const WIDTHS = [480, 1000];
const RE = /^\/t\/(\d+)(\/media\/.+\.(?:jpe?g|png|webp))\.webp$/i;

const resize = (file, w) => sharp(file).rotate().resize({ width: w, withoutEnlargement: true }).webp({ quality: 74 });

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (/\.(jpe?g|png|webp)$/i.test(e.name)) yield p;
  }
}

export default function thumbs() {
  let publicDir;
  return {
    name: 'thumbs',
    hooks: {
      'astro:config:done': ({ config }) => { publicDir = fileURLToPath(config.publicDir); },
      'astro:server:setup': ({ server }) => {
        server.middlewares.use(async (req, res, next) => {
          const m = decodeURIComponent(req.url.split('?')[0]).match(RE);
          if (!m || !WIDTHS.includes(+m[1])) return next();
          const file = join(publicDir, m[2]);
          if (!existsSync(file)) return next();
          res.setHeader('content-type', 'image/webp');
          res.end(await resize(file, +m[1]).toBuffer());
        });
      },
      'astro:build:done': async ({ dir, logger }) => {
        const out = fileURLToPath(dir);
        const media = join(out, 'media');
        if (!existsSync(media)) return;
        let n = 0;
        const jobs = [];
        for await (const file of walk(media)) {
          const rel = relative(out, file);
          for (const w of WIDTHS) {
            const dest = join(out, 't', String(w), rel + '.webp');
            jobs.push(mkdir(dirname(dest), { recursive: true }).then(() => resize(file, w).toFile(dest)).then(() => n++));
          }
          if (jobs.length >= 16) await Promise.all(jobs.splice(0));
        }
        await Promise.all(jobs);
        logger.info(`${n} thumbnails`);
      },
    },
  };
}
