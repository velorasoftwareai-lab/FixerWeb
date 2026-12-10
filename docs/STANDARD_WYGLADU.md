# Fixer — standard wyglądu

Obowiązuje w **każdym** module i w każdej nowej funkcji. Cel: program wygląda
i działa tak samo wszędzie, więc kto nauczy się jednego modułu, umie wszystkie.

Styl: **A+C** (wybrany 7.12.2026; kolor przewodni granatowy zamiast morskiego, decyzja z tego samego dnia) — jasny, czytelny, menu z boku,
duże kafelki szybkich akcji na pulpicie i na ekranach dotykowych.

Podgląd na żywo: **Ustawienia → Wzornik wyglądu** (`src/features/settings/StyleGuidePanel.jsx`).
Jedyne źródło wartości: `src/design-system/tokens.css`.

## 1. Czcionka i tekst

Jedna czcionka: **Inter** (`var(--fw-font-family)`, wgrywana z `@fontsource-variable/inter`).

| Token | Rozmiar | Do czego |
|---|---|---|
| `--fw-text-xl` | 24 px | tytuł ekranu modułu |
| `--fw-text-lg` | 20 px | tytuł okna (kartoteki) |
| `--fw-text-md` | 16 px | tytuł sekcji / panelu, duży przycisk |
| `--fw-text-base` | 14 px | zwykły tekst, przyciski, menu |
| `--fw-text-sm` | 13 px | tabele, pola formularzy, mały przycisk |
| `--fw-text-xs` | 12 px | etykiety, podpisy, statusy, nagłówki tabel |
| `--fw-text-display` | 28 px | tylko duże liczby na kafelkach pulpitu |

Nic mniejszego niż 12 px w interfejsie. Wyjątek: podgląd wydruku dokumentów,
bo odwzorowuje papier.

Grubość: 400 tekst, 500 etykiety i przyciski, 600 tytuły i przycisk główny, 700 tytuły ekranów i liczby.

## 2. Przyciski

Zawsze komponent `AppButton` (`src/design-system`). Nigdy własna klasa z własnym rozmiarem.

| Rozmiar | Wysokość | Tekst | Gdzie |
|---|---|---|---|
| `size="sm"` | 30 px | 13 px | w wierszach tabel, paski narzędzi, filtry |
| `size="md"` (domyślny) | 36 px | 14 px | akcje modułu, formularze, stopki okien |
| `size="lg"` | 44 px | 16 px | najważniejsza akcja ekranu, ekrany dotykowe |

Rodzaje (`variant`):

- `primary` — najważniejsza akcja; **jeden na ekran lub okno** (np. „Zapisz”, „Nowe wypożyczenie”).
- `secondary` — pozostałe akcje („Anuluj”, „CSV”, „PDF”).
- `ghost` — dyskretne akcje w treści („Więcej”, „Przejdź”).
- `danger` — usuwanie i nieodwracalne akcje; zawsze z potwierdzeniem.

Przycisk z samą ikoną: `IconButton` z `label` (podpis po najechaniu), kwadrat 30×30
(w topbarze i zamykanie okna 36×36). Ikony: `lucide-react`, 16 px w przyciskach.

Szybkie akcje na pulpicie i ekranach dotykowych: `AppActionTile` (jeden `tone="primary"`).

## 3. Pola formularza

- `FormField` + `AppInput` / `AppSelect` / `AppTextarea`. Etykieta zawsze nad polem.
- Wysokość pola 36 px, tekst 13 px, zaokrąglenie `--fw-round-md`.
- Pole obowiązkowe: `required` (gwiazdka). Błąd: `error="…"` pod polem.

Pole wyszukiwania zawsze jako `AppSearchInput` (z design-system), nigdy zwykły `<input>`.
Dzięki temu przeglądarka nie podpowiada w nim zapisanych loginów, haseł ani e-maili.

## 4. Statusy i komunikaty

Kolor zawsze znaczy to samo:

