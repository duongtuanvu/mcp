import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
const html = (path: string) => fileURLToPath(new URL(path, import.meta.url));
export default defineConfig({
  plugins: [react()],
  server: { host: '0.0.0.0', port: 5173, proxy: { '/api': 'http://localhost:8787' } },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1800, rollupOptions: { input: { home: html('index.html'), play: html('choi/index.html'), about: html('gioi-thieu/index.html'), guide: html('huong-dan/index.html'), contact: html('lien-he/index.html'), privacy: html('bao-mat/index.html'), notFound: html('404.html') } } }
});
