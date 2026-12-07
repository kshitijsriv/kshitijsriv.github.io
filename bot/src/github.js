// Minimal GitHub client: atomic multi-file commits via the Git Data API.

export class GitHub {
  constructor({ token, repo, branch = 'master' }) {
    this.token = token;
    this.repo = repo;
    this.branch = branch;
  }

  async api(path, init = {}) {
    const res = await fetch(`https://api.github.com/repos/${this.repo}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'ksriv-bot',
        'x-github-api-version': '2022-11-28',
        ...(init.body ? { 'content-type': 'application/json' } : {}),
      },
    });
    if (res.status === 404 && (init.method ?? 'GET') === 'GET') return null;
    if (!res.ok) {
      const err = new Error(`GitHub ${init.method ?? 'GET'} ${path}: ${res.status} ${await res.text()}`);
      err.status = res.status;
      throw err;
    }
    return res.status === 204 ? null : res.json();
  }

  async blob(bytes) {
    const { sha } = await this.api('/git/blobs', {
      method: 'POST',
      body: JSON.stringify({ content: toBase64(bytes), encoding: 'base64' }),
    });
    return sha;
  }

  // Read a text file at a given commit. Returns null if missing.
  async read(path, ref) {
    const r = await this.api(`/contents/${encodePath(path)}?ref=${ref}`);
    if (!r || Array.isArray(r)) return null;
    return new TextDecoder().decode(fromBase64(r.content));
  }

  async list(dir, ref) {
    const r = await this.api(`/contents/${encodePath(dir)}?ref=${ref}`);
    return Array.isArray(r) ? r.map((e) => e.name) : [];
  }

  // Latest commits on the branch that touched `path`, newest first.
  async commits(path, n = 20) {
    const r = await this.api(`/commits?sha=${this.branch}&path=${encodePath(path)}&per_page=${n}`);
    return (r ?? []).map((c) => ({ sha: c.sha, message: c.commit.message, date: Date.parse(c.commit.committer?.date ?? c.commit.author?.date) }));
  }

  // `plan(ctx)` returns { message, files } where files are
  // { path, content } (text), { path, sha } (pre-uploaded blob) or { path, delete: true }.
  // It is re-run on conflict so it can re-read the latest state.
  async commit(plan, author) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const ref = await this.api(`/git/ref/heads/${this.branch}`);
      const head = ref.object.sha;
      const { tree } = await this.api(`/git/commits/${head}`);
      const result = await plan({ head, read: (p) => this.read(p, head), list: (d) => this.list(d, head) });
      if (!result) return null;
      const entries = result.files.map((f) =>
        f.delete ? { path: f.path, mode: '100644', type: 'blob', sha: null }
        : f.sha ? { path: f.path, mode: '100644', type: 'blob', sha: f.sha }
        : { path: f.path, mode: '100644', type: 'blob', content: f.content });
      const newTree = await this.api('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: tree.sha, tree: entries }) });
      const commit = await this.api('/git/commits', {
        method: 'POST',
        body: JSON.stringify({ message: result.message, tree: newTree.sha, parents: [head], author }),
      });
      try {
        await this.api(`/git/refs/heads/${this.branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) });
        return { ...result, sha: commit.sha };
      } catch (e) {
        if (e.status !== 422 && e.status !== 409) throw e;
        await new Promise((r) => setTimeout(r, 200 + Math.random() * 600)); // someone else committed; retry
      }
    }
    throw new Error('Could not commit after several tries (branch kept moving).');
  }
}

const encodePath = (p) => p.split('/').map(encodeURIComponent).join('/');

function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(b64) {
  const s = atob(b64.replace(/\n/g, ''));
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
