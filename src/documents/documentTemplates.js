import { APP_SETTING_KEYS, getAppSetting, persistAppSetting, setAppSettingCache } from '../services/appSettingsService';
import { fitDesignerTableColumns, mapTemplateColumnsToDesignerColumns } from './designerLayout.js';
import { formatAgreementDate, formatDocumentTableCell, getRentalAgreementColumnValue, isRentalFreeType } from '../features/rentals/rentalAgreement.js';
import { formatServiceMoney } from '../features/service/serviceHelpers.js';

export const DOCUMENT_SETTINGS_STORAGE_KEY = 'fixer-document-settings';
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
export const DEFAULT_ISSUE_PROTOCOL_COLUMNS = [
  { key: 'lp', label: 'LP', enabled: true },
  { key: 'name', label: 'Nazwa sprzętu', enabled: true },
  { key: 'brandModel', label: 'Marka / Model', enabled: true },
  { key: 'serial', label: 'Nr seryjny', enabled: true },
  { key: 'quantity', label: 'Ilość', enabled: true },
  { key: 'type', label: 'Typ', enabled: false },
  { key: 'brand', label: 'Marka', enabled: false },
  { key: 'model', label: 'Model', enabled: false },
  { key: 'barcode', label: 'Kod kreskowy', enabled: false },
  { key: 'inventory', label: 'Nr inwentarzowy', enabled: false },
  { key: 'category', label: 'Kategoria', enabled: false },
  { key: 'location', label: 'Lokalizacja', enabled: false },
  { key: 'status', label: 'Status', enabled: false },
  { key: 'priceDay', label: 'Cena netto / dzień', enabled: false },
  { key: 'conditionOut', label: 'Stan przy wydaniu', enabled: false },
  { key: 'notes', label: 'Uwagi', enabled: false },
  { key: 'details', label: 'Szczegóły', enabled: false }
];
export const EQUIPMENT_DOCUMENT_TABLE_COLUMN_DEFINITIONS = [
  { key: 'lp', label: 'LP' },
  { key: 'name', label: 'Nazwa sprzętu' },
  { key: 'type', label: 'Typ' },
  { key: 'brand', label: 'Marka' },
  { key: 'model', label: 'Model' },
  { key: 'brandModel', label: 'Marka / Model' },
  { key: 'serial', label: 'Nr seryjny' },
  { key: 'barcode', label: 'Kod kreskowy' },
  { key: 'inventory', label: 'Nr inwentarzowy' },
  { key: 'category', label: 'Kategoria' },
  { key: 'location', label: 'Lokalizacja' },
  { key: 'status', label: 'Status' },
  { key: 'quantity', label: 'Ilość' },
  { key: 'priceDay', label: 'Cena netto / dzień' },
  { key: 'conditionOut', label: 'Stan przy wydaniu' },
  { key: 'notes', label: 'Uwagi' },
  { key: 'details', label: 'Szczegóły' }
];
export const EQUIPMENT_DOCUMENT_TYPE_IDS = ['rentalAgreement', 'rentalConfirmation', 'issueProtocol', 'returnProtocol'];
export const EQUIPMENT_TABLE_PRICE_COLUMN_KEYS = ['priceDay', 'price', 'linePrice', 'dailyPrice', 'equipmentPrice', 'equipmentDailyPrice', 'equipmentLinePrice'];
export const DESIGNER_EQUIPMENT_COLUMN_WIDTHS = {
  lp: 44,
  name: 180,
  type: 72,
  brand: 90,
  model: 90,
  brandModel: 160,
  serial: 120,
  fault: 220,
  quantity: 60,
  priceDay: 88,
  price: 88,
  linePrice: 88,
  dailyPrice: 88,
  details: 180,
  status: 90,
  notes: 140,
  barcode: 100,
  inventory: 120,
  conditionOut: 120,
  category: 100,
  location: 100
};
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
export const RENTAL_TEMPLATE_VARIABLES = [
  { key: '{{documentNumber}}', label: 'Numer dokumentu' },
  { key: '{{issueDate}}', label: 'Data wystawienia' },
  { key: '{{returnDate}}', label: 'Planowany zwrot' },
  { key: '{{clientName}}', label: 'Nazwa klienta' },
  { key: '{{clientAddress}}', label: 'Adres klienta' },
  { key: '{{clientNip}}', label: 'NIP klienta' },
  { key: '{{companyName}}', label: 'Nazwa firmy' },
  { key: '{{companyAddress}}', label: 'Adres firmy' },
  { key: '{{equipmentTable}}', label: 'Tabela sprzętu' },
  { key: '{{rentalFinancialTerms}}', label: 'Warunki finansowe wypożyczenia' },
  { key: '{{rentalCostSummary}}', label: 'Podsumowanie kosztów wypożyczenia' },
  { key: '{{rentalPaymentType}}', label: 'Typ rozliczenia (płatne/bezpłatne)' },
  { key: '{{rentalTotalNet}}', label: 'Suma netto (wartość)' },
  { key: '{{rentalTotalNetFormatted}}', label: 'Suma netto (sformatowana)' },
  { key: '{{rentalVatRate}}', label: 'Stawka VAT (wartość)' },
  { key: '{{rentalVatRateFormatted}}', label: 'Stawka VAT (sformatowana)' },
  { key: '{{rentalVatAmount}}', label: 'Kwota VAT (wartość)' },
  { key: '{{rentalVatAmountFormatted}}', label: 'Kwota VAT (sformatowana)' },
  { key: '{{rentalTotalGross}}', label: 'Razem brutto (wartość)' },
  { key: '{{rentalTotalGrossFormatted}}', label: 'Razem brutto (sformatowana)' },
  { key: '{{rentalDeposit}}', label: 'Kaucja (wartość)' },
  { key: '{{rentalDepositFormatted}}', label: 'Kaucja (sformatowana)' },
  { key: '{{rentalPriceFormatted}}', label: 'Razem brutto (sformatowana)' },
  { key: '{{rentalPrice}}', label: 'Razem brutto' },
  { key: '{{rentalTotalPrice}}', label: 'Razem brutto (wartość)' },
  { key: '{{rentalTotalPriceFormatted}}', label: 'Razem brutto (sformatowana)' },
  { key: '{{rentalIsPaid}}', label: 'Czy wypożyczenie płatne (tak/nie)' },
  { key: '{{notes}}', label: 'Uwagi' }
];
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
export const DOCUMENT_TEMPLATE_LIBRARY_STORAGE_KEY = 'fixer:document-templates';
export const SHARED_TEMPLATE_SECTION_IDS = ['header', 'intro', 'issuer', 'borrower', 'period', 'equipment', 'terms', 'signatures', 'footer'];
export const DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY = {
  header: true,
  intro: true,
  issuer: true,
  borrower: true,
  period: true,
  equipment: true,
  terms: true,
  signatures: true,
  footer: true
};
export const DEFAULT_SHARED_TEMPLATE_SECTION_ORDER = [...SHARED_TEMPLATE_SECTION_IDS];
export const DEFAULT_GENERIC_TEMPLATE_COLUMNS = [
  { key: 'lp', label: 'LP', enabled: true },
  { key: 'name', label: 'Nazwa', enabled: true },
  { key: 'details', label: 'Szczegóły', enabled: true },
  { key: 'status', label: 'Status', enabled: false },
  { key: 'notes', label: 'Uwagi', enabled: false }
];
export const DEFAULT_SERVICE_INTAKE_TEMPLATE_COLUMNS = [
  { key: 'lp', label: 'LP', enabled: true },
  { key: 'name', label: 'Urządzenie', enabled: true },
  { key: 'serial', label: 'Nr seryjny', enabled: true },
  { key: 'fault', label: 'Opis usterki', enabled: true }
];
export const DEFAULT_SERVICE_REPORT_TEMPLATE_COLUMNS = [
  { key: 'name', label: 'Nazwa', enabled: true },
  { key: 'brand', label: 'Marka', enabled: true },
  { key: 'model', label: 'Model', enabled: true },
  { key: 'serial', label: 'Numer seryjny', enabled: true }
];