| Ton | Kolor | Przykłady |
|---|---|---|
| `success` | zielony | dostępny, zwrócone, gotowe, zapisano |
| `warning` | żółty | zwrot dziś, czeka na części, uwaga |
| `danger` | czerwony | po terminie, uszkodzony, błąd |
| `info` | niebieski | wydane, w toku, informacja |
| `neutral` | szary | archiwum, brak |

- Status w tabeli lub kartotece: `StatusPill` (`tone` albo automatycznie z nazwy).
- Komunikat: `AppNotice variant="info|success|warning|error"`.
- Kolor akcentu (granatowy) **nie** jest kolorem statusu — tylko akcje i zaznaczenie.

## 4a. Kolory oznaczeń (statusy, notatki, projekty, sekcje)

- Jeden zestaw kolorów dla całego programu: `src/shared/colorPalette.js` (niebieski, zielony, żółty, pomarańczowy, czerwony, szary, jasnoszary). Bez fioletu, indygo, turkusu i różu.
- Znaczenie statusu: szary = nowe / nieruszone, niebieski = w trakcie, pomarańczowy = czeka / wstrzymane, zielony = gotowe / zakończone, czerwony = problem, jasnoszary = zamknięte.
- Wybór koloru rekordu tylko `ItemColorPicker` (`src/shared/ItemColorPicker.jsx`), bez własnego koloru spoza zestawu. Stare, dowolne kolory z bazy są pokazywane jako najbliższy kolor z zestawu (`toPaletteColor`), dane się nie zmieniają.
- Kolor rekordu pokazuje jeden znacznik: pasek 3 px z lewej (lista, karty, telefon). Status pokazuje tylko etykieta `StatusPill`; strzałka zmiany statusu jest w środku etykiety.
- Inicjały osoby: `getMemberInitials` (jedno słowo → 1 litera, imię i nazwisko → 2), wszędzie tak samo.

## 5. Odstępy, zaokrąglenia, kolory

- Odstępy: `--fw-gap-1…6` = 4, 8, 12, 16, 24, 32 px.
- Zaokrąglenia: `--fw-round-xs` 4, `sm` 6 (mały przycisk), `md` 8 (przycisk, pole),
  `lg` 12 (karta, panel, kafelek), `xl` 16 (okno), `pill` (status, avatar).
- Kolory: tylko `var(--fw-color-…)` z `tokens.css` (tło, panel, tekst, obramowanie,
  akcent, success/warning/danger/info). Nigdy `#hex` ani `rgba()` wpisane w module.
- **Motyw i kolor akcentu wybiera użytkownik** (Ustawienia › Motyw i kolory):
  tryb Jasny / Pośredni / Ciemny + akcent Granatowy / Grafitowy / Zielony / Bordowy /
  Pomarańczowy (`src/app/uiTheme.js`, zapis na koncie). Odcienie akcentu w CSS:
  `rgb(var(--fw-accent-700-rgb))`, `rgba(var(--fw-accent-400-rgb), .2)` (odcienie 50–800).
  Stały granatowy w CSS jest blokowany przez `npm run verify:design`.
  Kolory statusów (sukces, ostrzeżenie, błąd, info) są stałe dla trybu — nie zależą od akcentu.
- Każdy nowy element sprawdzaj w 3 trybach; tła statusów (`--fw-color-*-bg`) muszą mieć
  wartości w każdym trybie (`tokens.css`), inaczej w Pośrednim zostają jasne tła z trybu jasnego.

## 6. Układ ekranu modułu

1. Topbar: tytuł modułu (24 px) + wyszukiwarka globalna.
2. Pasek akcji modułu: jeden przycisk `primary` (np. „+ Nowe zlecenie”), potem `secondary` (CSV, PDF).
3. Panel z filtrami (pola 36 px, „Wyczyść” jako `secondary`) i tabelą `DataTable`.
4. Szczegóły rekordu w oknie (`AppModal` / kartoteka): tytuł 20 px, treść w sekcjach,
   w stopce po prawej „Anuluj” (`secondary`) i „Zapisz” (`primary`).

