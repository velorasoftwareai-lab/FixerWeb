import React, { useState } from 'react';
import { ArrowLeftToLine, ArrowRightFromLine, Pencil, Plus, Search, Trash2, Wrench } from 'lucide-react';
import { AppActionTile, AppButton, AppInput, AppNotice, AppSelect, AppTextarea, FormField, IconButton, StatusPill, AppSearchInput } from '../../design-system';

// Wzornik wyglądu: żywy podgląd standardu z docs/STANDARD_WYGLADU.md.
// Wszystko, co tu widać, pochodzi z tokens.css i komponentów design-system,
// więc zmiana tokenu od razu zmienia wzornik i cały program.

const TEXT_SIZES = [
  { token: '--fw-text-xl', px: 24, use: 'Tytuł ekranu modułu' },
  { token: '--fw-text-lg', px: 20, use: 'Tytuł okna (kartoteki)' },
  { token: '--fw-text-md', px: 16, use: 'Tytuł sekcji lub panelu' },
  { token: '--fw-text-base', px: 14, use: 'Zwykły tekst, przyciski, menu' },
  { token: '--fw-text-sm', px: 13, use: 'Tabele, pola formularzy' },
  { token: '--fw-text-xs', px: 12, use: 'Etykiety, podpisy, statusy' }
];

const COLORS = [
  { token: '--fw-color-primary', name: 'Akcent (przyciski główne, aktywne menu)' },
  { token: '--fw-color-text-strong', name: 'Tekst główny' },
  { token: '--fw-color-text-muted', name: 'Tekst drugorzędny' },
  { token: '--fw-color-border', name: 'Obramowania' },
  { token: '--fw-color-app-bg', name: 'Tło programu' },
  { token: '--fw-color-surface', name: 'Tło paneli i okien' },
  { token: '--fw-color-success', name: 'Sukces / dostępne' },
  { token: '--fw-color-warning', name: 'Uwaga / dziś' },
  { token: '--fw-color-danger', name: 'Błąd / po terminie' },
  { token: '--fw-color-info', name: 'Informacja / w toku' }
];

const ROUNDS = [
  { token: '--fw-round-sm', use: 'mały przycisk' },
  { token: '--fw-round-md', use: 'przycisk, pole' },
  { token: '--fw-round-lg', use: 'karta, panel' },
  { token: '--fw-round-xl', use: 'okno' },
  { token: '--fw-round-pill', use: 'status' }
];

function GuideSection({ title, hint, children }) {
  return <section className="style-guide-section">
    <header className="style-guide-section-header">
      <h3>{title}</h3>
      {hint && <p>{hint}</p>}
    </header>
    {children}
  </section>;
}

