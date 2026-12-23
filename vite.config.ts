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
    port: 6767,
    strictPort: true,
    // Agents work on copies of the project in there
    watch: { ignored: ['**/.claude/**'] },
  },
  test: {
    exclude: [...configDefaults.exclude, '.claude/**'],
  },
})
