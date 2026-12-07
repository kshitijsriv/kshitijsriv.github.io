// Projects come from GitHub at build time: your pinned repos, or FALLBACK if nothing is pinned.
// Each gets its description, link and a preview image (custom social image, else the first
// image in the README). Pin/unpin on github.com/kshitijsriv to change what's listed.

const USER = 'kshitijsriv';
const FALLBACK = ['biennale-map', 'StretchTimer', 'SpotifastLyrics', 'quill'];

export interface Project {
  name: string;
  description: string;
  url: string;       // homepage if set, else the repo
  repo: string;
  language?: string;
  image?: string;
}

const token = process.env.GITHUB_TOKEN;
const headers: Record<string, string> = {
  'user-agent': 'ksriv.in-build',
  accept: 'application/vnd.github+json',
  ...(token ? { authorization: `Bearer ${token}` } : {}),
};

let cache: Promise<Project[]> | undefined;
export const getProjects = () => (cache ??= load());

async function load(): Promise<Project[]> {
  try {
    const names = (await pinned()) ?? FALLBACK;
    const repos = await Promise.all(names.map(repo));
    return repos.filter((r): r is Project => !!r);
  } catch (e) {
    console.warn('[projects] GitHub unavailable, listing without details:', (e as Error).message);
    return FALLBACK.map((name) => ({ name, description: '', url: `https://github.com/${USER}/${name}`, repo: `https://github.com/${USER}/${name}` }));
  }
}

async function pinned(): Promise<string[] | null> {
  if (!token) return null; // GraphQL needs a token; CI and local `gh` both provide one
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers,
    body: JSON.stringify({ query: `{ user(login:"${USER}") { pinnedItems(first:6, types:REPOSITORY) { nodes { ... on Repository { name owner { login } } } } } }` }),
  });
  if (!res.ok) return null;
  const nodes = (await res.json()).data?.user?.pinnedItems?.nodes ?? [];
  const mine = nodes.filter((n: any) => n.owner?.login === USER).map((n: any) => n.name);
  return mine.length ? mine : null;
}

async function repo(name: string): Promise<Project | null> {
  const res = await fetch(`https://api.github.com/repos/${USER}/${name}`, { headers });
  if (!res.ok) return null;
  const r = await res.json();
  if (r.private) return null;
  return {
    name: r.name,
    description: r.description ?? '',
    url: r.homepage || r.html_url,
    repo: r.html_url,
    language: r.language ?? undefined,
    image: await previewImage(r),
  };
}

async function previewImage(r: any): Promise<string | undefined> {
  // A custom social preview, if one was uploaded in the repo settings.
  if (token) {
    const q = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers,
      body: JSON.stringify({ query: `{ repository(owner:"${USER}", name:"${r.name}") { usesCustomOpenGraphImage openGraphImageUrl } }` }),
    }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    const g = q?.data?.repository;
    if (g?.usesCustomOpenGraphImage) return g.openGraphImageUrl;
  }
  // Otherwise the first image in the README.
  const res = await fetch(`https://api.github.com/repos/${USER}/${r.name}/readme`, { headers: { ...headers, accept: 'application/vnd.github.raw' } });
  if (!res.ok) return undefined;
  const md = await res.text();
  const m = md.match(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/) ?? md.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (!m) return undefined;
  const src = m[1];
  if (/^https?:\/\//.test(src)) return src.includes('/blob/') ? src.replace('://github.com/', '://raw.githubusercontent.com/').replace('/blob/', '/') : src;
  return `https://raw.githubusercontent.com/${USER}/${r.name}/${r.default_branch}/${src.replace(/^\.?\//, '')}`;
}
