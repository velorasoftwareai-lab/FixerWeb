// Jeden wspólny wzór dokumentów (wariant B, 2026-12).
// Każdy dokument ma ten sam szkielet; tutaj są tylko rzeczy, które użytkownik może zmienić:
// tytuł, dodatkowy tekst, warunki, podpisy, które sekcje i kolumny pokazać.
import { APP_SETTING_KEYS, getAppSetting, persistAppSetting, setAppSettingCache } from '../services/appSettingsService';

export const DEFAULT_DOCUMENT_ACCENT = '#1e3a8a';

export const EQUIPMENT_COLUMN_OPTIONS = [
  { key: 'lp', label: 'Lp.' },
  { key: 'name', label: 'Nazwa' },
  { key: 'brandModel', label: 'Marka / model' },
  { key: 'serial', label: 'Nr seryjny' },
  { key: 'inventory', label: 'Nr inwentarzowy' },
  { key: 'barcode', label: 'Kod kreskowy' },
  { key: 'quantity', label: 'Ilość' },
  { key: 'priceDay', label: 'Cena netto / dzień' },
  { key: 'condition', label: 'Stan' },
  { key: 'notes', label: 'Uwagi' }
];

const columns = (enabled) => Object.fromEntries(EQUIPMENT_COLUMN_OPTIONS.map(({ key }) => [key, enabled.includes(key)]));