## 6a. Telefon i tablet

Style w `src/styles/modules/responsive.css`:

- do 1024 px: menu boczne chowa się pod przyciskiem „Menu” (☰) w topbarze;
  panele jeden pod drugim, tabele przewijane w poziomie (min. 880 px szerokości);
- do 640 px: okna na cały ekran, filtry jeden pod drugim, przyciski i pola 44 px,
  tekst w polach 16 px (telefon nie powiększa wtedy ekranu), kafelki pulpitu po 2 w rzędzie.

Nowy ekran sprawdzaj też na szerokości telefonu (390 px) i tabletu (810 px).

## 6b. Powiązane rekordy (kafelek klienta, sprzętu itp.)

Gdy rekord pokazuje powiązany rekord (np. klienta w wypożyczeniu, serwisie, projekcie):

- kliknięcie w kafelek albo nazwę **otwiera kartotekę** tego rekordu (np. kartotekę klienta);
- zmiana powiązania **tylko przyciskiem „Zmień”** obok kafelka (otwiera listę wyboru);
- gdy nic nie jest wybrane, kafelek pokazuje „Wybierz” i kliknięcie otwiera listę wyboru.

Dla klienta używaj `ClientChoiceCard` z `onOpen` (kartoteka) i `onChange` (wybór);
zapis z kartoteki przez `saveClientRecord` (`src/features/clients/clientSave.js`).

## 6c. Spójność całego programu (priorytet)

- Zmiana koloru, tła lub stylu w jednym miejscu = ta sama zmiana we **wszystkich** modułach i widokach
  (np. kalendarz: Dzień, Tydzień, Miesiąc i Agenda wyglądają tak samo).
- Kolory tylko z tokenów (`--fw-color-*`), żeby działały w motywie jasnym, pośrednim i ciemnym.
- Po każdej zmianie wyglądu sprawdź wszystkie widoki modułu w motywie jasnym **i** ciemnym.

## 7. Jak pilnujemy standardu

- `npm run verify:design` (część `npm run check`, uruchamiane też na GitHubie):
  - `font-size`, `border-radius`, `font-family` w CSS tylko z tokenów — inaczej błąd;
  - liczba kolorów wpisanych na sztywno w pliku CSS nie może rosnąć
    (limity w `scripts/design-standard-baseline.json`). Po uporządkowaniu modułu:
    `npm run verify:design -- --update`, żeby obniżyć limit.
- Nowy element, którego nie ma we wzorniku: najpierw dodaj go do `src/design-system`
  i do Wzornika, dopiero potem użyj w module.

## 6d. Ustawienia (układ v3)

- Menu Ustawień ma grupy: Firma, Praca, Wygląd, Dane i dostęp. Nowa opcja trafia do istniejącej sekcji, a nie do nowej pozycji menu, jeśli tylko pasuje.
- Tytuł i opis sekcji pokazuje panel (`SettingsSectionShell` z `title`, `description`, `actions`). Nie powtarzamy go w treści.
- Treść to płaskie sekcje `.settings-flat-section` z tytułem `.settings-flat-title` (małe, WIELKIE litery) i polami w siatce `.settings-grid4` (`sg-span-2`, `sg-span-4`). Bez kart w kartach.
- Style: `src/styles/modules/settings-v3.css`.

## 6e. Telefon (do 640 px)

- Telefon ma osobny, prosty widok, nie zmniejszony komputer. Style: `src/styles/modules/responsive-phone.css`.
- Każda lista `DataTable` na telefonie zamienia się w karty. Kolumny oznaczamy polem `mobile`: `'title'` (nazwa), `'sub'` (linia opisu), `'badge'` (status), `'meta'` (numer, termin). Opcjonalnie `mobileValue(row)` z krótkim tekstem. Bez oznaczeń: 1. kolumna = tytuł, 2. = opis.
- Pasek filtrów `client-filter-bar` ma jako pierwszy element `<FilterToggle />`, a jako drugi pole szukania. Na telefonie widać tylko szukanie i przycisk „Filtry”.
- Przyciski eksportu (CSV, PDF) mają klasę `phone-hide`. Na telefonie widać tylko główne akcje.