export function buildServiceIntakeTableRows(context = {}) {
  const name = String(context.deviceName ?? '').trim();
  if (!name) return [];
  return [{
    lp: '1',
    name,
    serial: String(context.deviceSerialNumber ?? '—').trim() || '—',
    fault: String(context.faultDescription ?? '—').trim() || '—'
  }];
}

export function buildServiceReportEquipmentTableRows(context = {}) {
  const normalize = (value) => {
    const text = String(value ?? '').trim();
    return text && text !== '—' ? text : '';
  };
  const name = normalize(context.deviceName);
  const brand = normalize(context.deviceBrand);
  const model = normalize(context.deviceModel);
  const serial = normalize(context.deviceSerialNumber);
  if (!name && !brand && !model && !serial) return [];
  return [{ name, brand, model, serial }];
}

export function buildServiceReportEquipmentTableRowsFromOrder(order = {}) {
  const equipment = order?.equipment ?? null;
  const name = String(order.customer_device_name || order.equipment_name || equipment?.name || '').trim();
  const brand = String(order.customer_device_brand || equipment?.brand || '').trim();
  const model = String(order.customer_device_model || equipment?.model || '').trim();
  const serial = String(order.customer_device_serial || equipment?.serial || '').trim();
  if (!name && !brand && !model && !serial) return [];
  return [{ name, brand, model, serial }];
}

export const SERVICE_WORK_DESCRIPTION_EMPTY = 'Brak opisu czynności serwisowych';
export const DOCUMENT_DESIGNER_SERVICE_COMPLETION_MIGRATION_KEY = 'fixer:document-designer-service-completion-v3';
export const DOCUMENT_DESIGNER_SERVICE_REPORT_MIGRATION_KEY = 'fixer:document-designer-service-report-v2';

export function formatDocumentFieldValue(value) {
  const text = String(value ?? '').trim();
  return text || '—';
}

export function formatServiceDeviceDisplayName(order = {}) {
  const name = String(order.customer_device_name || order.equipment_name || order.equipment?.name || '').trim();
  const brand = String(order.customer_device_brand || order.equipment?.brand || '').trim();
  const model = String(order.customer_device_model || order.equipment?.model || '').trim();
  const brandModel = [brand, model].filter(Boolean).join(' ');
  if (!name) return brandModel || '—';
  if (!brandModel) return name;
  const normalizedName = name.toLocaleLowerCase('pl');
  const hasBrand = brand && normalizedName.includes(brand.toLocaleLowerCase('pl'));
  const hasModel = model && normalizedName.includes(model.toLocaleLowerCase('pl'));
  if (hasBrand || hasModel) return name;
  return `${name} ${brandModel}`.trim();
}

export function formatServiceWorkDescriptionValue(value) {
  const text = String(value ?? '').trim();
  return text || SERVICE_WORK_DESCRIPTION_EMPTY;
}

export function buildServiceCompletionDetailSection(title, pairs) {
  return `${title}\n${pairs.map(([label, value]) => `${label}: ${formatDocumentFieldValue(value)}`).join('\n')}`;
}

