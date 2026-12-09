import { resolve } from 'node:path';
import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    main: {
      plugins: [externalizeDepsPlugin()],
      define: { 'process.env.SPOTIFY_CLIENT_ID': JSON.stringify(env.SPOTIFY_CLIENT_ID || process.env.SPOTIFY_CLIENT_ID || '') },
      build: { rollupOptions: { input: resolve('electron/main.ts') } }
    },
    preload: {
      plugins: [externalizeDepsPlugin()],
      build: { rollupOptions: { input: resolve('electron/preload.ts'), output: { format: 'cjs', entryFileNames: 'index.cjs' } } }
    },
    renderer: {
      root: resolve('src'),
      plugins: [react(), tailwindcss()],
      resolve: { alias: { '@': resolve('src') } },
      build: { rollupOptions: { input: resolve('src/index.html') } }
    }
  };
});