## 6f. Telefon: widoki w „Filtrach”, bez bocznych paneli
- Zakładki widoku listy (Aktywne / Po terminie / Zakończone…) mają klasę `module-view-tabs`. Na telefonie są ukryte, a ten sam wybór jest polem `PhoneViewSelect` w pasku filtrów (zaraz po polu Szukaj). Przy pasku zostaje jeden rząd: szukaj + „Filtry”. `FilterToggle active` pokazuje kropkę, gdy wybrany jest inny widok niż domyślny.
- Na telefonie i tablecie (≤1024 px) nie ma bocznych paneli szczegółów ani zwijanych pasków. Klik w pozycję otwiera ją na pełnym ekranie, na górze przycisk powrotu „‹ Nazwa listy”. Wzór: Notatki (`notes-fullscreen-layout`) i Zadania i projekty (`projects-stacked`: lista → projekt → zadanie).
- Status na karcie zawsze w jednej linii.

## 6g. Telefon: kompaktowe okna (tylko podstawy)
- Telefon pokazuje podstawowe pola i akcje. Pełny zestaw zostaje na komputerze. Dane ukrytych pól się nie zmieniają.
- W stopce okna na telefonie nie ma „Anuluj/Zamknij” (zamyka X w nagłówku): taki przycisk dostaje `phone-hide`. Pusta stopka sama znika. Przyciski stopki stoją w jednym rzędzie, krótkie etykiety (`phone-only` / `phone-hide` na fragmentach tekstu, np. „Zwrot”, „Wydaj”, „Dane”).
- Dokumenty (PDF, umowy) i podsumowania w stopce: tylko komputer.
- Zlecenie serwisowe na telefonie: nagłówek = klient + Status + Planowany termin; zakładki Zlecenie/Postępy/Kosztorys; reszta pól w „Szczegóły zlecenia”.
- Siatka pól w oknach (`service-card-grid`) na telefonie: krótkie pola parami, długie (span, textarea, data z godziną) na całą szerokość.
- Na telefonie nie ma widocznych pasków przewijania.

## 6h. Praca zespołowa (Zadania i projekty — wzorzec)
- Jeden widok naraz: lista → projekt (tablica) → zadanie w oknie (`project-task-window`, Esc/klik w tło zamyka). Bez bocznych paneli na komputerze.
- Eksport zawsze jednym przyciskiem `ExportMenu` („Eksport ▾”: CSV, PDF), ukrytym na telefonie.
- Osoby pokazujemy tylko przez `UserAvatar` (kółko z inicjałami w kolorze użytkownika) i wybieramy przez `AssigneeSelect` (`src/shared/team.jsx`). Pola osoby są ukryte, gdy baza nie ma migracji 053 (`checkAssigneeSupport`).
- Komentarze piszemy w `MentionTextarea` (@ podpowiada osoby), wyświetlamy przez `MentionText`. Wzmianka i przypisanie dają powiadomienie w dzwonku (`src/app/notifications.js`).
- Przełącznik układu („Sekcje | Statusy”) to `work-type-switch`, jak w Notatkach. Tablica statusów: kolumny `StatusPill`, przeciąganie zmienia status. Na telefonie tylko sekcje.
- Priorytet pokazujemy tylko, gdy nie jest „Normalny”; typ (zadanie/projekt) ikoną, nie kolorowym paskiem.