export function appendServiceReportDocumentContext(context, order, clientContext) {
  const equipment = order?.equipment ?? null;
  const serial = String(order?.customer_device_serial || equipment?.serial || '').trim();
  const deviceCode = String(order?.customer_device_code || equipment?.barcode || equipment?.inventory_number || '').trim();
  const serialOrId = [serial, deviceCode].find(Boolean);
  const workPerformed = formatServiceWorkDescriptionValue(order?.work_performed);
  const estimateItems = Array.isArray(order?.estimate_items) ? order.estimate_items : [];
  const estimateSummary = estimateItems.length
    ? estimateItems
      .map((item) => `${String(item?.name ?? '').trim() || 'Pozycja'}: ${formatServiceMoney(item?.amount)}`)
      .join('\n')
    : '';

  context.serviceWorkPerformed = workPerformed;
  context.serviceWorkDescription = workPerformed;
  context.claimType = formatDocumentFieldValue(order?.claim_type);
  context.servicePriority = formatDocumentFieldValue(order?.priority);
  context.plannedDate = formatAgreementDate(order?.planned_date) || '—';
  context.acceptedDate = formatAgreementDate(order?.accepted_date) || '—';
  context.completedDate = formatAgreementDate(order?.completed_date) || '—';
  context.deviceBrand = formatDocumentFieldValue(order?.customer_device_brand || equipment?.brand);
  context.deviceModel = formatDocumentFieldValue(order?.customer_device_model || equipment?.model);
  context.deviceCategory = formatDocumentFieldValue(order?.customer_device_category || equipment?.category);
  context.deviceSerialNumber = formatDocumentFieldValue(serial);
  context.deviceCode = formatDocumentFieldValue(deviceCode);
  context.deviceSerialOrId = formatDocumentFieldValue(serialOrId);
  context.intakeCondition = formatDocumentFieldValue(order?.intake_condition);
  context.intakeAccessories = formatDocumentFieldValue(order?.intake_accessories);
  context.intakeVisualNotes = formatDocumentFieldValue(order?.intake_visual_notes);
  context.faultDescription = formatDocumentFieldValue(order?.fault_description);
  context.diagnosis = formatDocumentFieldValue(order?.diagnosis);
  context.externalService = String(order?.external_service ?? '').trim()
    ? formatDocumentFieldValue(order.external_service)
    : '';
  context.serviceEstimate = estimateSummary || formatServiceMoney(order?.total_cost);
  context.estimateStatus = formatDocumentFieldValue(order?.estimate_status);
  context.serviceCost = formatServiceMoney(order?.total_cost);
  context.finalNote = String(order?.notes ?? '').trim();
  context.notes = context.finalNote;
  context.repairDescription = workPerformed;
  context.serviceReportWorkBlock = `Opis czynności serwisowych\n${workPerformed}`;
  context.equipmentRows = buildServiceReportEquipmentTableRowsFromOrder(order);
}

export function appendServiceCompletionDocumentBlocks(context, order, clientContext) {
  const equipment = order?.equipment ?? null;
  const serialOrId = [
    order?.customer_device_serial,
    order?.customer_device_code,
    equipment?.serial,
    equipment?.barcode,
    equipment?.inventory_number
  ].map((value) => String(value ?? '').trim()).find(Boolean);
  context.serviceCompletionOrderBlock = buildServiceCompletionDetailSection('Dane zlecenia', [
    ['Klient', clientContext.clientName],
    ['Numer zlecenia', order?.service_number],
    ['Data przyjęcia', formatAgreementDate(order?.accepted_date)],
    ['Data zakończenia', formatAgreementDate(order?.completed_date)],
    ['Status', order?.status],
    ...(String(order?.priority ?? '').trim() ? [['Priorytet', order.priority]] : [])
  ]);
  context.serviceCompletionEquipmentBlock = buildServiceCompletionDetailSection('Dane sprzętu', [
    ['Sprzęt', context.deviceName],
    ['Marka', order?.customer_device_brand || equipment?.brand],
    ['Model', order?.customer_device_model || equipment?.model],
    ['Kategoria', order?.customer_device_category || equipment?.category],
    ['Nr seryjny / ID', serialOrId],
    ...(String(order?.external_service ?? '').trim() ? [['Serwis zewnętrzny', order.external_service]] : [])
  ]);
  const workText = formatServiceWorkDescriptionValue(order?.work_performed);
  context.serviceCompletionWorkBlock = `Opis czynności serwisowych\n${workText}`;
  const finalNote = String(order?.notes ?? '').trim();
  context.serviceCompletionFinalNoteBlock = finalNote ? `Notatka końcowa\n${finalNote}` : '';
  context.serviceCompletionConfirmation = 'Klient potwierdza odbiór urządzenia po zakończeniu obsługi serwisowej.';
}

export function resolveDocumentTableRows(context = {}, documentTypeId = '') {
  if (documentTypeId === 'serviceReport') {
    if (Array.isArray(context.equipmentRows) && context.equipmentRows.length) return context.equipmentRows;
    return buildServiceReportEquipmentTableRows(context);
  }
  if (documentTypeId === 'serviceCompletion') return [];
  if (documentTypeId === 'serviceIntake') {
    const intakeRows = buildServiceIntakeTableRows(context);
    if (intakeRows.length) return intakeRows;
    return [{ lp: '1', name: 'Kamera Sony PXW-Z190', serial: 'SN-001', fault: 'Brak obrazu po uruchomieniu' }];
  }
  if (documentTypeId === 'issueProtocol') {
    return resolveIssueProtocolEquipmentTableRows(context);
  }
  if (documentTypeId === 'rentalAgreement' || documentTypeId === 'returnProtocol' || documentTypeId === 'rentalConfirmation') {
    const rental = context.rental ?? (context.rentalType ? { rental_type: context.rentalType } : null);
    const columns = getDocumentEquipmentTableColumns(documentTypeId, rental);
    if (Array.isArray(context.rentalItems) && context.rentalItems.length) {
      return buildRentalEquipmentTableRows(context.rentalItems, columns);
    }
    if (Array.isArray(context.equipmentRows) && context.equipmentRows.length) {
      return context.equipmentRows.map((row) => {
        const mapped = {};
        columns.forEach((column) => {
          mapped[column.key] = formatDocumentTableCell(row[column.key]);
        });
        return mapped;
      });
    }
  }
  if (Array.isArray(context.equipmentRows) && context.equipmentRows.length) {
    return context.equipmentRows;
  }
  return [{ lp: '1', name: 'Przykładowa pozycja', details: 'Model / numer seryjny', status: 'OK', notes: '—' }];
}
export const SHARED_DOCUMENT_TEMPLATE_VARIABLES = [
  { key: '{{documentNumber}}', description: 'Numer dokumentu' },
  { key: '{{issueDate}}', description: 'Data wystawienia / utworzenia' },
  { key: '{{companyName}}', description: 'Nazwa firmy' },
  { key: '{{companyAddress}}', description: 'Adres firmy' },
  { key: '{{clientName}}', description: 'Nazwa klienta' },
  { key: '{{clientAddress}}', description: 'Adres klienta' },
  { key: '{{clientNip}}', description: 'NIP klienta (tylko firma)' },
  { key: '{{clientDetails}}', description: 'Nazwa, adres i NIP klienta' },
  { key: '{{operatorName}}', description: 'Operator dokumentu' },
  { key: '{{notes}}', description: 'Uwagi / notatki' }
];

