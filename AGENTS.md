# Fixer — zasady pracy

## Najpierw wersja testowa (staging)

- Działają dwie wersje obok siebie:
  - **wersja do pracy**: fixer-web-five.vercel.app — gałąź `main`, baza Supabase `FixerWeb` (prawdziwe dane, używane codziennie);
  - **wersja testowa**: fixer-web-test.vercel.app — gałąź `staging`, baza Supabase `fixer-test` (osobne dane testowe).
- Każda zmiana trafia najpierw do `staging` (gałąź z poprawką → pull request do `staging`). Dopiero gdy właściciel sprawdzi ją na fixer-web-test.vercel.app i powie „OK”, `staging` łączy się z `main`.
- Wszystkie wersje próbne w Vercelu (preview) łączą się wyłącznie z bazą testową. Prawdziwa baza jest podpięta tylko do produkcji (`main`).
- Zmiany w bazie (pliki `supabase/0NN_*.sql`): najpierw uruchamiane na `fixer-test`, a na prawdziwej bazie dopiero po zgodzie właściciela i po kopii zapasowej. Dane produkcyjne nie mogą zginąć ani się zmienić bez zgody.

## Kod i testy

- Opis folderów: `docs/STRUKTURA_KODU.md`. Nowy kod dodawaj do pliku modułu, którego dotyczy (`src/features/<moduł>/`), a nie do `src/main.jsx`.
- Przed pull requestem: `npm run check` (build + testy). To samo uruchamia się automatycznie na GitHubie.
