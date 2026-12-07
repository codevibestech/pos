import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type ProxyOptions } from 'vite'

const apiProxy: Record<string, ProxyOptions> = {
  '/api': {
    target: process.env.API_PROXY_TARGET ?? 'http://localhost:3000',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api(?=\/|$)/, ''),
  },
}

// https://vite.dev/config/
export default defineConfig({
  envDir: false, // root env is projected by scripts/with-env.mjs
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      treeshake: {
        moduleSideEffects: [
          // These shared UI entry points only re-export symbols. Keep a
          // feature's CSS and initialization with the modules that use them.
          { test: /[/\\]packages[/\\]ui[/\\]src[/\\](index|auth)\.ts$/, sideEffects: false },
        ],
      },
    },
  },
  server: {
    proxy: apiProxy,
    watch: process.env.DEV_POLLING === 'true' ? { usePolling: true } : undefined,
  },
  preview: { proxy: apiProxy },
})
