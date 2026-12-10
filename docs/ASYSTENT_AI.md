# Asystent AI (serwer MCP „fixer-mcp”)

Asystent AI (Claude, później Gemini) łączy się z Fixerem przez funkcję Supabase `supabase/functions/fixer-mcp/index.ts`.
Funkcja to jeden plik, żeby dało się go wkleić w edytorze funkcji w panelu Supabase.

## Co potrafi

- Odczyt: podsumowanie dnia, szukanie wszędzie, zadania, wypożyczenia, serwis, kalendarz, klienci, magazyn (tylko podgląd), notatki, projekty, historia asystenta.
- Zmiany: zadania (dodaj, zmień, komentarz), wypożyczenia (przedłuż termin, dopisz uwagę), serwis (nowe zlecenie, wpis postępu, status), kalendarz (dodaj, zmień), klienci (dodaj, zmień), notatki (dodaj, dopisz), zadania w projektach (dodaj, także do wybranej sekcji; zmień, także przenieś do innej sekcji).
- **Brak usuwania** i brak dostępu do ustawień, użytkowników, uprawnień i kopii zapasowych.
- Każda zmiana trafia do tabeli `ai_activity_log` (stan przed i po). W programie: Ustawienia → Asystent AI (tylko administrator, tylko odczyt).
- Przypomnienia na Telegram: poranne podsumowanie (domyślnie od 7:00 czasu polskiego) i przypomnienia z pola „przypomnienie” w zadaniach i zadaniach projektów.

## Adresy

- Asystent: `https://<projekt>.supabase.co/functions/v1/fixer-mcp/<MCP_SECRET>` — ten adres wkleja się w Claude (Ustawienia → Konektory → Dodaj własny konektor). Adres jest hasłem: nie udostępniać.
- Przypomnienia: `https://<projekt>.supabase.co/functions/v1/fixer-mcp/cron/<CRON_SECRET>` — wywołuje go co 15 minut `pg_cron`.

Zły lub brakujący sekret = odpowiedź 404. Odebranie dostępu: zmienić sekret `MCP_SECRET` w Supabase.

## Wdrożenie (najpierw fixer-test, potem produkcja po „OK”)

1. SQL: `supabase/054_ai_assistant.sql` (dwie nowe tabele, nic nie zmienia w istniejących danych).
2. Funkcja `fixer-mcp`: wkleić `index.ts` (Edge Functions → Deploy a new function → Via Editor) albo `supabase functions deploy fixer-mcp --no-verify-jwt`. **Weryfikacja JWT musi być wyłączona** (funkcja sprawdza sekret sama).
3. Sekrety: albo sekrety funkcji (Edge Functions → Secrets: `MCP_SECRET` min. 24 znaki, `CRON_SECRET` min. 16, `TELEGRAM_BOT_TOKEN`), albo wiersze w tabeli `ai_assistant_state` (klucze `mcp_secret`, `cron_secret`, `telegram_bot_token`; wartość jako jsonb tekst). Tabela ma RLS bez polityk, więc aplikacja jej nie widzi. Sekret funkcji ma pierwszeństwo. Produkcja (2026-12-09) używa tabeli. Wyłączenie przypomnień: klucz `reminders_enabled` = `false`.
4. Telegram: napisać cokolwiek do swojego bota — przy pierwszym uruchomieniu przypomnień funkcja sama zapamięta czat i odpisze „połączono”.
5. Harmonogram przypomnień (SQL, z prawdziwym adresem i sekretem — **nie zapisywać sekretu w repozytorium**):

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule(
  'fixer-ai-reminders',
  '*/15 * * * *',
  $$ select net.http_post(url := 'https://<projekt>.supabase.co/functions/v1/fixer-mcp/cron/<CRON_SECRET>', body := '{}'::jsonb) $$
);
```

## Testy

`tests/fixer-mcp.test.js` sprawdza narzędzia na bazie w pamięci (`tests/helpers/fakeSupabase.js`), protokół MCP i przypomnienia (Telegram podmieniony).