export const PRINT_DOCUMENT_KINDS = [
  {
    id: 'rentalAgreement',
    group: 'Wypożyczenia',
    label: 'Umowa wypożyczenia',
    where: 'Okno wypożyczenia › Dokumenty',
    legacyId: 'rentalAgreement',
    hasColumns: true,
    sections: [
      ['intro', 'Zdanie o zawarciu umowy'],
      ['equipment', 'Tabela sprzętu'],
      ['costs', 'Podsumowanie kosztów'],
      ['terms', 'Warunki umowy'],
      ['notes', 'Uwagi z wypożyczenia']
    ],
    defaults: {
      title: 'Umowa wypożyczenia sprzętu',
      extraText: '',
      terms: [
        'Wynajmujący przekazuje sprzęt sprawny technicznie.',
        'Najemca potwierdza odbiór sprzętu wymienionego w tabeli.',
        'Najemca odpowiada za uszkodzenie i utratę sprzętu od chwili wydania do zwrotu.',
        'Sprzęt należy zwrócić w ustalonym terminie. Zwrot po terminie może skutkować dodatkowymi opłatami.',
        'Wszelkie uszkodzenia należy zgłosić niezwłocznie.',
        'Umowę sporządzono w dwóch jednobrzmiących egzemplarzach.'
      ],
      leftParty: 'Wynajmujący',
      rightParty: 'Najemca',
      signatureLeft: 'Wynajmujący',
      signatureRight: 'Najemca',
      sections: { intro: true, equipment: true, costs: true, terms: true, notes: true },
      columns: columns(['lp', 'name', 'brandModel', 'serial', 'quantity', 'priceDay'])
    }
  },
  {
    id: 'issueProtocol',
    group: 'Wypożyczenia',
    label: 'Protokół wydania',
    where: 'Okno wypożyczenia › Dokumenty',
    legacyId: 'issueProtocol',
    hasColumns: true,
    sections: [
      ['equipment', 'Tabela wydanego sprzętu'],
      ['terms', 'Oświadczenia'],
      ['notes', 'Uwagi z wypożyczenia']
    ],
    defaults: {
      title: 'Protokół wydania sprzętu',
      extraText: '',
      terms: [
        'Sprzęt wymieniony w tabeli został wydany kompletny i sprawny technicznie.',
        'Odbierający potwierdza odbiór sprzętu bez zastrzeżeń, chyba że wpisano je w uwagach.'
      ],
      leftParty: 'Wydający',
      rightParty: 'Odbierający',
      signatureLeft: 'Wydał',
      signatureRight: 'Odebrał',
      sections: { equipment: true, terms: true, notes: true },
      columns: columns(['lp', 'name', 'brandModel', 'serial', 'quantity', 'condition'])
    }
  },
  {
    id: 'returnProtocol',
    group: 'Wypożyczenia',
    label: 'Protokół zwrotu',
    where: 'Po zarejestrowaniu zwrotu oraz w oknie wypożyczenia › Dokumenty',
    legacyId: 'returnProtocol',
    hasColumns: true,
    sections: [
      ['equipment', 'Tabela zwróconego sprzętu'],
      ['remaining', 'Sprzęt, który jeszcze jest u klienta'],
      ['terms', 'Oświadczenia'],
      ['notes', 'Uwagi z wypożyczenia']
    ],
    defaults: {
      title: 'Protokół zwrotu sprzętu',
      extraText: '',
      terms: [
        'Stan zwróconego sprzętu sprawdzono w obecności zwracającego.',
        'Uszkodzenia i braki opisano w tabeli lub w uwagach.'
      ],
      leftParty: 'Przyjmujący',
      rightParty: 'Zwracający',
      signatureLeft: 'Przyjął',
      signatureRight: 'Zwrócił',
      sections: { equipment: true, remaining: true, terms: true, notes: true },
      columns: columns(['lp', 'name', 'brandModel', 'serial', 'condition', 'notes'])
    }
  },
  {
    id: 'serviceIntake',
    group: 'Serwis',
    label: 'Przyjęcie do serwisu',
    where: 'Okno zlecenia serwisowego › Dokumenty',
    legacyId: 'serviceIntake',
    sections: [
      ['device', 'Urządzenie i akcesoria'],
      ['fault', 'Zgłoszona usterka'],
      ['condition', 'Stan przy przyjęciu'],
      ['terms', 'Warunki przyjęcia'],
      ['notes', 'Uwagi dla klienta']
    ],
    defaults: {
      title: 'Potwierdzenie przyjęcia do serwisu',
      extraText: '',
      terms: [
        'Urządzenie przyjęto do diagnozy. Zakres i koszt naprawy zostaną uzgodnione z klientem przed jej wykonaniem.',
        'Serwis nie odpowiada za dane zapisane w urządzeniu.',
        'Odbiór urządzenia następuje po okazaniu tego dokumentu.'
      ],
      leftParty: 'Serwis',
      rightParty: 'Klient',
      signatureLeft: 'Przyjął',
      signatureRight: 'Klient',
      sections: { device: true, fault: true, condition: true, terms: true, notes: false }
    }
  },
  {
    id: 'serviceRelease',
    group: 'Serwis',
    label: 'Wydanie z serwisu',
    where: 'Przycisk „Wydaj klientowi” oraz okno zlecenia › Dokumenty',
    legacyId: 'serviceReport',
    sections: [
      ['device', 'Urządzenie'],
      ['fault', 'Zgłoszona usterka'],
      ['diagnosis', 'Diagnoza'],
      ['work', 'Wykonane prace i części'],
      ['costs', 'Koszt naprawy'],
      ['terms', 'Oświadczenia'],
      ['notes', 'Uwagi dla klienta']
    ],
    defaults: {
      title: 'Protokół wydania z serwisu',
      extraText: '',
      terms: [
        'Urządzenie sprawdzono po naprawie.',
        'Klient potwierdza odbiór urządzenia.'
      ],
      leftParty: 'Serwis',
      rightParty: 'Klient',
      signatureLeft: 'Wydał',
      signatureRight: 'Odebrał',
      sections: { device: true, fault: true, diagnosis: true, work: true, costs: true, terms: true, notes: false }
    }
  },
  {
    id: 'serviceEstimate',
    group: 'Serwis',
    label: 'Kosztorys',
    where: 'Okno zlecenia serwisowego › zakładka Kosztorys',
    legacyId: '',
    sections: [
      ['device', 'Urządzenie'],
      ['diagnosis', 'Diagnoza'],
      ['terms', 'Warunki kosztorysu']
    ],
    defaults: {
      title: 'Kosztorys naprawy',
      extraText: '',
      terms: [
        'Kosztorys ma charakter wstępny i może się zmienić po dokładnej diagnozie.',
        'Kosztorys jest ważny 14 dni od daty wystawienia.',
        'Akceptacja kosztorysu oznacza zgodę na wykonanie naprawy.'
      ],
      leftParty: 'Serwis',
      rightParty: 'Klient',
      signatureLeft: 'Sporządził',
      signatureRight: 'Akceptacja klienta',
      sections: { device: true, diagnosis: true, terms: true }
    }
  }
];

// Pojedyncze elementy, które można ukryć na wydruku (pola paska informacji, ramki stron,
// podpisy, kolumny mniejszych tabel). Szablon zostaje ten sam, znika tylko wybrany element.
const COMMON_HIDEABLE = [
  { title: 'Strony i podpisy', items: [['party.left', 'Ramka firmy'], ['party.right', 'Ramka klienta'], ['sig.left', 'Podpis po lewej'], ['sig.right', 'Podpis po prawej']] }
];
const SERVICE_DEVICE_COLUMNS = [['device.name', 'Urządzenie'], ['device.brandModel', 'Marka / model'], ['device.serial', 'Nr seryjny']];

