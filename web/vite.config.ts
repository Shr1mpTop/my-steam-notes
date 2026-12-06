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
    },
  },
  build: {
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
