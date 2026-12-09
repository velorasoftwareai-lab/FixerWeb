import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.{js,jsx}'],
    environment: 'jsdom',
    // Testy nie łączą się z żadną bazą: aplikacja działa w trybie lokalnym (demo).
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', TZ: 'Europe/Warsaw' }
  }
});