export const PRINT_DOCUMENT_HIDEABLE = {
  rentalAgreement: [
    { title: 'Pasek informacji pod nagłówkiem', items: [['fact.start', 'Wydanie'], ['fact.planned', 'Planowany zwrot'], ['fact.days', 'Liczba dni'], ['fact.deposit', 'Kaucja / rozliczenie']] }
  ],
  issueProtocol: [
    { title: 'Pasek informacji pod nagłówkiem', items: [['fact.agreement', 'Do umowy'], ['fact.start', 'Data wydania'], ['fact.planned', 'Planowany zwrot'], ['fact.operator', 'Wydał']] }
  ],
  returnProtocol: [
    { title: 'Pasek informacji pod nagłówkiem', items: [['fact.agreement', 'Do umowy'], ['fact.returnDate', 'Data zwrotu'], ['fact.late', 'Po terminie'], ['fact.operator', 'Przyjął'], ['fact.scope', 'Zwrot (całość / częściowy)']] },
    { title: 'Kolumny tabeli „Sprzęt pozostający u klienta”', items: [['remaining.lp', 'Lp.'], ['remaining.name', 'Nazwa'], ['remaining.serial', 'Nr seryjny'], ['remaining.planned', 'Termin zwrotu']] }
  ],
  serviceIntake: [
    { title: 'Pasek informacji pod nagłówkiem', items: [['fact.operator', 'Przyjął'], ['fact.accepted', 'Data przyjęcia'], ['fact.planned', 'Planowany termin'], ['fact.claimType', 'Typ zgłoszenia']] },
    { title: 'Kolumny tabeli urządzenia', items: [...SERVICE_DEVICE_COLUMNS, ['device.accessories', 'Akcesoria']] }
  ],
  serviceRelease: [
    { title: 'Pasek informacji pod nagłówkiem', items: [['fact.operator', 'Wydał'], ['fact.accepted', 'Przyjęto'], ['fact.released', 'Wydano'], ['fact.toPay', 'Do zapłaty']] },
    { title: 'Kolumny tabeli urządzenia', items: SERVICE_DEVICE_COLUMNS },
    { title: 'Kolumny tabeli kosztów', items: [['cost.lp', 'Lp.'], ['cost.name', 'Pozycja'], ['cost.amount', 'Kwota']] }
  ],
  serviceEstimate: [
    { title: 'Pasek informacji pod nagłówkiem', items: [['fact.order', 'Zlecenie'], ['fact.operator', 'Sporządził'], ['fact.status', 'Status'], ['fact.total', 'Razem']] },
    { title: 'Kolumny tabeli urządzenia', items: SERVICE_DEVICE_COLUMNS },
    { title: 'Kolumny pozycji kosztorysu', items: [['cost.lp', 'Lp.']] }
  ]
};

export function getHideableGroups(kindId) {
  return [...(PRINT_DOCUMENT_HIDEABLE[kindId] ?? []), ...COMMON_HIDEABLE];
}

export function normalizeHiddenElements(kindId, value) {
  const allowed = getHideableGroups(kindId).flatMap((group) => group.items.map(([key]) => key));
  return Object.fromEntries(allowed.filter((key) => value?.[key] === true).map((key) => [key, true]));
}

export const PRINT_DOCUMENT_KIND_IDS = PRINT_DOCUMENT_KINDS.map((kind) => kind.id);

export function getPrintDocumentKind(kindId) {
  return PRINT_DOCUMENT_KINDS.find((kind) => kind.id === kindId) ?? PRINT_DOCUMENT_KINDS[0];
}

const DEFAULT_LOOK = {
  accent: DEFAULT_DOCUMENT_ACCENT,
  showBankAccount: true,
  showPageNumbers: true
};

const cleanText = (value, fallback = '') => {
  const text = String(value ?? '').trim();
  return text || fallback;
};

const normalizeTerms = (value, fallback) => {
  const list = Array.isArray(value) ? value : String(value ?? '').split('\n');
  const terms = list.map((line) => String(line ?? '').trim().replace(/^[-*•]\s*/, '').replace(/^\d+[.)]\s*/, '')).filter(Boolean);
  return Array.isArray(value) || String(value ?? '').trim() ? terms : fallback;
};

export function normalizeHexAccent(value) {
  const text = String(value ?? '').trim();
  return /^#[0-9a-f]{6}$/i.test(text) ? text.toLowerCase() : DEFAULT_DOCUMENT_ACCENT;
}

