import { defineConfig } from 'astro/config'

export default defineConfig({
  output: 'static',
  site: process.env.CE_BASE_URL ?? 'http://127.0.0.1:8787',
  build: { format: 'directory' }
})