export function withSharedDocumentVariables(variables = []) {
  const merged = new Map(SHARED_DOCUMENT_TEMPLATE_VARIABLES.map((item) => [item.key, item]));
  variables.forEach((item) => {
    if (!item?.key) return;
    merged.set(item.key, {
      key: item.key,
      description: String(item.description ?? merged.get(item.key)?.description ?? '')
    });
  });
  return Array.from(merged.values());
}

export const DOCUMENT_TEMPLATE_TYPES = [
  {
    id: 'rentalAgreement',
    label: 'Umowa wypożyczenia',
    description: 'Dokument główny wypożyczenia z tabelą sprzętu.',
    variables: [
      { key: '{{documentNumber}}', description: 'Numer dokumentu' },
      { key: '{{issueDate}}', description: 'Data wystawienia' },
      { key: '{{rentalIssueDate}}', description: 'Data wydania' },
      { key: '{{plannedReturnDate}}', description: 'Planowany zwrot' },
      { key: '{{rentalPeriodText}}', description: 'Pełny zapis okresu wypożyczenia' },
      { key: '{{actualReturnDate}}', description: 'Faktyczny zwrot' },
      { key: '{{clientName}}', description: 'Nazwa klienta' },
      { key: '{{clientAddress}}', description: 'Adres klienta' },
      { key: '{{companyName}}', description: 'Nazwa firmy' },
      { key: '{{companyAddress}}', description: 'Adres firmy' },
      { key: '{{equipmentTable}}', description: 'Tabela sprzętu' },
      { key: '{{rentalTotal}}', description: 'Podsumowanie wypożyczenia' },
      { key: '{{rentalFinancialTerms}}', description: 'Warunki finansowe wypożyczenia' },
      { key: '{{rentalCostSummary}}', description: 'Podsumowanie kosztów wypożyczenia' },
      { key: '{{rentalPaymentType}}', description: 'Typ rozliczenia (płatne/bezpłatne)' },
      { key: '{{rentalTotalNet}}', description: 'Suma netto (wartość)' },
      { key: '{{rentalTotalNetFormatted}}', description: 'Suma netto (sformatowana)' },
      { key: '{{rentalVatRate}}', description: 'Stawka VAT (wartość)' },
      { key: '{{rentalVatRateFormatted}}', description: 'Stawka VAT (sformatowana)' },
      { key: '{{rentalVatAmount}}', description: 'Kwota VAT (wartość)' },
      { key: '{{rentalVatAmountFormatted}}', description: 'Kwota VAT (sformatowana)' },
      { key: '{{rentalTotalGross}}', description: 'Razem brutto (wartość)' },
      { key: '{{rentalTotalGrossFormatted}}', description: 'Razem brutto (sformatowana)' },
      { key: '{{rentalDeposit}}', description: 'Kaucja (wartość)' },
      { key: '{{rentalDepositFormatted}}', description: 'Kaucja (sformatowana)' },
      { key: '{{rentalPriceFormatted}}', description: 'Razem brutto (sformatowana)' },
      { key: '{{rentalPrice}}', description: 'Razem brutto' },
      { key: '{{rentalTotalPrice}}', description: 'Razem brutto (wartość)' },
      { key: '{{rentalTotalPriceFormatted}}', description: 'Razem brutto (sformatowana)' },
      { key: '{{rentalIsPaid}}', description: 'Czy wypożyczenie płatne (tak/nie)' },
      { key: '{{notes}}', description: 'Dodatkowe uwagi' }
    ],
    defaultTemplate: {
      title: 'Umowa wypożyczenia sprzętu',
      headerText: '{{companyName}}\n{{companyAddress}}\n{{companyTaxData}}\n{{companyContact}}',
      introText: 'Umowa została zawarta{{documentCityClause}} dnia {{issueDate}} pomiędzy:',
      issuerText: '{{companyName}}\n{{companyAddress}}\n{{companyTaxData}}\n{{companyContact}}',
      borrowerText: '{{clientName}}\n{{clientAddress}}\n{{clientNip}}\n{{clientContact}}',
      termsText: DEFAULT_RENTAL_AGREEMENT_TERMS.map((item) => `- ${item}`).join('\n'),
      footerText: '{{documentFooter}}',
      signatureIssuer: 'Wypożyczający',
      signatureBorrower: 'Biorący',
      sectionVisibility: DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY,
      sectionOrder: DEFAULT_SHARED_TEMPLATE_SECTION_ORDER,
      columns: DEFAULT_RENTAL_AGREEMENT_COLUMNS
    }
  },
  {
    id: 'issueProtocol',
    label: 'Protokół wydania sprzętu',
    description: 'Potwierdzenie wydania wyposażenia klientowi.',
    variables: [
      { key: '{{documentNumber}}', description: 'Numer protokołu' },
      { key: '{{issueDate}}', description: 'Data wydania' },
      { key: '{{clientName}}', description: 'Nazwa klienta' },
      { key: '{{operatorName}}', description: 'Operator wydania' },
      { key: '{{equipmentTable}}', description: 'Lista wydanych pozycji' },
      { key: '{{notes}}', description: 'Uwagi do wydania' }
    ],
    defaultTemplate: {
      title: 'Protokół wydania sprzętu',
      headerText: '{{companyName}}\n{{companyAddress}}',
      introText: 'Poniżej potwierdzono wydanie sprzętu dnia {{issueDate}}.',
      issuerText: '{{companyName}}\nOperator: {{operatorName}}',
      borrowerText: '{{clientName}}\n{{clientAddress}}\n{{clientNip}}',
      termsText: '- Sprzęt został wydany kompletny.\n- Klient potwierdza odbiór bez zastrzeżeń.',
      footerText: '{{documentFooter}}',
      signatureIssuer: 'Wydający',
      signatureBorrower: 'Odbierający',
      sectionVisibility: DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY,
      sectionOrder: DEFAULT_SHARED_TEMPLATE_SECTION_ORDER,
      columns: DEFAULT_ISSUE_PROTOCOL_COLUMNS
    }
  },
  {
    id: 'returnProtocol',
    label: 'Protokół zwrotu sprzętu',
    description: 'Potwierdzenie zwrotu i stanu sprzętu.',
    variables: [
      { key: '{{documentNumber}}', description: 'Numer protokołu' },
      { key: '{{issueDate}}', description: 'Data zwrotu' },
      { key: '{{actualReturnDate}}', description: 'Faktyczny zwrot' },
      { key: '{{clientName}}', description: 'Nazwa klienta' },
      { key: '{{equipmentTable}}', description: 'Lista zwracanych pozycji' },
      { key: '{{notes}}', description: 'Uwagi przy zwrocie' }
    ],
    defaultTemplate: {
      title: 'Protokół zwrotu sprzętu',
      headerText: '{{companyName}}\n{{companyAddress}}',
      introText: 'Dokument potwierdza zwrot sprzętu dnia {{actualReturnDate}}.',
      issuerText: '{{companyName}}\nPrzyjmujący: {{operatorName}}',
      borrowerText: '{{clientName}}\n{{clientAddress}}\n{{clientNip}}',
      termsText: '- Zwrot został zweryfikowany przez operatora.\n- Ewentualne uszkodzenia opisano w uwagach.',
      footerText: '{{documentFooter}}',
      signatureIssuer: 'Przyjmujący',
      signatureBorrower: 'Zwracający',
      sectionVisibility: DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY,
      sectionOrder: DEFAULT_SHARED_TEMPLATE_SECTION_ORDER,
      columns: DEFAULT_ISSUE_PROTOCOL_COLUMNS
    }
  },
  {
    id: 'serviceIntake',
    label: 'Potwierdzenie przyjęcia do serwisu',
    description: 'Dokument przyjęcia urządzenia do serwisu.',
    variables: [
      { key: '{{serviceNumber}}', description: 'Numer zlecenia serwisowego' },
      { key: '{{issueDate}}', description: 'Data przyjęcia' },
      { key: '{{clientName}}', description: 'Nazwa klienta' },
      { key: '{{deviceName}}', description: 'Nazwa urządzenia' },
      { key: '{{deviceSerialNumber}}', description: 'Numer seryjny urządzenia' },
      { key: '{{faultDescription}}', description: 'Opis usterki' }
    ],
    defaultTemplate: {
      title: 'Potwierdzenie przyjęcia do serwisu',
      headerText: '{{companyName}}\n{{companyAddress}}',
      introText: 'Potwierdza się przyjęcie urządzenia do serwisu dnia {{issueDate}}.',
      issuerText: '{{companyName}}\nPrzyjął: {{operatorName}}',
      borrowerText: '{{clientName}}\n{{clientAddress}}\n{{clientNip}}',
      termsText: '- Sprzęt przyjęto do diagnozy.\n- Zakres prac zostanie potwierdzony po weryfikacji.',
      footerText: '{{documentFooter}}',
      signatureIssuer: 'Serwis',
      signatureBorrower: 'Klient',
      sectionVisibility: DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY,
      sectionOrder: DEFAULT_SHARED_TEMPLATE_SECTION_ORDER,
      columns: DEFAULT_SERVICE_INTAKE_TEMPLATE_COLUMNS
    }
  },
  {
    id: 'serviceCompletion',
    label: 'Potwierdzenie zakończenia serwisu',
    description: 'Protokół odbioru po zakończeniu naprawy.',
    variables: [
      { key: '{{serviceNumber}}', description: 'Numer zlecenia' },
      { key: '{{issueDate}}', description: 'Data zakończenia' },
      { key: '{{clientName}}', description: 'Nazwa klienta' },
      { key: '{{deviceDisplayName}}', description: 'Sprzęt (nazwa / marka / model)' },
      { key: '{{serviceWorkDescription}}', description: 'Opis czynności serwisowych' },
      { key: '{{repairDescription}}', description: 'Opis czynności serwisowych' },
      { key: '{{serviceCost}}', description: 'Koszt serwisu' }
    ],
    defaultTemplate: {
      title: 'Potwierdzenie zakończenia serwisu',
      headerText: '{{companyName}}\n{{companyAddress}}\n{{companyTaxData}}\n{{companyContact}}',
      introText: 'Niniejszym potwierdzono zakończenie obsługi serwisowej.',
      issuerText: '',
      borrowerText: '',
      termsText: '',
      footerText: '{{documentFooter}}',
      signatureIssuer: 'Serwis',
      signatureBorrower: 'Klient',
      sectionVisibility: DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY,
      sectionOrder: DEFAULT_SHARED_TEMPLATE_SECTION_ORDER,
      columns: DEFAULT_GENERIC_TEMPLATE_COLUMNS
    }
  },
  {
    id: 'serviceReport',
    label: 'Raport serwisowy',
    description: 'Prosty raport przekazywany klientowi przy zamknięciu zlecenia.',
    variables: [
      { key: '{{serviceNumber}}', description: 'Numer zlecenia' },
      { key: '{{issueDate}}', description: 'Data dokumentu' },
      { key: '{{acceptedDate}}', description: 'Data przyjęcia' },
      { key: '{{completedDate}}', description: 'Data zakończenia' },
      { key: '{{clientName}}', description: 'Klient' },
      { key: '{{clientAddress}}', description: 'Adres klienta' },
      { key: '{{clientNip}}', description: 'NIP klienta' },
      { key: '{{clientContact}}', description: 'Kontakt klienta' },
      { key: '{{serviceStatus}}', description: 'Status serwisu' },
      { key: '{{deviceName}}', description: 'Nazwa sprzętu' },
      { key: '{{deviceBrand}}', description: 'Marka' },
      { key: '{{deviceModel}}', description: 'Model' },
      { key: '{{deviceSerialNumber}}', description: 'Numer seryjny' },
      { key: '{{serviceWorkPerformed}}', description: 'Opis czynności serwisowych' },
      { key: '{{serviceReportWorkBlock}}', description: 'Sekcja opisu czynności serwisowych' },
      { key: '{{companyName}}', description: 'Nazwa firmy' },
      { key: '{{companyAddress}}', description: 'Adres firmy' },
      { key: '{{companyTaxData}}', description: 'NIP firmy' },
      { key: '{{companyContact}}', description: 'Kontakt firmy' }
    ],
    defaultTemplate: {
      title: 'Raport serwisowy',
      headerText: '{{companyName}}\n{{companyAddress}}',
      introText: '',
      issuerText: '',
      borrowerText: '{{clientName}}\n{{clientAddress}}\n{{clientNip}}\n{{clientContact}}',
      termsText: '',
      footerText: '{{documentFooter}}',
      signatureIssuer: 'Serwis',
      signatureBorrower: 'Klient',
      sectionVisibility: DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY,
      sectionOrder: DEFAULT_SHARED_TEMPLATE_SECTION_ORDER,
      columns: DEFAULT_SERVICE_REPORT_TEMPLATE_COLUMNS
    }
  },
  {
    id: 'rentalConfirmation',
    label: 'Potwierdzenie wypożyczenia / rezerwacji',
    description: 'Potwierdzenie rezerwacji lub wydania.',
    variables: [
      { key: '{{rentalNumber}}', description: 'Numer wypożyczenia' },
      { key: '{{issueDate}}', description: 'Data dokumentu' },
      { key: '{{clientName}}', description: 'Nazwa klienta' },
      { key: '{{plannedReturnDate}}', description: 'Planowany zwrot' },
      { key: '{{equipmentTable}}', description: 'Lista sprzętu' }
    ],
    defaultTemplate: {
      title: 'Potwierdzenie wypożyczenia / rezerwacji',
      headerText: '{{companyName}}\n{{companyAddress}}',
      introText: 'Dokument potwierdza rezerwację / wypożyczenie sprzętu.',
      issuerText: '{{companyName}}\nOperator: {{operatorName}}',
      borrowerText: '{{clientName}}\n{{clientAddress}}\n{{clientNip}}',
      termsText: '- Termin wydania: {{rentalIssueDate}}\n- Planowany zwrot: {{plannedReturnDate}}',
      footerText: '{{documentFooter}}',
      signatureIssuer: 'Wydający',
      signatureBorrower: 'Odbiorca',
      sectionVisibility: DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY,
      sectionOrder: DEFAULT_SHARED_TEMPLATE_SECTION_ORDER,
      columns: DEFAULT_GENERIC_TEMPLATE_COLUMNS
    }
  },
  {
    id: 'internalDocument',
    label: 'Dokument wewnętrzny',
    description: 'Szablon wewnętrzny organizacyjny.',
    variables: [
      { key: '{{documentNumber}}', description: 'Numer dokumentu' },
      { key: '{{issueDate}}', description: 'Data dokumentu' },
      { key: '{{companyName}}', description: 'Nazwa firmy' },
      { key: '{{operatorName}}', description: 'Operator' },
      { key: '{{notes}}', description: 'Notatki' }
    ],
    defaultTemplate: {
      title: 'Dokument wewnętrzny',
      headerText: '{{companyName}}',
      introText: 'Dokument wewnętrzny utworzony dnia {{issueDate}}.',
      issuerText: '{{companyName}}\n{{operatorName}}',
      borrowerText: '',
      termsText: '- Treść dokumentu wewnętrznego.\n- Uzupełnij notatki i decyzje.',
      footerText: '{{documentFooter}}',
      signatureIssuer: 'Przygotował',
      signatureBorrower: 'Zatwierdził',
      sectionVisibility: DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY,
      sectionOrder: DEFAULT_SHARED_TEMPLATE_SECTION_ORDER,
      columns: DEFAULT_GENERIC_TEMPLATE_COLUMNS
    }
  }
].map((type) => ({
  ...type,
  variables: withSharedDocumentVariables(type.variables)
}));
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

