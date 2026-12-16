import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

const entry = (name) => fileURLToPath(new URL(`./${name}.html`, import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      // One real HTML file per exact-size route so each URL ships its own
      // <title>/<meta description>/canonical in the raw HTML — no JS needed
      // for crawlers to see the right snippet.
      input: {
        main: entry('index'),
        'photo-and-signature-checker': entry('photo-and-signature-checker'),
        'compress-to-20kb': entry('compress-to-20kb'),
        'compress-to-48kb': entry('compress-to-48kb'),
        'compress-to-100kb': entry('compress-to-100kb'),
        'compress-to-200kb': entry('compress-to-200kb'),
        'signature-under-20kb': entry('signature-under-20kb'),
        'resize-image': entry('resize-image'),
        'resize-to-600x600': entry('resize-to-600x600'),
        'resize-to-200x230': entry('resize-to-200x230'),
        'resize-to-1080x1350': entry('resize-to-1080x1350'),
        'passport-photo-35x45mm': entry('passport-photo-35x45mm'),
        'passport-photo-print-sheet': entry('passport-photo-print-sheet'),
      },
    },
  },
})
