import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'node:path';

const config = defineConfig({
  build: {
    rollupOptions: {
      input: {
        game: resolve(import.meta.dirname, 'index.html'),
        admin: resolve(import.meta.dirname, 'admin.html'),
        leaderboard: resolve(import.meta.dirname, 'leaderboard.html'),
      },
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/mapillary-js/')) return 'mapillary';
          if (id.includes('/node_modules/maplibre-gl/')) return 'maplibre';
        },
      },
    },
  },
});

export default defineConfig(({ command, mode }) => {
  if (command === 'build') {
    const env = loadEnv(mode, import.meta.dirname, 'VITE_');
    const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
    if (key && !key.startsWith('sb_publishable_')) {
      throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY must be a browser publishable key.');
    }
    if (process.env.NETLIFY === 'true' && process.env.CONTEXT === 'production') {
      const url = env.VITE_SUPABASE_URL?.trim();
      const mapillaryToken = env.VITE_MAPILLARY_ACCESS_TOKEN?.trim();
      if (!url || !key || !mapillaryToken?.startsWith('MLY|')) {
        throw new Error('Configure VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY and VITE_MAPILLARY_ACCESS_TOKEN for Netlify production builds.');
      }
      if (!URL.canParse(url) || new URL(url).protocol !== 'https:') {
        throw new Error('VITE_SUPABASE_URL must be an HTTPS URL.');
      }
    }
  }
  return config;
});
