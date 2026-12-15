import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import { pdfAssets } from './build/pdfAssets';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  main: { plugins: [externalizeDepsPlugin({ exclude: ['pdf-lib', 'crc-32', 'yauzl'] })], build: { outDir: 'dist/main', rollupOptions: { input: { integrated: resolve('src/main/integrated.ts') } } } },
  preload: { plugins: [externalizeDepsPlugin()], build: { outDir: 'dist/preload', rollupOptions: { input: {
    index: resolve('src/preload/index.ts'), printer: resolve('src/preload/printer.ts')
  } } } },
  renderer: {
    root: resolve('src/renderer'),
    plugins: [react(), tailwindcss(), pdfAssets(), {
      name: 'development-csp',
      apply: 'serve',
      transformIndexHtml: (html) => html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
    }],
    build: { outDir: resolve('dist/renderer'), rollupOptions: { input: {
      index: resolve('src/renderer/index.html'), print: resolve('src/renderer/print.html')
    } } }
  }
});
