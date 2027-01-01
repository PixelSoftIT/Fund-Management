import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  // Build for current and slightly older browsers: Chrome/Edge 87+, Firefox 78+, Safari/iOS 13+ (older iPads and phones).
  build: { target: ['es2019', 'chrome87', 'edge88', 'firefox78', 'safari13'] },
})