export function StyleGuidePanel() {
  const [text, setText] = useState('');
  return <div className="style-guide">
    <AppNotice variant="info">
      To jest wzornik: wszystkie elementy, z których zbudowany jest program. Każdy moduł używa tylko tych rozmiarów, czcionek i kolorów.
    </AppNotice>

    <GuideSection title="Czcionka i rozmiary tekstu" hint="Jedna czcionka (Inter) i 6 rozmiarów w całym programie.">
      <div className="style-guide-type-list">
        {TEXT_SIZES.map((size) => <div key={size.token} className="style-guide-type-row">
          <span className="style-guide-type-sample" style={{ fontSize: `var(${size.token})` }}>Wypożyczenie W/2026/118</span>
          <span className="style-guide-meta">{size.px} px · {size.use}</span>
        </div>)}
        <div className="style-guide-type-row">
          <span className="style-guide-type-sample style-guide-display">48</span>
          <span className="style-guide-meta">28 px · tylko duże liczby na kafelkach pulpitu</span>
        </div>
      </div>
    </GuideSection>

    <GuideSection title="Przyciski" hint="Trzy rozmiary: mały 30 px (tabele), zwykły 36 px (standard), duży 44 px (ważne akcje). Jeden przycisk główny na ekran.">
      <div className="style-guide-grid">
        <div className="style-guide-row">
          <AppButton variant="primary" size="lg"><Plus size={18} />Duży</AppButton>
          <AppButton variant="primary"><Plus size={16} />Zapisz</AppButton>
          <AppButton variant="primary" size="sm">Mały</AppButton>
          <span className="style-guide-meta">Główny: najważniejsza akcja</span>
        </div>
        <div className="style-guide-row">
          <AppButton variant="secondary" size="lg">Duży</AppButton>
          <AppButton variant="secondary">Anuluj</AppButton>
          <AppButton variant="secondary" size="sm">Mały</AppButton>
          <span className="style-guide-meta">Zwykły: pozostałe akcje</span>
        </div>
        <div className="style-guide-row">
          <AppButton variant="ghost">Więcej</AppButton>
          <AppButton variant="danger"><Trash2 size={16} />Usuń</AppButton>
          <AppButton variant="primary" disabled>Niedostępny</AppButton>
          <span className="style-guide-meta">Dyskretny, usuwanie, wyłączony</span>
        </div>
        <div className="style-guide-row">
          <IconButton label="Edytuj"><Pencil size={15} /></IconButton>
          <IconButton label="Usuń"><Trash2 size={15} /></IconButton>
          <span className="style-guide-meta">Przycisk z ikoną: kwadrat 30 × 30, zawsze z podpisem po najechaniu</span>
        </div>
      </div>
    </GuideSection>

    <GuideSection title="Kafelki szybkich akcji" hint="Na pulpicie i na ekranach dotykowych. Jeden kafelek wyróżniony.">
      <div className="style-guide-tiles">
        <AppActionTile tone="primary" icon={ArrowRightFromLine} title="Wydaj sprzęt" description="nowe wypożyczenie" />
        <AppActionTile icon={ArrowLeftToLine} title="Przyjmij zwrot" description="zwroty dziś: 3" />
        <AppActionTile icon={Wrench} title="Nowy serwis" description="przyjmij sprzęt do naprawy" />
      </div>
    </GuideSection>

    <GuideSection title="Pola formularza" hint="Etykieta zawsze nad polem. Wysokość pola 36 px.">
      <div className="style-guide-form">
        <FormField label="Klient" required><AppInput value={text} onChange={(event) => setText(event.target.value)} placeholder="Nazwa firmy lub nazwisko" /></FormField>
        <FormField label="Status"><AppSelect defaultValue="issued"><option value="issued">Wydane</option><option value="returned">Zwrócone</option></AppSelect></FormField>
        <FormField label="Wyszukaj"><div className="style-guide-search"><Search size={16} /><AppSearchInput placeholder="Sprzęt, numer…" /></div></FormField>
        <FormField label="Uwagi" className="style-guide-form-wide"><AppTextarea rows={3} placeholder="Opis usterki, uwagi do wydania…" /></FormField>
      </div>
    </GuideSection>

    <GuideSection title="Statusy i komunikaty" hint="Kolor zawsze znaczy to samo: zielony dobrze, żółty uwaga, czerwony problem, fioletowy w toku.">
      <div className="style-guide-row">
        <StatusPill label="Dostępny" tone="success" />
        <StatusPill label="Zwrot dziś" tone="warning" />
        <StatusPill label="Po terminie" tone="danger" />
        <StatusPill label="Wydane" tone="info" />
        <StatusPill label="Archiwum" tone="neutral" />
      </div>
      <div className="style-guide-notices">
        <AppNotice variant="success">Zapisano zmiany.</AppNotice>
        <AppNotice variant="warning">Sprzęt ma zaplanowany serwis w tym terminie.</AppNotice>
        <AppNotice variant="error">Nie udało się zapisać. Sprawdź połączenie.</AppNotice>
      </div>
    </GuideSection>

    <GuideSection title="Tabela" hint="Nagłówek 12 px, wiersze 13 px, przyciski w wierszu małe (30 px).">
      <div className="table-scroll style-guide-table">
        <table className="app-table">
          <thead><tr><th>Numer</th><th>Klient</th><th>Sprzęt</th><th>Zwrot</th><th>Status</th><th aria-label="Akcje" /></tr></thead>
          <tbody>
            <tr><td>W/2026/118</td><td>Budmax Sp. z o.o.</td><td>Zagęszczarka 90 kg</td><td>dziś</td><td><StatusPill label="Zwrot dziś" tone="warning" /></td><td><AppButton size="sm">Przyjmij</AppButton></td></tr>
            <tr><td>W/2026/117</td><td>Jan Kowalski</td><td>Młot wyburzeniowy</td><td>4 gru</td><td><StatusPill label="Po terminie" tone="danger" /></td><td><AppButton size="sm">Przyjmij</AppButton></td></tr>
            <tr><td>W/2026/116</td><td>Eko-Dach s.c.</td><td>Rusztowanie, 3 zestawy</td><td>12 gru</td><td><StatusPill label="Wydane" tone="info" /></td><td><AppButton size="sm">Przyjmij</AppButton></td></tr>
          </tbody>
        </table>
      </div>
    </GuideSection>

    <GuideSection title="Kolory" hint="Tylko te kolory. Nowe miejsca w programie biorą je z tokens.css, nigdy wpisane na sztywno.">
      <div className="style-guide-colors">
        {COLORS.map((color) => <div key={color.token} className="style-guide-color">
          <span className="style-guide-swatch" style={{ background: `var(${color.token})` }} />
          <span><strong>{color.name}</strong><code>{color.token}</code></span>
        </div>)}
      </div>
    </GuideSection>

    <GuideSection title="Zaokrąglenia i odstępy" hint="Odstępy: 4, 8, 12, 16, 24, 32 px.">
      <div className="style-guide-row">
        {ROUNDS.map((round) => <div key={round.token} className="style-guide-round" style={{ borderRadius: `var(${round.token})` }}>{round.use}</div>)}
      </div>
    </GuideSection>
  </div>;
}
