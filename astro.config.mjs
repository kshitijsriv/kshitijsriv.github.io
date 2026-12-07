import { defineConfig } from 'astro/config';
import thumbs from './src/integrations/thumbs.mjs';

export default defineConfig({
  site: 'https://ksriv.in',
  build: { format: 'directory' },
  devToolbar: { enabled: false },
  integrations: [thumbs()],
});