export function getDocumentTemplateTypeById(templateTypeId) {
  return DOCUMENT_TEMPLATE_TYPES.find((item) => item.id === templateTypeId) ?? DOCUMENT_TEMPLATE_TYPES[0];
}

export function normalizeSharedDocumentTemplate(template = {}, fallbackTemplate = {}, documentTypeId = '') {
  const fallbackColumns = Array.isArray(fallbackTemplate.columns) && fallbackTemplate.columns.length
    ? fallbackTemplate.columns
    : DEFAULT_GENERIC_TEMPLATE_COLUMNS;
  const incomingColumns = Array.isArray(template.columns) && template.columns.length
    ? template.columns
    : fallbackColumns;
  const columns = EQUIPMENT_DOCUMENT_TYPE_IDS.includes(documentTypeId)
    ? normalizeEquipmentDocumentTemplateColumns(incomingColumns, documentTypeId)
    : (() => {
      const fallbackColumnMap = new Map(fallbackColumns.map((column) => [column.key, column]));
      return incomingColumns
        .map((column) => {
          const fallback = fallbackColumnMap.get(column?.key) ?? column;
          if (!fallback?.key) return null;
          return {
            key: fallback.key,
            label: String(column?.label ?? fallback.label ?? fallback.key),
            enabled: column?.enabled !== false
          };
        })
        .filter(Boolean);
    })();
  const resolvedColumns = columns.length
    ? columns
    : (EQUIPMENT_DOCUMENT_TYPE_IDS.includes(documentTypeId)
      ? getEquipmentColumnDefaults(documentTypeId)
      : fallbackColumns);
  const sectionVisibility = {
    ...DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY,
    ...(fallbackTemplate.sectionVisibility ?? {}),
    ...(template.sectionVisibility ?? {})
  };
  const orderSource = Array.isArray(template.sectionOrder) && template.sectionOrder.length
    ? template.sectionOrder
    : Array.isArray(fallbackTemplate.sectionOrder) && fallbackTemplate.sectionOrder.length
      ? fallbackTemplate.sectionOrder
      : DEFAULT_SHARED_TEMPLATE_SECTION_ORDER;
  const sectionOrder = [...new Set([...orderSource, ...DEFAULT_SHARED_TEMPLATE_SECTION_ORDER])]
    .filter((id) => SHARED_TEMPLATE_SECTION_IDS.includes(id));
  return {
    title: String(template.title ?? fallbackTemplate.title ?? 'Dokument'),
    headerText: String(template.headerText ?? fallbackTemplate.headerText ?? ''),
    introText: String(template.introText ?? fallbackTemplate.introText ?? ''),
    issuerText: String(template.issuerText ?? fallbackTemplate.issuerText ?? ''),
    borrowerText: String(template.borrowerText ?? fallbackTemplate.borrowerText ?? ''),
    termsText: String(template.termsText ?? fallbackTemplate.termsText ?? ''),
    footerText: String(template.footerText ?? fallbackTemplate.footerText ?? ''),
    signatureIssuer: String(template.signatureIssuer ?? fallbackTemplate.signatureIssuer ?? 'Wystawiający'),
    signatureBorrower: String(template.signatureBorrower ?? fallbackTemplate.signatureBorrower ?? 'Odbierający'),
    sectionVisibility,
    sectionOrder: sectionOrder.length ? sectionOrder : DEFAULT_SHARED_TEMPLATE_SECTION_ORDER,
    columns: resolvedColumns
  };
}

