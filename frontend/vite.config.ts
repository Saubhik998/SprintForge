import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  cacheDir: process.env.E2E_VITE_CACHE_DIR ?? 'node_modules/.vite',
  plugins: [react()],
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:5080',
      '/health': process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:5080',
      '/hubs': {
        target: process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:5080',
        ws: true,
      },
    },
  },
})
