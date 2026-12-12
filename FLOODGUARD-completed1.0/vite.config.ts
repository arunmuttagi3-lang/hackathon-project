import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [react(), VitePWA({ registerType: 'autoUpdate', includeAssets: ['icons/icon.svg'], manifest: { name: 'FloodGuard', short_name: 'FloodGuard', description: 'Smart Routes. Safer Lives.', theme_color: '#102744', background_color: '#f5f8fc', display: 'standalone', icons: [{ src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }] }, workbox: { navigateFallback: '/index.html', globPatterns: ['**/*.{js,css,html,svg,png,webp}'] } })],
  server: { proxy: { '/api': 'http://127.0.0.1:4317' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:4317' } },
});
