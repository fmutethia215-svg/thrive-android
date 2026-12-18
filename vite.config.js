import { defineConfig } from 'vite';
import { cp, mkdir } from 'node:fs/promises';

// Keep the existing single-file app working while Vite bundles the HTML and the
// native bridge module. The v20/v21/v23/v24 layers are classic scripts, so they are
// copied as-is, together with the illustrations they reference at runtime.
function copyClassicFiles() {
  return {
    name: 'thrive-copy-classic',
    async closeBundle() {
      await mkdir('dist', { recursive: true });
      for (const file of ['v20.js', 'v20.css', 'v21.js', 'v21.css', 'v23.js', 'v23.css', 'v24.js', 'v24.css', 'sw.js', 'manifest.webmanifest', 'supabase_setup.sql']) {
        await cp(file, 'dist/' + file).catch(() => {});
      }
      await cp('illustrations', 'dist/illustrations', { recursive: true }).catch(() => {});
    }
  };
}

export default defineConfig({
  base: './',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2020' },
  plugins: [copyClassicFiles()]
});
