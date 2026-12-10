import { defineConfig } from 'vite'
import * as reactPlugin from '@vitejs/plugin-react'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const webDir = dirname(fileURLToPath(import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [reactPlugin.default()],
  base: '/my-steam-notes/',
  server: {
    proxy: {
      // dev convenience: point /api at the phone's matrix data API
      '/api': 'http://192.168.0.104:8082',
      // and the live dashboard snapshot — without it the dev origin 404s
      // /data/dashboard.json and api.ts flips the whole base to the public
      // host, where nginx's doubled CORS header kills every browser fetch
      '/data': 'http://192.168.0.104:8082',
    },
    // the ~120MB splat scene copies in dist-*/scenes crash the dev watcher
    // (EBUSY on chokidar) — they're build output, never watched
    watch: {
      ignored: ['**/dist-phone/**', '**/dist-app/**', '**/dist/**'],
    },
  },
  css: {
    // pin targets below the ones that introduced media range syntax —
    // otherwise lightningcss rewrites (max-width: 480px) to (width <= 480px),
    // which older mobile browsers ignore, silently killing mobile rules
    transformer: 'lightningcss',
    lightningcss: {
      targets: { chrome: 100 << 16, safari: 15 << 16, firefox: 100 << 16 },
    },
  },
  build: {
    cssMinify: false,
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      input: {
        sketch: resolve(webDir, 'index.html'),
      },
      output: {
        // three.js rarely changes — split it out so app iterations keep
        // a small, cache-friendly main chunk
        advancedChunks: {
          groups: [{ name: 'three-vendor', test: /[\\/]node_modules[\\/]three[\\/]/ }],
        },
      },
    },
  },
})
