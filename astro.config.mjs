import { defineConfig } from 'astro/config';
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

import sitemap from "@astrojs/sitemap";

// https://astro.build/config
export default defineConfig({
  site: 'https://asunaroblog.net',
  srcDir: './src/presentation',
  integrations: [react(), sitemap()],
  image: {
    domains: ['storage.googleapis.com', 'assets.asunaroblog.net']
  },
  vite: {
    plugins: [tailwindcss()],
    server: {
      watch: {
        usePolling: true,
        interval: 1000,
      }
    }
  }
});
