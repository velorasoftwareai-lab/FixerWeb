# Struktura kodu (od etapu 2, grudzień 2026)

Wcześniej cała aplikacja siedziała w jednym pliku `src/main.jsx` (~21,7 tys. linii).
Teraz `main.jsx` tylko uruchamia aplikację, a kod jest podzielony na foldery:

| Folder | Co tam jest |
| --- | --- |
| `src/app/` | Główny układ: `App.jsx` (stan aplikacji, logowanie, przełączanie modułów), `Topbar.jsx` (wyszukiwarka, motyw, powiadomienia), `Sidebar.jsx`, `LoginScreen.jsx`, `AppChrome.jsx` (dzwonek powiadomień, obsługa błędów), `uiTheme.js` (motywy kolorów), `notifications.js`, `navigation.js` (lista modułów i uprawnienia) |
| `src/features/<moduł>/` | Ekrany poszczególnych modułów: `dashboard`, `clients`, `equipment`, `rentals`, `service`, `calendar`, `projects`, `notes`, `organizer`, `settings`. Pliki `*Module.jsx` to główny ekran modułu, `*Editor.jsx` to okna edycji, `*Helpers.js` to obliczenia bez wyglądu |
| `src/documents/` | Dokumenty do druku: jeden wspólny wzór (`printDocument.js` — nagłówek, strony, sekcje, podpisy, stopka; 6 dokumentów), ich ustawienia (`printDocumentSettings.js`, klucz `print_documents` w app_settings), numeracja (`documentSettings.js`, `numbering.js`) i stare ustawienia zachowane dla zgodności (`documentTemplates.js`) |
| `src/shared/` | Elementy wspólne dla wielu modułów: `DataTable.jsx`, okna (`dialogs.jsx`, `floatingModal.jsx`), eksport CSV/PDF, walidacja, kolory statusów |
| `src/services/` | Odczyt i zapis w bazie Supabase (bez zmian) |
| `src/design-system/` | Standard wyglądu: tokeny (tokens.css), przyciski, pola, okna, kafelki — zasady w `docs/STANDARD_WYGLADU.md` |
| `tests/` | Automatyczne testy (`npm test`) |

## Testy

- `npm test` — szybkie testy (kilka sekund), bez połączenia z bazą.
- `npm run check` — build + testy + sprawdzenie ustawień i kolejności migracji. Uruchamiane też automatycznie na GitHubie przy każdym pull requeście.
- `tests/documents.test.js` porównuje wydruk umowy i protokołów serwisu z zapisanym wzorcem (`tests/__snapshots__`). Jeśli zmiana wyglądu wydruku jest zamierzona, wzorzec odświeża się poleceniem `npx vitest run -u`.
