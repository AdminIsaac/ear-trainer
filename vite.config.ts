import { defineConfig } from 'vitest/config'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './', // works from any folder, e.g. a GitHub Pages project site
  plugins: [
    preact(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/*.png'],
      manifest: {
        name: 'Ear Trainer',
        short_name: 'Ear Trainer',
        description: 'Ear training for keyboard players',
        display: 'standalone',
        start_url: './',
        scope: './',
        background_color: '#eceef1',
        theme_color: '#15171c',
        icons: [
          { src: 'icons/192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,mp3}'] },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'] },
})
