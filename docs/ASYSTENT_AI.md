# Asystent AI (serwer MCP „fixer-mcp”)

Asystent AI (Claude, później Gemini) łączy się z Fixerem przez funkcję Supabase `supabase/functions/fixer-mcp/index.ts`.
Funkcja to jeden plik, żeby dało się go wkleić w edytorze funkcji w panelu Supabase.

## Co potrafi

- Odczyt: podsumowanie dnia, szukanie wszędzie, zadania (z osobą przypisaną), komentarze zadań (Zadania i projekty), wypożyczenia, serwis, kalendarz (z urlopami, blokadami i dniami wolnymi), klienci, magazyn (tylko podgląd), notatki, projekty, historia asystenta.
- Zmiany:
  - zadania: dodaj, zmień (także osoba przypisana), komentarz;
  - projekty: nowy projekt (numer jak w programie), nowa sekcja, zmiana statusu, terminu i opisu (Zakończone/Anulowane = do historii, jak w programie);
  - zadania w projektach: dodaj (sekcja, przypomnienie, osoba), zmień (także opis, przypomnienie, osoba, przeniesienie do innej sekcji), komentarz;
  - notatki: dodaj, dopisz, zmień tytuł, status (Aktywna/Archiwum) i przypięcie;
  - wypożyczenia: nowe wypożyczenie (ta sama funkcja bazy `create_rental_with_items` co w programie), przyjęcie zwrotu (całość lub wybrane pozycje, zamknięcie do historii), przedłużenie terminu, uwaga;
  - serwis: nowe zlecenie (z typem zgłoszenia Gwarancyjna / Pogwarancyjna), wpis postępu, status, diagnoza, wykonane prace i koszty (koszt razem liczony jak w programie), poprawa typu zgłoszenia;
  - kalendarz: wydarzenie, urlop, blokada czasu, dzień wolny firmy, zmiana (także godzina i data końca);
  - klienci: dodaj, zmień.
- **Brak usuwania** i brak dostępu do ustawień, użytkowników, uprawnień i kopii zapasowych.
- Każda zmiana trafia do tabeli `ai_activity_log` (stan przed i po). W programie: Ustawienia → Asystent AI (tylko administrator, tylko odczyt).
- Przypomnienia: poranne podsumowanie (godzina w Ustawieniach → Asystent AI, domyślnie 8:30 czasu polskiego) i przypomnienia z pola „przypomnienie” w zadaniach i zadaniach projektów.
- Gdzie trafiają: na czat Fixera (prywatna rozmowa z kontem „Fixer” do osoby z `chat_recipient_user_id` w `ai_assistant_state`; migracja 058) i na Telegram (dopóki jest token; wyłączenie: `telegram_enabled` = false). Wiadomość na czacie wysyła też powiadomienie „czat” na telefon. Konto „Fixer” zakłada funkcja sama: jest nieaktywne (bez logowania, poza listami osób). Osoba z raportem na czacie nie dostaje powiadomienia „Plan na dziś” (push_tick).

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
