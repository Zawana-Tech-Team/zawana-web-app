import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Isolated browser fixtures use separate API ports and must not invalidate
  // each other's dependency cache (or reload a developer's running session).
  cacheDir: process.env.ZAWANA_VITE_CACHE_DIR || (
    process.env.NODE_ENV === 'test' && process.env.PORT
      ? join(tmpdir(), 'zawana-vite-tests', process.env.PORT)
      : undefined
  ),
  plugins: [react(), tailwindcss()],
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
