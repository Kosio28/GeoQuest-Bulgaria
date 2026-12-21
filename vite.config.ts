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
      if (!env.VITE_SUPABASE_URL?.trim() || !key) {
        throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in the Netlify production build environment.');
      }
      const mapsKey = env.VITE_GOOGLE_MAPS_API_KEY?.trim();
      if (!mapsKey || mapsKey === 'your_restricted_browser_key_here') {
        throw new Error('Set VITE_GOOGLE_MAPS_API_KEY in the Netlify production build environment.');
      }
    }
  }
  return config;
});
