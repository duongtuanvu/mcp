import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const dir=path.dirname(fileURLToPath(import.meta.url));
export default defineConfig({root:path.join(dir,'frontend'),publicDir:false,
 build:{outDir:path.join(dir,'public'),emptyOutDir:false,assetsDir:'react-assets'}});
