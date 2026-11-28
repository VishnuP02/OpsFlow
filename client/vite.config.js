import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // In development the API runs on :5001; in production Express serves the
    // built client, so the app always talks to the same origin.
    proxy: {
      '/api': 'http://localhost:5001',
    },
  },
})
