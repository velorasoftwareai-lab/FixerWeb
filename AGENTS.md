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
- Asystent AI (serwer MCP, przypomnienia Telegram): `docs/ASYSTENT_AI.md`. Asystent nigdy nie dostaje czynności usuwania.
- Przed pull requestem: `npm run check` (build + testy). To samo uruchamia się automatycznie na GitHubie.

## Wygląd: jeden standard dla wszystkich modułów

- Kliknięcie w kafelek powiązanego rekordu (klient, sprzęt) otwiera jego kartotekę; zmiana tylko przyciskiem „Zmień” (STANDARD_WYGLADU.md, 6b).
- Zachowanie elementów (okna przesuwane, Esc, askConfirm/showMessage zamiast alert/confirm, ClientChoiceCard, kwadratowe znaczniki, przyciski z napisem): tabela w STANDARD_WYGLADU.md, sekcja 8 — używaj wspólnych komponentów, nie pisz własnych.
- Nawigacja (menu, adresy #/moduł/rekord, Ctrl+K, „+ Nowy”, dolny pasek na telefonie, stos okien z „‹ Wróć”): STANDARD_WYGLADU.md, 6j. Nowy moduł = wpis w `src/app/navigation.js`; nowe okno rekordu = `useRecordRoute`.
- Dokumenty do druku: tylko wspólny wzór `src/documents/printDocument.js` i przycisk „Dokumenty ▾” (`DocumentsMenu`) — STANDARD_WYGLADU.md, 6i.
- Kolory: akcent wybiera użytkownik (5 kolorów, 3 tryby). W CSS tylko `var(--fw-color-…)` lub `rgb(var(--fw-accent-50…800-rgb))`, nigdy stały granatowy; każdą zmianę sprawdź w trybie Jasnym, Pośrednim i Ciemnym (STANDARD_WYGLADU.md, 5) i z `npm run lint`.
- Okna nigdy nie ucinają treści ani przycisków: okno samo rośnie z treścią (do wysokości ekranu), nie da się go zmniejszyć poniżej treści, przyciski są w stopce okna (`footer`) i zawsze widoczne (STANDARD_WYGLADU.md, sekcja 8, „Rozmiar okna”). Używaj `ResizableModalFrame`/`FloatingPanelWindow`, które robią to same.
- Przed zgłoszeniem „gotowe”: zrzuty każdego zmienionego okna (komputer + telefon, oba motywy) i poprawione błędy.
- Zasady: `docs/STANDARD_WYGLADU.md`, podgląd na żywo: Ustawienia → Wzornik wyglądu. Wartości tylko z `src/design-system/tokens.css`.
- Przyciski tylko `AppButton` (rozmiary sm 30 / md 36 / lg 44 px), pola `FormField` + `AppInput`/`AppSelect`, statusy `StatusPill`, komunikaty `AppNotice`, kafelki `AppActionTile`.
- Rozmiar tekstu tylko `var(--fw-text-…)` (12, 13, 14, 16, 20, 24 px), zaokrąglenia `var(--fw-round-…)`, kolory `var(--fw-color-…)`. Żadnych własnych px, #hex ani nowych klas przycisków w modułach.
- `npm run verify:design` (część `npm run check`) zatrzyma zmianę, która łamie te zasady.
