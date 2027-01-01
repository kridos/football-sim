import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Relative base so the static build works on GitHub Pages project sites,
// Vercel Hobby and Cloudflare Pages without extra configuration.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  // The libraries ask that their license texts travel with the site.
  build: { license: { fileName: 'licenses.md' } },
  server: {
    host: '0.0.0.0',
    port: 3000,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    testTimeout: 20_000, // building all 78 starter plays is slow on a busy machine
  },
});
