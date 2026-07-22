/**
 * Vite config untuk membangun versi offline mandiri (single HTML file).
 *
 * - base: './'        → semua path relatif, aman untuk file:// protocol
 * - vite-plugin-singlefile → inline semua JS + CSS ke dalam satu HTML
 * - Tidak membutuhkan env PORT atau BASE_PATH
 *
 * Jalankan dengan:
 *   pnpm --filter @workspace/emc-admission run build:offline
 *
 * Output: public/emc-admission-app.html
 */

import path from 'path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

export default defineConfig({
  // Base path relatif — wajib agar file:// URL bekerja
  base: './',

  plugins: [
    react(),
    tailwindcss(),
    // Inline semua JS, CSS, dan aset ke dalam satu HTML file
    viteSingleFile(),
  ],

  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
      '@assets': path.resolve(import.meta.dirname, '..', '..', 'attached_assets'),
    },
    dedupe: ['react', 'react-dom'],
  },

  root: path.resolve(import.meta.dirname),

  build: {
    // Output ke folder sementara — script build:offline akan menyalinnya
    outDir: path.resolve(import.meta.dirname, 'dist/offline'),
    emptyOutDir: true,

    // Inline semua aset (gambar, font, dll.) tanpa batas ukuran
    assetsInlineLimit: 100_000_000,

    // Jangan pisahkan CSS — harus masuk ke satu file
    cssCodeSplit: false,

    rollupOptions: {
      // Entry point khusus offline (tanpa Google Fonts CDN)
      input: path.resolve(import.meta.dirname, 'offline.html'),

      output: {
        // Nonaktifkan code splitting agar semua JS masuk ke satu chunk
        manualChunks: undefined,
        inlineDynamicImports: true,
      },
    },
  },
});
