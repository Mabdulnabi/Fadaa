import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The island page is embedded in the exe byte for byte by nova-assets/build.rs: every file under
// nova-next/pages/<path> is served at <path>. So this builds to pages/app/ with FIXED names —
// a content hash in the filename would mean editing index.html on every build.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: '../nova-next/pages/app',
    emptyOutDir: true,
    // the island runs from a CSP with no 'unsafe-inline' for scripts, so nothing may be inlined
    assetsInlineLimit: 0,
    cssCodeSplit: false,
    target: 'chrome120',
    rollupOptions: {
      input: 'src/main.jsx',
      output: {
        entryFileNames: 'app.js',
        chunkFileNames: 'app-[name].js',
        assetFileNames: (a) => (a.name?.endsWith('.css') ? 'app.css' : '[name][extname]'),
      },
    },
  },
});
