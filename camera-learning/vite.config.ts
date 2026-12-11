import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import examData from './data/exams.json';
import { applyPortalShell } from './scripts/portal-shell.mjs';
const html = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const portalShellPlugin: Plugin = {
  name: 'monster-math-portal-shell',
  transformIndexHtml(source, context) {
    const pathname = new URL(context.path, 'http://localhost').pathname;
    const route = pathname === '/index.html' ? '/' : pathname.replace(/index\.html$/, '');
    return applyPortalShell(source, route || '/');
  },
};
export default defineConfig({
  plugins: [react(), portalShellPlugin],
  server: { host: '0.0.0.0', port: 5173, proxy: { '/api': 'http://localhost:8787' } },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1800, rollupOptions: { input: { home: html('index.html'), play: html('choi/index.html'), about: html('gioi-thieu/index.html'), guide: html('huong-dan/index.html'), contact: html('lien-he/index.html'), privacy: html('bao-mat/index.html'), notFound: html('404.html'), exams: html('tra-cuu-diem-thi/index.html'), calendar: html('lich-thi/index.html'), library: html('kho-bai-tap/index.html'), worksheets: html('tao-de-thi/index.html'), assessment: html('danh-gia-nang-luc/index.html'), classrooms: html('lop-hoc/index.html'), product: html('goi-hoc/index.html'), ...Object.fromEntries([1,2,3,4,5].map(g=>['library-'+g,html('kho-bai-tap/lop-'+g+'/index.html')])), ...Object.fromEntries(examData.exams.map(exam => ['exam-' + exam.id, html('tra-cuu-diem-thi/' + exam.id + '/index.html')])) } } }
});