## 6i. Dokumenty do druku (jeden wzór)
- Wszystkie dokumenty (umowa, protokół wydania, protokół zwrotu, przyjęcie do serwisu, wydanie z serwisu, kosztorys) składa `buildPrintDocumentHtml` z `src/documents/printDocument.js`. Ten sam szkielet: logo lub nazwa firmy + ramka „rodzaj, numer, data”, linia w kolorze dokumentów, pasek faktów, opisane strony, sekcje, podpisy, stopka z danymi firmy, „Strona x z y”.
- Czcionka Inter (ta sama co w programie), daty dd.mm.rrrr, NIP z kreskami, kwoty „1 234,50 zł”. Bez kodów `{{…}}` na wydruku.
- Nowy dokument = nowy rodzaj w `PRINT_DOCUMENT_KINDS` (`printDocumentSettings.js`) + funkcja budująca sekcje z gotowych klocków (`table`, `summary`, `text`, `kv`, `terms`). Nie piszemy własnego HTML ani CSS wydruku.
- Drukowanie z okna rekordu: jeden przycisk „Dokumenty ▾” w stopce (`DocumentsMenu`), podgląd w `PrintDocumentModal` z jednym przyciskiem „Drukuj / zapisz PDF”.
- Użytkownik zmienia tylko: kolor, stopkę, tytuł, opisy stron i podpisów, dodatkowy tekst, punkty warunków, które sekcje i kolumny pokazać (Ustawienia › Dokumenty › Wzory dokumentów; podgląd = wydruk).

## 6j. Nawigacja (wariant B)
- **Menu boczne** w grupach: Pulpit · Praca (Wypożyczenia, Serwis, Magazyn, Klienci) · Organizacja (Zadania i projekty, Kalendarz, Notatki, Czat) · Ustawienia. Kolejność, nazwy i adresy tylko w `src/app/navigation.js` (`modules`). Czerwony licznik = rzeczy po terminie (`navCounts.js`), kropka przy Czacie = nowe wiadomości.
- **Adresy**: każdy moduł ma własny adres (`#/wypozyczenia`), otwarty rekord też (`#/serwis/<id>`, `#/klienci/nowe`). F5 wraca w to samo miejsce, Wstecz zamyka okno. Nowe okno rekordu w module = `useRecordRoute` (`src/shared/useRecordRoute.js`).
- **Górny pasek** (komputer): tytuł modułu, „Szukaj wszędzie” (Ctrl+K lub „/”) z szybkimi akcjami, „+ Nowy ▾” (lista `CREATE_ACTIONS`), dzwonek. Nowa szybka akcja = wpis w `CREATE_ACTIONS`, nie osobny przycisk.
- **Przyciski tworzenia** zawsze „Nowy/Nowa/Nowe …” (Nowy klient, Nowe zadanie, Nowa notatka).
- **Listy**: filtry zwinięte pod „Filtry” (kropka = aktywny filtr), pod tabelą liczba pozycji (`formatRowCount`), kolumna Lp. domyślnie ukryta.
- **Telefon**: dolny pasek (Pulpit, Wypożyczenia, Serwis, Zadania, Więcej) z licznikami — moduły z `phoneTab: true`; nagłówek w jednej linii (tytuł, lupa, dzwonek); główna akcja modułu = okrągły „+” (pierwszy `app-button-primary` w `.module-actions`). Kalendarz startuje od Agendy (bez widoku tygodnia), Ustawienia = lista sekcji → jedna sekcja z „‹ Ustawienia”.
- **Okna**: duże okno otwarte z innego okna chowa rodzica i ma „‹ <tytuł rodzica>” (stos w `ResizableModalFrame`). Okno-dziecko renderować obok okna-rodzica, nie zamiast niego.
- **Pulpit**: 4 kafelki akcji, jedna lista „Na dziś” (Po terminie / Dziś / Do wydania klientom), „W skrócie”, zwroty w 7 dni. Bez ustawień widoczności.

## 6k. Menu prawego kliku (wariant B, 2026-12-09)