export function getDefaultDocumentTemplateLibrary() {
  return Object.fromEntries(DOCUMENT_TEMPLATE_TYPES.map((type) => [type.id, normalizeSharedDocumentTemplate(type.defaultTemplate, type.defaultTemplate, type.id)]));
}

export function getDocumentTemplateLibrary() {
  const defaults = getDefaultDocumentTemplateLibrary();
  const raw = getAppSetting(APP_SETTING_KEYS.documentTemplates);
  if (!raw || typeof raw !== 'object') return defaults;
  const merged = { ...defaults };
  DOCUMENT_TEMPLATE_TYPES.forEach((type) => {
    merged[type.id] = normalizeSharedDocumentTemplate(raw[type.id], type.defaultTemplate, type.id);
  });
  return merged;
}

export function isEquipmentDocumentTable(element, documentTypeId = '') {
  return element?.tableType === 'equipmentTable' && EQUIPMENT_DOCUMENT_TYPE_IDS.includes(documentTypeId);
}

export function getEquipmentColumnDefaults(documentTypeId = 'rentalAgreement') {
  if (documentTypeId === 'rentalAgreement' || documentTypeId === 'rentalConfirmation') return DEFAULT_RENTAL_AGREEMENT_COLUMNS;
  if (documentTypeId === 'issueProtocol' || documentTypeId === 'returnProtocol') return DEFAULT_ISSUE_PROTOCOL_COLUMNS;
  return DEFAULT_RENTAL_AGREEMENT_COLUMNS;
}

