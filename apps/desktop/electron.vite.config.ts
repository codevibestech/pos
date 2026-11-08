import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {
    envDir: false,
    build: { externalizeDeps: { exclude: ['@pos/api-client', '@pos/contracts'] } },
    define: { __POS_DESKTOP_API_URL__: JSON.stringify(process.env.VITE_API_URL || 'http://localhost:3000') },
  },
  preload: { envDir: false },
  renderer: {
    envDir: false,
    envPrefix: "VITE_",
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [react(), tailwindcss()]
  }
})
