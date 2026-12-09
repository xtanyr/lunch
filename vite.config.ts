import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (outgoing, request) => {
            outgoing.removeHeader('forwarded');
            outgoing.removeHeader('x-real-ip');
            outgoing.setHeader('x-forwarded-for', request.socket.remoteAddress || '');
          });
        },
      },
    },
  },
  build: {
    sourcemap: process.env.GENERATE_SOURCEMAP === 'true',
  },
  preview: {
    allowedHosts: ['lunch.scr-tech.ru'],
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
})
