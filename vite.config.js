import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],

  // Alias Node's 'buffer' built-in to the browser-compatible polyfill so that
  // CJS chains (sha.js → safe-buffer → require('buffer')) resolve correctly.
  resolve: {
    alias: {
      buffer: 'buffer/',
    },
  },

  // Tell esbuild's pre-bundler to include these CJS packages so they are
  // processed by Vite's dep optimizer rather than left as bare externals.
  optimizeDeps: {
    include: ['buffer', 'safe-buffer'],
  },

  // Some CJS modules guard on typeof global; map it to globalThis so they
  // don't blow up when the string is dead-code-eliminated.
  define: {
    global: 'globalThis',
  },
})