export function normalizeEquipmentDocumentTemplateColumns(incomingColumns = [], documentTypeId = 'rentalAgreement') {
  const hasIncoming = Array.isArray(incomingColumns) && incomingColumns.length > 0;
  const fallbackDefaults = getEquipmentColumnDefaults(documentTypeId);
  const fallbackMap = new Map(fallbackDefaults.map((column) => [column.key, column]));
  const catalogKeys = new Set(EQUIPMENT_DOCUMENT_TABLE_COLUMN_DEFINITIONS.map((column) => column.key));
  const incomingKeys = new Set();
  const columns = (hasIncoming ? incomingColumns : [])
    .map((column) => {
      const key = String(column?.key ?? '').trim();
      if (!catalogKeys.has(key)) return null;
      const fallback = fallbackMap.get(key) ?? EQUIPMENT_DOCUMENT_TABLE_COLUMN_DEFINITIONS.find((item) => item.key === key);
      if (!fallback) return null;
      incomingKeys.add(key);
      return {
        key,
        label: String(column?.label ?? fallback.label ?? key),
        enabled: column?.enabled !== false
      };
    })
    .filter(Boolean);
  fallbackDefaults.forEach((fallback) => {
    if (incomingKeys.has(fallback.key)) return;
    columns.push({
      key: fallback.key,
      label: fallback.label,
      enabled: hasIncoming ? false : (fallback.enabled !== false)
    });
  });
  return columns.length ? columns : fallbackDefaults;
}

export function mergeEquipmentDesignerColumns(elementColumns = [], documentTypeId = 'rentalAgreement') {
  const typeDefaults = getEquipmentColumnDefaults(documentTypeId);
  const enabledByDefault = new Map(typeDefaults.map((column) => [column.key, column.enabled !== false]));
  const incoming = Array.isArray(elementColumns) ? elementColumns : [];
  const hasSavedColumns = incoming.length > 0;
  const incomingMap = new Map(incoming.map((column) => [column.key, column]));
  return EQUIPMENT_DOCUMENT_TABLE_COLUMN_DEFINITIONS.map((definition) => {
    const existing = incomingMap.get(definition.key);
    const typeDefault = typeDefaults.find((column) => column.key === definition.key);
    const label = String(existing?.label ?? typeDefault?.label ?? definition.label);
    const visible = existing
      ? existing.visible !== false
      : (hasSavedColumns ? false : (enabledByDefault.get(definition.key) ?? false));
    return {
      key: definition.key,
      label,
      width: Math.max(50, Number(existing?.width) || DESIGNER_EQUIPMENT_COLUMN_WIDTHS[definition.key] || 120),
      visible
    };
  });
}

