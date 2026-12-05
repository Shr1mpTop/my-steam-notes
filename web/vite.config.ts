import { defineConfig } from 'vite'
import type { Plugin, ViteDevServer } from 'vite'
import * as reactPlugin from '@vitejs/plugin-react'
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dashboardSource = resolve(rootDir, 'data/dashboard.json')
const webDir = dirname(fileURLToPath(import.meta.url))
const chartVendorPackages = [
  '/node_modules/recharts/',
  '/node_modules/@reduxjs/toolkit/',
  '/node_modules/react-redux/',
  '/node_modules/redux/',
  '/node_modules/immer/',
  '/node_modules/reselect/',
  '/node_modules/decimal.js-light/',
  '/node_modules/es-toolkit/',
  '/node_modules/d3-',
  '/node_modules/eventemitter3/',
  '/node_modules/use-sync-external-store/',
  '/node_modules/react-is/',
  '/node_modules/tiny-invariant/',
]
const threeVendorPackages = [
  '/node_modules/three/',
  '/node_modules/@react-three/',
  '/node_modules/its-fine/',
  '/node_modules/zustand/',
  '/node_modules/suspend-react/',
  '/node_modules/three-stdlib/',
  '/node_modules/troika-',
  '/node_modules/unicode-',
  '/node_modules/bidi-js/',
]
const motionVendorPackages = [
  '/node_modules/framer-motion/',
  '/node_modules/motion-dom/',
  '/node_modules/motion-utils/',
  '/node_modules/tslib/',
]

function dashboardDataPlugin(): Plugin {
  return {
    name: 'dashboard-data',
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req: IncomingMessage, res: ServerResponse, next: () => void) => {
        if (!req.url?.split('?')[0].endsWith('/data/dashboard.json')) {
          next()
          return
        }

        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        res.end(readFileSync(dashboardSource, 'utf-8'))
      })
    },
    writeBundle() {
      const target = resolve(rootDir, 'web/dist/data/dashboard.json')
      mkdirSync(dirname(target), { recursive: true })
      copyFileSync(dashboardSource, target)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [reactPlugin.default(), dashboardDataPlugin()],
  base: '/my-steam-notes/',
  server: {
    proxy: {
      // dev convenience: point /api at the phone's matrix data API
      '/api': 'http://192.168.0.104:8082',
    },
  },
  build: {
    // three-vendor legitimately lands ~920KB; the default warning writes to
    // stderr and PowerShell escalates that into failing exit codes (this
    // killed deploy-app.ps1 once already)
    chunkSizeWarningLimit: 1200,
    rolldownOptions: {
      input: {
        main: resolve(webDir, 'index.html'),
        app: resolve(webDir, 'app.html'),
        sketch: resolve(webDir, 'sketch.html'),
      },
      output: {
        manualChunks(id) {
          if (threeVendorPackages.some((pkg) => id.includes(pkg))) return 'three-vendor'
          if (motionVendorPackages.some((pkg) => id.includes(pkg))) return 'motion'
          return chartVendorPackages.some((pkg) => id.includes(pkg)) ? 'recharts' : undefined
        },
      },
    },
  },
})
