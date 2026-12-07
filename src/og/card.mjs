// Share cards (1200x630 JPEG) for link previews: name, the post's first line, the date,
// and the first photo when there is one. Plain, like the site.
import satori from 'satori';
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const W = 1200, H = 630, PAD = 64;
const font = (f) => readFile(join(process.cwd(), 'src/og', f)); // cwd: bundling moves this file
let fonts;
const h = (type, style, ...children) => ({ type, props: { style, children: children.length === 1 ? children[0] : children } });

async function photo(src, w) {
  if (!src || !/\.(jpe?g|png|webp)$/i.test(src)) return null;
  try {
    const buf = await sharp(join(process.cwd(), 'public', src)).rotate().resize(w, H, { fit: 'cover' }).jpeg({ quality: 82 }).toBuffer();
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch { return null; }
}

function clip(text, n) {
  text = text.replace(/\s+/g, ' ').trim();
  return text.length > n ? text.slice(0, n).replace(/\s+\S*$/, '') + '…' : text;
}

export async function card({ title, text, date, image }) {
  fonts ??= [
    { name: 'Sans', data: await font('NimbusSans-Regular.otf'), weight: 400 },
    { name: 'Sans', data: await font('NimbusSans-Bold.otf'), weight: 700 },
  ];
  const pic = await photo(image, 560);
  const words = title ? clip(title, 90) : clip(text || '', pic ? 120 : 160);
  const big = title || words.length < 60;
  const tree = h('div', { width: W, height: H, display: 'flex', background: '#fff', color: '#111', fontFamily: 'Sans' },
    h('div', { flex: 1, display: 'flex', flexDirection: 'column', padding: PAD },
      h('div', { display: 'flex', justifyContent: 'space-between', fontSize: 28, paddingBottom: 18, borderBottom: '2px solid #111' },
        h('span', { fontWeight: 700 }, 'Kshitij Srivastava'),
        pic ? h('span', {}, '') : h('span', { color: '#999' }, 'ksriv.in')),
      h('div', { flex: 1, display: 'flex', alignItems: 'center', fontSize: big ? 58 : 44, lineHeight: 1.18, fontWeight: title ? 700 : 400, letterSpacing: -0.5 }, words),
      h('div', { display: 'flex', justifyContent: 'space-between', fontSize: 26, color: '#999' },
        h('span', {}, date || ''), pic ? h('span', {}, 'ksriv.in') : h('span', {}, ''))),
    pic ? h('img', { width: 560, height: H, objectFit: 'cover' }) : null,
  );
  if (pic) tree.props.children[1].props.src = pic;
  else tree.props.children = tree.props.children[0];
  const svg = await satori(tree, { width: W, height: H, fonts });
  return sharp(Buffer.from(svg)).jpeg({ quality: 86, chromaSubsampling: '4:4:4' }).toBuffer();
}
