/*
 * Copyright (c) 2026 Viorel Badescu, (619) 717-3973, viorelbadescu@icloud.com. Created 2026-08-11. All rights reserved.
 */

import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

export default defineConfig(({ command }) => {
  const build = command === 'build';
  const sample = build
    ? 'data:video/mp4;base64,' + readFileSync(new URL('./public/sample_limp.mp4', import.meta.url)).toString('base64')
    : '/sample_limp.mp4';
  return {
    base: './',
    publicDir: build ? false : 'public',
    define: { __SAMPLE_URL__: JSON.stringify(sample) },
    server: { host: '127.0.0.1', port: 5173, strictPort: true },
    preview: { host: '127.0.0.1', port: 5173, strictPort: true },
    build: {
      cssCodeSplit: false,
      modulePreload: false,
      rollupOptions: { output: { format: 'iife', inlineDynamicImports: true } },
    },
    plugins: build ? [{
      name: 'motion-magnifier-standalone',
      enforce: 'post',
      generateBundle: {
        order: 'post',
        handler(_, bundle) {
          // The HTML entry is transformed in closeBundle after Vite writes it.
          void bundle;
        },
      },
      async closeBundle() {
        const fs = await import('node:fs/promises');
        const path = await import('node:path');
        const dir = new URL('./dist/', import.meta.url);
        const { fileURLToPath } = await import('node:url');
        const dist = fileURLToPath(dir);
        const index = path.join(dist, 'index.html');
        let html = await fs.readFile(index, 'utf8');
        const scripts = [...html.matchAll(/<script type="module"[^>]*src="([^"]+)"[^>]*>[\s\S]*?<[/]script>/g)];
        for (const m of scripts) {
          const js = await fs.readFile(path.join(dist, m[1]), 'utf8');
          const safe = js.replaceAll('</script', '<' + String.fromCharCode(92) + '/script');
          html = html.replace(m[0], () => '');
          html = html.replace('</body>', () => '<script>' + safe + '</' + 'script></body>');
        }
        const links = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)];
        for (const m of links) {
          const href = /href="([^"]+)"/.exec(m[0])[1];
          const css = await fs.readFile(path.join(dist, href), 'utf8');
          html = html.replace(m[0], () => '<style>' + css + '</style>');
        }
        if (!scripts.length) throw new Error('No built script found to inline.');
        await fs.writeFile(index, html);
        await fs.rm(path.join(dist, 'assets'), { recursive: true, force: true });
        await fs.rm(path.join(dist, 'sample_limp.mp4'), { force: true });
      },
    }] : [],
  };
});