export function normalizePrintDocumentConfig(kindId, value = {}) {
  const kind = getPrintDocumentKind(kindId);
  const defaults = kind.defaults;
  const sections = Object.fromEntries(kind.sections.map(([key]) => [key, value?.sections?.[key] ?? defaults.sections[key] ?? true]));
  const config = {
    title: cleanText(value.title, defaults.title),
    extraText: String(value.extraText ?? defaults.extraText ?? '').trim(),
    terms: normalizeTerms(value.terms, defaults.terms),
    leftParty: cleanText(value.leftParty, defaults.leftParty),
    rightParty: cleanText(value.rightParty, defaults.rightParty),
    signatureLeft: cleanText(value.signatureLeft, defaults.signatureLeft),
    signatureRight: cleanText(value.signatureRight, defaults.signatureRight),
    sections,
    hidden: normalizeHiddenElements(kind.id, value?.hidden)
  };
  if (kind.hasColumns) {
    config.columns = Object.fromEntries(EQUIPMENT_COLUMN_OPTIONS.map(({ key }) => [key, value?.columns?.[key] ?? defaults.columns[key] ?? false]));
    if (!Object.values(config.columns).some(Boolean)) config.columns = { ...defaults.columns };
  }
  return config;
}

export function normalizePrintDocumentSettings(value = {}) {
  const look = {
    accent: normalizeHexAccent(value?.look?.accent),
    showBankAccount: value?.look?.showBankAccount ?? DEFAULT_LOOK.showBankAccount,
    showPageNumbers: value?.look?.showPageNumbers ?? DEFAULT_LOOK.showPageNumbers
  };
  const docs = Object.fromEntries(PRINT_DOCUMENT_KINDS.map((kind) => [kind.id, normalizePrintDocumentConfig(kind.id, value?.docs?.[kind.id])]));
  return { version: 1, look, docs };
}

export function getDefaultPrintDocumentSettings() {
  return normalizePrintDocumentSettings({});
}

// Dotychczasowe wzory zostają w bazie jako kopia (klucz document_templates).
// Przy pierwszym otwarciu przenosimy z nich to, co ma sens bez kodów {{...}}: tytuł, warunki i podpisy.
const LEGACY_COLUMN_MAP = { conditionOut: 'condition' };

export function seedPrintDocumentSettingsFromLegacy(legacyLibrary) {
  if (!legacyLibrary || typeof legacyLibrary !== 'object') return getDefaultPrintDocumentSettings();
  const docs = {};
  PRINT_DOCUMENT_KINDS.forEach((kind) => {
    const legacy = kind.legacyId ? legacyLibrary[kind.legacyId] : null;
    if (!legacy || typeof legacy !== 'object') return;
    const hasCode = (text) => /\{\{[^{}]+\}\}/.test(String(text ?? ''));
    const legacyTerms = String(legacy.termsText ?? '')
      .split('\n')
      .map((line) => line.trim().replace(/^[-*•]\s*/, ''))
      .filter((line) => line && !hasCode(line));
    const next = {};
    if (kind.id === 'rentalAgreement') {
      if (legacy.title && !hasCode(legacy.title)) next.title = legacy.title;
      if (legacyTerms.length) next.terms = legacyTerms;
      if (legacy.signatureIssuer && !hasCode(legacy.signatureIssuer)) {
        next.leftParty = legacy.signatureIssuer;
        next.signatureLeft = legacy.signatureIssuer;
      }
      if (legacy.signatureBorrower && !hasCode(legacy.signatureBorrower)) {
        next.rightParty = legacy.signatureBorrower;
        next.signatureRight = legacy.signatureBorrower;
      }
      if (Array.isArray(legacy.columns)) {
        const map = {};
        legacy.columns.forEach((column) => {
          const key = LEGACY_COLUMN_MAP[column?.key] ?? column?.key;
          if (EQUIPMENT_COLUMN_OPTIONS.some((option) => option.key === key)) map[key] = column.enabled !== false;
        });
        if (Object.values(map).some(Boolean)) next.columns = map;
      }
    }
    docs[kind.id] = next;
  });
  return normalizePrintDocumentSettings({ docs });
}

export function getPrintDocumentSettings() {
  const stored = getAppSetting(APP_SETTING_KEYS.printDocuments);
  if (stored && typeof stored === 'object' && stored.version) return normalizePrintDocumentSettings(stored);
  return seedPrintDocumentSettingsFromLegacy(getAppSetting(APP_SETTING_KEYS.documentTemplates));
}

export function savePrintDocumentSettings(settings) {
  const normalized = normalizePrintDocumentSettings(settings);
  setAppSettingCache(APP_SETTING_KEYS.printDocuments, normalized);
  return normalized;
}

export async function persistPrintDocumentSettings(settings) {
  const normalized = savePrintDocumentSettings(settings);
  return persistAppSetting(APP_SETTING_KEYS.printDocuments, normalized);
}