- Jedno menu dla całego programu: `ContextMenu` (`src/shared/ContextMenu.jsx`). W tabelach buduje je `DataTable` — moduł podaje tylko `getRowMenuTitle`, `getRowCopyFields` i `customRowActions`.
- **Nagłówek = nazwa rekordu** (klient, numer wypożyczenia/zlecenia, nazwa sprzętu/zadania) + jedna linia opisu (status, termin, miasto). Nigdy „Operacje”.
- **Zaznaczony element:** wiersz/karta/wydarzenie, na którym kliknięto, jest podświetlony, dopóki menu jest otwarte (`target`).
- **Kolejność zawsze ta sama:** Otwórz → szybkie akcje modułu → Historia → Drukuj ▸ → Kopiuj ▸ → Duplikuj → Usuń (czerwone, na dole, oddzielone linią).
- **Podmenu** (▸) zamiast długiej listy: dokumenty (`group: 'print'` w `customRowActions`), kopiowanie pól, zmiana statusu/stanu/osoby/terminu/priorytetu, przedłużenie terminu. Aktualna wartość w podmenu ma ✓.
- Pozycja widoczna tylko wtedy, gdy da się ją wykonać (`visible`). Bez podwójnych „Otwórz” i „Edytuj” robiących to samo.
- Zwarte: pozycje 28 px, tekst 13 px, szerokość do 280 px.
- Szybkie akcje zadań i projektów: `src/features/projects/workMenu.js` (lista, tabele w oknie projektu, karty na tablicy).
- Telefon: bez zmian (karty, menu nie jest potrzebne do podstawowej pracy).

## 8. Zachowanie elementów (obowiązkowe, pilnowane przez `npm run verify:design`)

Każdy element zachowuje się tak samo w każdym module. Nowa funkcja **używa wspólnych komponentów** — nie pisze własnych odpowiedników.

