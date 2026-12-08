import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // The GPT-2 worker imports transformers.js, which code-splits; ES workers support that.
  worker: { format: 'es' },
})
