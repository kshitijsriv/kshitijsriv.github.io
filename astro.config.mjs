import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://ksriv.in',
  build: { format: 'directory' },
  devToolbar: { enabled: false },
});
