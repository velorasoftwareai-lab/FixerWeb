import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Funkcja Supabase (Deno) importuje „npm:…”; w testach używamy tej samej paczki z node_modules.
    alias: { 'npm:@supabase/supabase-js@2': '@supabase/supabase-js' }
  },
  test: {
    include: ['tests/**/*.test.{js,jsx}'],
    environment: 'jsdom',
    // Testy nie łączą się z żadną bazą: aplikacja działa w trybie lokalnym (demo).
    env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_ANON_KEY: '', TZ: 'Europe/Warsaw' }
  }
});
