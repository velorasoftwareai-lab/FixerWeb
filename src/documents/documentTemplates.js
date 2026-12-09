// Stare ustawienia dokumentów (zapisane w bazie jako document_settings).
// Wygląd i treść wydruków są teraz w printDocumentSettings.js; tu zostały numeracja
// i zgodność ze starymi zapisami, żeby nic nie zginęło.
export const DOCUMENT_TEMPLATE_OPTIONS = ['Standardowy'];

export const RENTAL_AGREEMENT_TEMPLATE_KEY = 'rentalAgreement';

export const DEFAULT_RENTAL_AGREEMENT_COLUMNS = [
  { key: 'lp', label: 'LP', enabled: true },
  { key: 'name', label: 'Nazwa sprzętu', enabled: true },
  { key: 'brandModel', label: 'Marka / Model', enabled: true },
  { key: 'serial', label: 'Nr seryjny', enabled: true },
  { key: 'quantity', label: 'Ilość', enabled: true },
  { key: 'priceDay', label: 'Cena netto / dzień', enabled: true },
  { key: 'barcode', label: 'Kod kreskowy', enabled: false },
  { key: 'inventory', label: 'Nr inwentarzowy', enabled: false },
  { key: 'conditionOut', label: 'Stan przy wydaniu', enabled: false },
  { key: 'notes', label: 'Uwagi', enabled: false }
];

export const DEFAULT_RENTAL_AGREEMENT_TERMS = [
  'Wypożyczający przekazuje sprzęt sprawny technicznie.',
  'Biorący potwierdza odbiór sprzętu.',
  'Biorący odpowiada za uszkodzenia i utratę sprzętu.',
  'Sprzęt powinien zostać zwrócony w ustalonym terminie.',
  'Zwrot po terminie może skutkować dodatkowymi opłatami.',
  'Wszelkie uszkodzenia należy zgłosić niezwłocznie.',
  'Zwrot sprzętu zostaje potwierdzony po przyjęciu przez firmę.'
];

export const RENTAL_AGREEMENT_SECTION_IDS = ['intro', 'period', 'equipment', 'terms', 'signatures', 'footer'];

export const DEFAULT_RENTAL_AGREEMENT_SECTION_VISIBILITY = {
  intro: true,
  period: true,
  equipment: true,
  terms: true,
  signatures: true,
  footer: true
};

export const DEFAULT_RENTAL_AGREEMENT_SECTION_ORDER = [...RENTAL_AGREEMENT_SECTION_IDS];

export const DEFAULT_DOCUMENT_TEMPLATES = {
  [RENTAL_AGREEMENT_TEMPLATE_KEY]: {
    name: 'Umowa wypożyczenia',
    documentTitle: 'Umowa wypożyczenia sprzętu',
    columns: DEFAULT_RENTAL_AGREEMENT_COLUMNS,
    terms: DEFAULT_RENTAL_AGREEMENT_TERMS,
    introText: 'Umowa została zawarta{{documentCityClause}} dnia {{issueDate}} pomiędzy:',
    issuerText: '{{companyName}}\n{{companyAddress}}\n{{companyTaxData}}\n{{companyContact}}',
    borrowerText: '{{clientName}}\n{{clientAddress}}\n{{clientNip}}\n{{clientContact}}',
    termsText: DEFAULT_RENTAL_AGREEMENT_TERMS.map((item) => `- ${item}`).join('\n'),
    footerText: '{{documentFooter}}',
    sectionVisibility: DEFAULT_RENTAL_AGREEMENT_SECTION_VISIBILITY,
    sectionOrder: DEFAULT_RENTAL_AGREEMENT_SECTION_ORDER
  }
};

export const DEFAULT_DOCUMENT_NUMBERING = {
  rentals: { prefix: 'WYP', format: 'PREFIX/NR/DD/MM/YYYY', padding: 3 },
  returns: { prefix: 'ZW', format: 'PREFIX/NR/DD/MM/YYYY', padding: 3 },
  service: { prefix: 'SER', format: 'PREFIX/YYYY/MM/NR', padding: 2 },
  estimates: { prefix: 'KOS', format: 'PREFIX/NR/DD/MM/YYYY', padding: 3 },
  projects: { prefix: 'PRJ', format: 'PREFIX/NR/DD/MM/YYYY', padding: 3 }
};

