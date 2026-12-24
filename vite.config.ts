import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'dist-react',
  },
  server: {
    // Another port lets copies of the project run at the same time
    port: Number(process.env.TENEBRISONA_PORT ?? 6767),
    strictPort: true,
    // Agents work on copies of the project in there
    watch: { ignored: ['**/.claude/**'] },
  },
  test: {
    // No test talks to the internet
    env: { TENEBRISONA_COVER_SEARCH: 'off' },
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
})
