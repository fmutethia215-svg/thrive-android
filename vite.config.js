import { defineConfig } from 'vite';
import { cp, mkdir } from 'node:fs/promises';

// Keep the existing single-file app working while Vite bundles the HTML and the
// native bridge module. The v20 layer is a classic script, so it is copied as-is.
function copyClassicFiles() {
  return {
    name: 'thrive-copy-classic',
    async closeBundle() {
      await mkdir('dist', { recursive: true });
      for (const file of ['v20.js', 'v20.css', 'v21.js', 'v21.css', 'sw.js', 'manifest.webmanifest', 'supabase_setup.sql']) {
        await cp(file, 'dist/' + file).catch(() => {});
      }
    }
  };
}

export default defineConfig({
  base: './',
  build: { outDir: 'dist', emptyOutDir: true, target: 'es2020' },
  plugins: [copyClassicFiles()]
});
