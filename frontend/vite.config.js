import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    open: true,
    port: 5173,
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    testTimeout: 15_000, // above asyncUtilTimeout in setup.js, so a failed wait reports what it was waiting for
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{js,jsx}', 'api/**/*.js'],
      exclude: ['src/test/**', 'src/**/*.test.{js,jsx}', 'src/main.jsx'],
      reporter: ['text', 'json-summary'],
    },
  },
})