export function getDesignerTableVisibleColumns(elementColumns = [], documentTypeId = 'rentalAgreement') {
  const mergedColumns = mergeEquipmentDesignerColumns(elementColumns, documentTypeId);
  const mergedMap = new Map(mergedColumns.map((column) => [column.key, column]));
  const incoming = Array.isArray(elementColumns) ? elementColumns : [];
  const orderedKeys = [];
  incoming.forEach((column) => {
    const key = String(column?.key ?? '').trim();
    if (key && !orderedKeys.includes(key)) orderedKeys.push(key);
  });
  mergedColumns.forEach((column) => {
    if (!orderedKeys.includes(column.key)) orderedKeys.push(column.key);
  });
  return orderedKeys
    .map((key) => mergedMap.get(key))
    .filter((column) => column && column.visible !== false);
}

export function applyEquipmentPriceColumnRules(columns = [], documentTypeId = 'rentalAgreement', rental = null) {
  let nextColumns = [...columns];
  if (rental && isRentalFreeType(rental.rental_type)) {
    nextColumns = nextColumns.filter((column) => !EQUIPMENT_TABLE_PRICE_COLUMN_KEYS.includes(column.key));
  } else if (documentTypeId === 'rentalAgreement' && !nextColumns.some((column) => EQUIPMENT_TABLE_PRICE_COLUMN_KEYS.includes(column.key))) {
    const quantityIndex = nextColumns.findIndex((column) => column.key === 'quantity');
    const priceColumn = { key: 'priceDay', label: 'Cena netto / dzień', enabled: true };
    nextColumns = quantityIndex >= 0
      ? [...nextColumns.slice(0, quantityIndex + 1), priceColumn, ...nextColumns.slice(quantityIndex + 1)]
      : [...nextColumns, priceColumn];
  }
  return nextColumns;
}

export function getDocumentEquipmentTableColumns(documentTypeId = 'rentalAgreement', rental = null) {
  if (!EQUIPMENT_DOCUMENT_TYPE_IDS.includes(documentTypeId)) {
    return DEFAULT_GENERIC_TEMPLATE_COLUMNS.filter((column) => column.enabled !== false);
  }
  const typeDef = getDocumentTemplateTypeById(documentTypeId);
  const library = getDocumentTemplateLibrary();
  const template = normalizeSharedDocumentTemplate(library[documentTypeId], typeDef.defaultTemplate, documentTypeId);
  const fallbackDefaults = getEquipmentColumnDefaults(documentTypeId);
  const normalizedColumns = normalizeEquipmentDocumentTemplateColumns(template.columns ?? fallbackDefaults, documentTypeId);
  let columns = normalizedColumns.filter((column) => column.enabled !== false);
  if (!columns.length) columns = fallbackDefaults.filter((column) => column.enabled !== false);
  return applyEquipmentPriceColumnRules(columns, documentTypeId, rental);
}

export function getRentalEquipmentTableColumns(rental = null, documentTypeId = 'rentalAgreement') {
  return getDocumentEquipmentTableColumns(documentTypeId, rental);
}

export function buildRentalEquipmentTableRows(items = [], columns = getDocumentEquipmentTableColumns()) {
  return (Array.isArray(items) ? items : []).map((item, index) => {
    const row = {};
    columns.forEach((column) => {
      row[column.key] = formatDocumentTableCell(getRentalAgreementColumnValue(column.key, item, index));
    });
    return row;
  });
}

export function resolveIssueProtocolEquipmentTableRows(context = {}) {
  const rental = context.rental ?? (context.rentalType ? { rental_type: context.rentalType } : null);
  const columns = getDocumentEquipmentTableColumns('issueProtocol', rental);
  if (Array.isArray(context.rentalItems) && context.rentalItems.length) {
    return buildRentalEquipmentTableRows(context.rentalItems, columns);
  }
  if (Array.isArray(context.equipmentRows) && context.equipmentRows.length) {
    const firstRow = context.equipmentRows[0] ?? {};
    if ('brandModel' in firstRow || 'serial' in firstRow || 'quantity' in firstRow) {
      return context.equipmentRows.map((row) => {
        const mapped = {};
        columns.forEach((column) => {
          mapped[column.key] = formatDocumentTableCell(row[column.key]);
        });
        return mapped;
      });
    }
  }
  return buildRentalEquipmentTableRows([], columns);
}

export function resolveDesignerEquipmentTableColumns(element, documentTypeId = '', context = {}) {
  if (isEquipmentDocumentTable(element, documentTypeId)) {
    const rental = context.rental ?? (context.rentalType ? { rental_type: context.rentalType } : null);
    let visibleColumns = getDesignerTableVisibleColumns(element.columns, documentTypeId);
    if (!visibleColumns.length) {
      visibleColumns = mapTemplateColumnsToDesignerColumns(getDocumentEquipmentTableColumns(documentTypeId, rental));
    } else if (rental && isRentalFreeType(rental.rental_type)) {
      visibleColumns = visibleColumns.filter((column) => !EQUIPMENT_TABLE_PRICE_COLUMN_KEYS.includes(column.key));
    }
    return fitDesignerTableColumns(visibleColumns, Math.max(120, Number(element.width) || 700));
  }
  const columns = (element.columns ?? []).filter((column) => column.visible !== false);
  if (!columns.length) return [{ key: 'name', label: 'Nazwa', width: 180, visible: true }];
  return fitDesignerTableColumns(columns, Math.max(120, Number(element.width) || 700));
}

export function saveDocumentTemplateLibrary(library) {
  const next = Object.fromEntries(DOCUMENT_TEMPLATE_TYPES.map((type) => [
    type.id,
    normalizeSharedDocumentTemplate(library?.[type.id], type.defaultTemplate, type.id)
  ]));
  setAppSettingCache(APP_SETTING_KEYS.documentTemplates, next);
  return next;
}

export async function persistDocumentTemplateLibrary(library) {
  const next = saveDocumentTemplateLibrary(library);
  return persistAppSetting(APP_SETTING_KEYS.documentTemplates, next);
}