export const DEFAULT_DOCUMENT_SETTINGS = {
  templates: {
    rentals: 'Standardowy',
    returns: 'Standardowy',
    service: 'Standardowy',
    estimates: 'Standardowy',
    tableExport: 'Standardowy'
  },
  documentTemplates: DEFAULT_DOCUMENT_TEMPLATES,
  numbering: DEFAULT_DOCUMENT_NUMBERING
};

export function normalizeRentalAgreementTemplate(template = {}) {
  const incomingColumns = Array.isArray(template.columns) ? template.columns : [];
  const fallbackMap = new Map(DEFAULT_RENTAL_AGREEMENT_COLUMNS.map((column) => [column.key, column]));
  const legacyBrandColumn = incomingColumns.find((column) => column?.key === 'brand');
  const legacyModelColumn = incomingColumns.find((column) => column?.key === 'model');
  const migratedIncomingColumns = incomingColumns.some((column) => column?.key === 'brandModel')
    ? incomingColumns
    : incomingColumns.flatMap((column) => {
      if (column?.key === 'brand') return [{ key: 'brandModel', enabled: legacyBrandColumn?.enabled !== false || legacyModelColumn?.enabled !== false }];
      if (column?.key === 'model') return [];
      return [column];
    });
  const incomingKeys = new Set();
  const columns = migratedIncomingColumns
    .map((column) => {
      const fallback = fallbackMap.get(column?.key);
      if (!fallback) return null;
      incomingKeys.add(fallback.key);
      return {
        key: fallback.key,
        label: fallback.label,
        enabled: column.enabled !== false
      };
    })
    .filter(Boolean);
  DEFAULT_RENTAL_AGREEMENT_COLUMNS.forEach((fallback) => {
    if (incomingKeys.has(fallback.key)) return;
    columns.push({
      key: fallback.key,
      label: fallback.label,
      enabled: fallback.enabled !== false
    });
  });
  const terms = Array.isArray(template.terms)
    ? template.terms.map((term) => String(term ?? '').trim()).filter(Boolean)
    : DEFAULT_RENTAL_AGREEMENT_TERMS;
  const termsTextFallback = (terms.length ? terms : DEFAULT_RENTAL_AGREEMENT_TERMS).map((item) => `- ${item}`).join('\n');
  const normalizedTermsText = String(template.termsText ?? '').trim() || termsTextFallback;
  const sectionVisibility = {
    ...DEFAULT_RENTAL_AGREEMENT_SECTION_VISIBILITY,
    ...(template.sectionVisibility ?? {})
  };
  const sectionOrderSource = Array.isArray(template.sectionOrder) ? template.sectionOrder : DEFAULT_RENTAL_AGREEMENT_SECTION_ORDER;
  const sectionOrder = [...new Set([...sectionOrderSource, ...DEFAULT_RENTAL_AGREEMENT_SECTION_ORDER])]
    .filter((id) => RENTAL_AGREEMENT_SECTION_IDS.includes(id));
  return {
    name: String(template.name ?? DEFAULT_DOCUMENT_TEMPLATES[RENTAL_AGREEMENT_TEMPLATE_KEY].name),
    documentTitle: String(template.documentTitle ?? DEFAULT_DOCUMENT_TEMPLATES[RENTAL_AGREEMENT_TEMPLATE_KEY].documentTitle),
    columns: columns.length ? columns : DEFAULT_RENTAL_AGREEMENT_COLUMNS,
    terms: terms.length ? terms : DEFAULT_RENTAL_AGREEMENT_TERMS,
    introText: String(template.introText ?? DEFAULT_DOCUMENT_TEMPLATES[RENTAL_AGREEMENT_TEMPLATE_KEY].introText),
    issuerText: String(template.issuerText ?? DEFAULT_DOCUMENT_TEMPLATES[RENTAL_AGREEMENT_TEMPLATE_KEY].issuerText),
    borrowerText: String(template.borrowerText ?? DEFAULT_DOCUMENT_TEMPLATES[RENTAL_AGREEMENT_TEMPLATE_KEY].borrowerText),
    termsText: normalizedTermsText,
    footerText: String(template.footerText ?? DEFAULT_DOCUMENT_TEMPLATES[RENTAL_AGREEMENT_TEMPLATE_KEY].footerText),
    sectionVisibility,
    sectionOrder: sectionOrder.length ? sectionOrder : DEFAULT_RENTAL_AGREEMENT_SECTION_ORDER
  };
}
