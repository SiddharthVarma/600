import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Two pages: the constellation (index.html) and the repair lab it opens in iframes (react.html).
// Images live in public/ and are referenced by plain paths at runtime, so they are copied as-is.
// The game is served at varmasiddharth.com/sixhundred/, so it builds into dist/sixhundred/ with every URL under
// that prefix; paths in the code stay relative to the page, so they need no prefix of their own.
// In development, serve the news feed by running the same Pages Function that Cloudflare runs in production
// (functions/sixhundred/api/feed.js), so the ticker has real data under `npm run dev` too.
const feedInDev = {
  name: 'feed-in-dev',
  configureServer(server) {
    server.middlewares.use('/sixhundred/api/feed', async (req, res) => {
      const { onRequestGet } = await server.ssrLoadModule('/functions/sixhundred/api/feed.js');
      const reply = await onRequestGet();
      res.setHeader('Content-Type', 'application/json');
      res.end(await reply.text());
    });
  },
};

export default defineConfig({
  plugins: [react(), feedInDev],
  base: '/sixhundred/',
  build: {
    outDir: 'dist/sixhundred',
    rollupOptions: {
      input: { main: 'index.html', repair: 'react.html' },
    },
  },
});
