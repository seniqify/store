import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// A unique id per build. Baked into the app (as __APP_VERSION__) AND written to
// dist/version.json, so an open tab can detect when a newer build is deployed
// and reload to it — see src/utils/versionGuard.js.
const BUILD_ID = String(Date.now());

function versionFile() {
  return {
    name: 'write-version-json',
    apply: 'build',
    closeBundle() {
      try {
        const dir = resolve(process.cwd(), 'dist');
        mkdirSync(dir, { recursive: true });
        writeFileSync(resolve(dir, 'version.json'), JSON.stringify({ v: BUILD_ID }));
      } catch { /* non-fatal */ }
    },
  };
}

// PocketLink's public website (src/site): plain HTML pages, made once at build
// time into dist/site/, with their own small scripts. Not part of the app. The edge
// middleware serves them at their addresses (src/site/paths.mjs). In dev they
// are made fresh on every request.
// Two scripts: one on every page, one for the pages with parts to try.
const SITE_ENTRY = 'src/site/client.js';
const PLAY_ENTRY = 'src/site/business.js';
function sitePages() {
  const load = (file, fresh) => import(pathToFileURL(resolve(process.cwd(), file)).href + (fresh ? `?t=${Date.now()}` : ''));
  return {
    name: 'site-pages',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = String(req.url || '').split('?')[0];
        try {
          const { sitePage } = await load('src/site/paths.mjs');
          const p = sitePage(path);
          if (!p) { next(); return; }
          if (p.redirect) { res.statusCode = 308; res.setHeader('Location', p.redirect); res.end(); return; }
          if (p.missing) { res.statusCode = 404; res.end('Not found'); return; }
          const { renderSite } = await load('src/site/pages.mjs', true);
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(renderSite(path, { css: '/src/site/site.css?direct', js: `/${SITE_ENTRY}`, playCss: '/src/site/business.css?direct', playJs: `/${PLAY_ENTRY}` }));
        } catch (e) { next(e); }
      });
    },
    async generateBundle(_options, bundle) {
      const built = Object.values(bundle);
      const [js, playJs] = ['site', 'business'].map((name) => built.find((f) => f.type === 'chunk' && f.isEntry && f.name === name));
      const [css, playCss] = ['site', 'business'].map((name) => built.find((f) => f.type === 'asset' && new RegExp(`(^|/)${name}-[^/]*\\.css$`).test(f.fileName)));
      if (!js || !playJs || !css || !playCss) throw new Error('site-pages: a website script or stylesheet was not built');
      const assets = Object.fromEntries(Object.entries({ css, js, playCss, playJs }).map(([k, f]) => [k, `/${f.fileName}`]));
      const { SITE_PATHS, sitePage } = await load('src/site/paths.mjs');
      const { renderSite } = await load('src/site/pages.mjs');
      const { countVisits } = await load('src/site/totals.mjs');
      const visits = await countVisits({ url: process.env.VITE_SUPABASE_URL, key: process.env.VITE_SUPABASE_ANON_KEY });
      this.info?.(visits ? `visits counted: ${visits}` : 'visits: not counted, the last known figure is used');
      for (const path of SITE_PATHS) {
        this.emitFile({ type: 'asset', fileName: sitePage(path).file.slice(1), source: renderSite(path, { ...assets, visits }) });
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(BUILD_ID),
  },
  plugins: [
    react(),
    tailwindcss(),
    versionFile(),
    sitePages(),
  ],
  build: {
    rollupOptions: {
      input: { index: resolve(process.cwd(), 'index.html'), site: resolve(process.cwd(), SITE_ENTRY), business: resolve(process.cwd(), PLAY_ENTRY) },
      output: {
        // Split rarely-changing vendor code into its own long-cached chunk so
        // app updates don't re-download React, and so the entry stays lean.
        // (Rolldown requires manualChunks as a function, not an object.)
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (/[\\/]react(-dom|-router-dom)?[\\/]/.test(id)) return 'react-vendor';
            if (id.includes('@supabase')) return 'supabase';
          }
        },
      },
    },
  },
})
