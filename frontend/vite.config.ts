import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
        // Dev (npm run dev): Vite là proxy đáng tin duy nhất trước backend.
        // Gửi X-Forwarded-For để backend (trust proxy) đọc IP thật, giống Nginx ở Docker.
        xfwd: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    // Máy dev thường load nặng (jsdom + nhiều module): mốc 5s mặc định quá chặt,
    // gây fail giả (timeout) cho các test dựng UI nhiều bước. 15s vẫn bắt được
    // deadlock thật mà không báo động giả khi CPU bị nghẽn.
    testTimeout: 15000,
  },
});