| Element | Jak ma działać | Wspólny komponent |
|---|---|---|
| Kartoteka / okno rekordu (klient, sprzęt, serwis, wypożyczenie, projekt) | Przesuwane za nagłówek, rozmiar zmieniany w prawym dolnym rogu, pozycja i rozmiar zapamiętane. Nagłówek: mały napis nad tytułem (np. „PROJEKT”), duży tytuł, „×” po prawej. Esc zamyka. Przyciski na dole po prawej: Anuluj/Zamknij + główny (granatowy) ostatni. | `ResizableModalFrame` (`src/shared/floatingModal.jsx`) |
| Rozmiar okna — **nic nie może być ucięte** (zasada Mike'a, 2026-12-10) | Okno ma wysokość = większa z (rozmiar ustawiony przez użytkownika, wysokość treści), najwyżej do wysokości ekranu. Rozwinięcie sekcji (np. komentarze) **samo powiększa okno**; zwinięcie wraca do rozmiaru użytkownika. Okna nie da się zmniejszyć tak, żeby coś ucięło — uchwyt zatrzymuje się na wysokości treści. Dopiero przy pełnej wysokości ekranu treść przewija się w środku, a przyciski w stopce (`footer`) są **zawsze widoczne** na dole. Akcje okna dawaj do `footer`, nie do treści. Sekcje w oknie nie mogą być ściskane (`min-height:0` + `overflow:hidden` na treści, która ma być widoczna) — mają mieć naturalną wysokość. Obszary, które mają przewijać się same (tabele `.table-scroll`, pola tekstowe, obszar o rozmiarze ustawionym ręcznie albo z `data-window-no-grow`), nie rozpychają okna. `min-width`/`min-height` okien zawsze w formie `min(…px, calc(100vh - 32px))`, żeby okno mieściło się na małym ekranie. | `ResizableModalFrame`, `FloatingPanelWindow` (`fitWindowHeightToContent` w `src/shared/floatingModal.jsx`) |
| Okno otwarte z innego okna (kartoteka klienta z wypożyczenia, wybór sprzętu, zwrot) | Okna się nie nakładają: poprzednie okno chowa się, nowe ma w nagłówku „‹ <tytuł poprzedniego>”, który je zamyka i wraca. Wstecz w przeglądarce działa tak samo. Okno-dziecko renderować **obok** okna-rodzica (nie zamiast niego). | stos okien w `ResizableModalFrame` (`useWindowStack`) |
| Okno z własnym nagłówkiem panelu (zadanie) | Tak samo jak kartoteka. | `FloatingPanelWindow` |
| Małe okno pytania / formularz (nowa sekcja, potwierdzenie) | Przesuwane za nagłówek, Esc zamyka, przyciski na dole po prawej. | `ModalFrame`, `ConfirmDialog` |
| Pytanie „czy na pewno?” i komunikat | Zawsze okno programu, nigdy systemowe `alert()`/`confirm()` przeglądarki. | `askConfirm()`, `showMessage()` (`src/shared/dialogs.jsx`) |
| Powiązany klient w oknie | Kafelek: klik = kartoteka klienta, „Zmień” = wybór innego, opcjonalnie „×” = odpięcie. | `ClientChoiceCard` |
| Znacznik (checkbox) i odhaczanie zadania | Kwadrat 16 px, zaokrąglenie xs, zaznaczony = granatowe tło + biały ptaszek. Nigdy kółka. | styl globalny w `shell.css`, `TaskDoneToggle` |
| Akcje w oknie (usuń, oznacz jako zakończone) | Przycisk z ikoną **i napisem** (`AppButton` secondary, usuń z klasą `danger-action`), nie same ikonki. | `AppButton` |
| Zakładki w oknie | `AppTabs` z klasą `record-tabs` (jak Serwis, Magazyn, Klienci, Projekt). | `AppTabs` |
| Zakładki widoku listy | `module-view-tabs`; na telefonie zamieniane na „Widok” w panelu Filtry. | `PhoneViewSelect`, `FilterToggle` |
| Menu prawego kliku (tabele, czat, projekty, kalendarz, pulpit, notatki) | Jedno wspólne menu: nagłówek z nazwą rekordu, podświetlony element, stała kolejność, podmenu ▸, „Usuń” czerwone na dole. Zamyka się klikiem obok, Esc, przewinięciem. Szczegóły: 6k. | `ContextMenu` (`src/shared/ContextMenu.jsx`) |
| Eksport | Jeden przycisk „Eksport ▾” (CSV, PDF), ukryty na telefonie. | `ExportMenu` |
| Dokumenty do druku | Jeden przycisk „Dokumenty ▾” w stopce okna rekordu, podgląd z „Drukuj / zapisz PDF”; wygląd tylko ze wspólnego wzoru (6i). | `DocumentsMenu`, `PrintDocumentModal`, `buildPrintDocumentHtml` |
| Osoby | Kółko z inicjałami w kolorze użytkownika; wybór z listy zespołu. | `UserAvatar`, `AssigneeSelect` |
| Status | Kolorowy znacznik statusu, ten sam kolor w całym programie. | `StatusPill` |
| Daty na ekranie | Zawsze dd.mm.rrrr (nie 2026-12-10). | `formatDashboardDate`, `formatServiceDateTime` |
| Telefon (≤ 640 px) | Okna pełnoekranowe i nieruchome, bez Anuluj/Zamknij, tylko podstawowe pola. | `phone-hide`, `phone-only`, `useIsPhone` |

Automatyczne sprawdzenie (`npm run verify:design`, część `npm run check`) blokuje: własne okna z klasą `modal-backdrop`/`modal-card` poza wspólnymi komponentami, `alert()`/`confirm()` przeglądarki, własne przyciski „Zmień” poza `ClientChoiceCard`, własne menu kontekstowe poza `ContextMenu` i własne wydruki HTML poza `printDocument.js`/`exportTable.js`.

Przed oddaniem zmiany: zrzuty **każdego** zmienionego okna na komputerze i telefonie, w jasnym i ciemnym motywie; błędy poprawić przed zgłoszeniem „gotowe”.
