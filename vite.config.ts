import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const pwaVersion = process.env.ZAWANA_PWA_VERSION || randomUUID();

export default defineConfig({
  define: { __PWA_VERSION__: JSON.stringify(pwaVersion) },
  // Isolated browser fixtures use separate API ports and must not invalidate
  // each other's dependency cache (or reload a developer's running session).
  cacheDir: process.env.ZAWANA_VITE_CACHE_DIR || (
    process.env.NODE_ENV === 'test' && process.env.PORT
      ? join(tmpdir(), 'zawana-vite-tests', process.env.PORT)
      : undefined
  ),
  plugins: [react(), tailwindcss(), VitePWA({
    strategies: 'injectManifest', srcDir: 'src', filename: 'zawana-notifications-sw.ts',
    registerType: 'prompt', injectRegister: false, scope: '/', base: '/',
    includeAssets: [],
    injectManifest: {
      globPatterns: ['assets/*.{js,css,woff2}', 'pwa/*.png', 'offline.html'],
      rollupFormat: 'iife',
      maximumFileSizeToCacheInBytes: 2 * 1024 * 1024,
    },
    manifest: {
      id: '/', name: 'The Zawana', short_name: 'Zawana', lang: 'en',
      description: 'Your Zawana bookings, coaching and membership.',
      start_url: '/login', scope: '/', display: 'standalone',
      display_override: ['standalone'], background_color: '#ffffff', theme_color: '#161442',
      icons: [
        { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/pwa/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
        { src: '/pwa/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    devOptions: { enabled: false },
  })],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          // Keep React/shared UI out of the lazy WebGL chunks and their dependency graph.
          includeDependenciesRecursively: false,
          groups: [
            {
              name: 'three-core',
              test: /node_modules[\\/]three[\\/]/,
              priority: 20,
              minSize: 40_000,
              maxSize: 260_000,
            },
            {
              name: 'react-three',
              test: /node_modules[\\/]@react-three[\\/](?:fiber|drei)[\\/]/,
              priority: 15,
              minSize: 40_000,
              maxSize: 260_000,
            },
          ],
        },
      },
    },
  },
});
