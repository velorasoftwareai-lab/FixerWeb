import { buildUiResizeStorageKey, readPersistedUiSize } from '../design-system';
import { APP_SETTING_KEYS, getAppSetting, persistAppSetting, setAppSettingCache } from '../services/appSettingsService';
import { normalizeHexColor } from '../app/uiTheme.js';
import { ensureRentalAgreementPeriodClause, isServiceReportDesignerTemplateValid } from './documentRender.js';
import { DEFAULT_GENERIC_TEMPLATE_COLUMNS, DEFAULT_SERVICE_INTAKE_TEMPLATE_COLUMNS, DEFAULT_SERVICE_REPORT_TEMPLATE_COLUMNS, DESIGNER_EQUIPMENT_COLUMN_WIDTHS, DOCUMENT_DESIGNER_SERVICE_COMPLETION_MIGRATION_KEY, DOCUMENT_DESIGNER_SERVICE_REPORT_MIGRATION_KEY, DOCUMENT_TEMPLATE_TYPES, EQUIPMENT_DOCUMENT_TYPE_IDS, getDocumentEquipmentTableColumns, getDocumentTemplateTypeById, isEquipmentDocumentTable, mergeEquipmentDesignerColumns } from './documentTemplates.js';
import { getStoredJson } from '../shared/storage.js';

export const DOCUMENT_DESIGNER_STORAGE_KEY = 'fixer:document-designer';
export const DOCUMENT_DESIGNER_LEGACY_MIGRATION_KEY = 'fixer:document-designer-legacy-migrated';
export const DOCUMENT_DESIGNER_LAYOUT_VERSION = 2;
export const DOCUMENT_DESIGNER_PAGE = { width: 794, height: 1123 };
export const DOCUMENT_DESIGNER_MIN_SIZE = { width: 40, height: 18 };
export const DOCUMENT_DESIGNER_LINE_DEFAULT_HEIGHT = 18;

export function getDesignerElementMinSize(element = {}) {
  if (element.kind === 'line') {
    return { width: DOCUMENT_DESIGNER_MIN_SIZE.width, height: 1 };
  }
  return DOCUMENT_DESIGNER_MIN_SIZE;
}

export function resolveDesignerElementHeight(element = {}, base = {}) {
  const minSize = getDesignerElementMinSize(element);
  const stored = Number(element.height);
  if (Number.isFinite(stored) && stored > 0) {
    return Math.max(minSize.height, stored);
  }
  if (element.kind === 'line') {
    return DOCUMENT_DESIGNER_LINE_DEFAULT_HEIGHT;
  }
  const baseHeight = Number(base.height);
  if (Number.isFinite(baseHeight) && baseHeight > 0) {
    return Math.max(minSize.height, baseHeight);
  }
  return minSize.height;
}

export function resolveDesignerElementWidth(element = {}, base = {}) {
  const minSize = getDesignerElementMinSize(element);
  const stored = Number(element.width);
  if (Number.isFinite(stored) && stored > 0) {
    return Math.max(minSize.width, stored);
  }
  const baseWidth = Number(base.width);
  if (Number.isFinite(baseWidth) && baseWidth > 0) {
    return Math.max(minSize.width, baseWidth);
  }
  return minSize.width;
}
export const DESIGNER_MM_TO_PX = 3.7795275591;
export const DEFAULT_DESIGNER_MARGINS = { top: 22, right: 20, bottom: 18, left: 20 };
export const DOCUMENT_DESIGNER_LIBRARY_WIDTH = 250;
export const DOCUMENT_DESIGNER_PROPERTIES_WIDTH_KEY = buildUiResizeStorageKey('document-designer', 'right-panel');
export const DOCUMENT_DESIGNER_PROPERTIES_WIDTH_DEFAULT = 360;
export const DOCUMENT_DESIGNER_PROPERTIES_WIDTH_MIN = 280;
export const DOCUMENT_DESIGNER_PROPERTIES_WIDTH_MAX = 560;
export const DOCUMENT_DESIGNER_STAGE_MIN_WIDTH = 380;

export function clampDocumentDesignerPropertiesWidth(value, { viewportWidth = document.documentElement.clientWidth || window.innerWidth, libraryCollapsed = false } = {}) {
  const reservedLeft = libraryCollapsed ? 0 : DOCUMENT_DESIGNER_LIBRARY_WIDTH;
  const maxByViewport = viewportWidth - reservedLeft - DOCUMENT_DESIGNER_STAGE_MIN_WIDTH - 48;
  const max = Math.min(
    DOCUMENT_DESIGNER_PROPERTIES_WIDTH_MAX,
    Math.max(DOCUMENT_DESIGNER_PROPERTIES_WIDTH_MIN, maxByViewport)
  );
  return Math.min(max, Math.max(DOCUMENT_DESIGNER_PROPERTIES_WIDTH_MIN, Math.round(value)));
}

export function getSavedDocumentDesignerPropertiesWidth(libraryCollapsed = false) {
  const saved = readPersistedUiSize(DOCUMENT_DESIGNER_PROPERTIES_WIDTH_KEY, {
    minWidth: DOCUMENT_DESIGNER_PROPERTIES_WIDTH_MIN,
    maxWidth: DOCUMENT_DESIGNER_PROPERTIES_WIDTH_MAX,
    defaultWidth: DOCUMENT_DESIGNER_PROPERTIES_WIDTH_DEFAULT
  });
  if (saved?.width) {
    return clampDocumentDesignerPropertiesWidth(saved.width, { libraryCollapsed });
  }
  return DOCUMENT_DESIGNER_PROPERTIES_WIDTH_DEFAULT;
}

export function getDocumentDesignerLayoutColumns({ libraryCollapsed, propertiesCollapsed, propertiesWidth }) {
  const stage = 'minmax(0, 1fr)';
  const properties = propertiesCollapsed ? null : `minmax(0, ${propertiesWidth}px)`;
  const library = libraryCollapsed ? null : `minmax(0, ${DOCUMENT_DESIGNER_LIBRARY_WIDTH}px)`;
  return [library, stage, properties].filter(Boolean).join(' ');
}
export const DOCUMENT_DESIGNER_LIBRARY = [
  { id: 'logo', label: '🖼 Logo', kind: 'logo', width: 110, height: 58, hint: 'Element graficzny' },
  { id: 'companyName', label: '🏢 Nagłówek firmy', kind: 'text', width: 240, height: 24, text: '{{companyName}}', fontSize: 16, fontWeight: 700, hint: 'Nazwa w nagłówku' },
  { id: 'companyDetails', label: '🏢 Dane firmy', kind: 'text', width: 300, height: 64, text: '{{companyAddress}}\n{{companyContact}}', fontSize: 10, fontWeight: 400, hint: 'Adres i kontakt' },
  { id: 'clientDetails', label: '👤 Dane klienta', kind: 'text', width: 300, height: 64, text: '{{clientDetails}}', fontSize: 10, fontWeight: 400, hint: 'Informacje klienta' },
  { id: 'serviceDetails', label: '🔧 Dane serwisowe', kind: 'text', width: 300, height: 80, text: '{{serviceNumber}}\n{{serviceStatus}}\n{{faultDescription}}\n{{serviceWorkPerformed}}', fontSize: 10, fontWeight: 400, hint: 'Numer, status, usterka, czynności serwisowe' },
  { id: 'rentalDetails', label: '📦 Dane wypożyczenia', kind: 'text', width: 300, height: 64, text: '{{rentalNumber}}\n{{rentalIssueDate}}\n{{plannedReturnDate}}', fontSize: 10, fontWeight: 400, hint: 'Numer i terminy' },
  { id: 'rentalPeriod', label: '📅 Okres wypożyczenia', kind: 'text', width: 700, height: 42, text: '{{rentalPeriodText}}', fontSize: 10, fontWeight: 600, hint: 'Data wydania i termin zwrotu jako zapis umowy' },
  { id: 'documentNumber', label: '📄 Numer dokumentu', kind: 'text', width: 210, height: 22, text: 'Numer: {{documentNumber}}', fontSize: 10, fontWeight: 600, hint: 'Numeracja dokumentu' },
  { id: 'documentDate', label: '📄 Data dokumentu', kind: 'text', width: 210, height: 22, text: 'Data: {{issueDate}}', fontSize: 10, fontWeight: 600, hint: 'Data wystawienia' },
  { id: 'documentStatus', label: '📄 Status dokumentu', kind: 'text', width: 210, height: 22, text: 'Status: {{serviceStatus}}', fontSize: 10, fontWeight: 600, hint: 'Status obsługi' },
  { id: 'equipmentTable', label: '📋 Tabela sprzętu', kind: 'table', width: 700, height: 170, tableType: 'equipmentTable', hint: 'Lista urządzeń' },
  { id: 'rentalCostSummary', label: '💰 Podsumowanie kosztów', kind: 'costSummary', width: 300, height: 120, hint: 'Suma netto, VAT i brutto' },
  { id: 'itemsTable', label: '📋 Tabela pozycji', kind: 'table', width: 700, height: 170, tableType: 'itemsTable', hint: 'Pozycje dokumentu' },
  { id: 'terms', label: '📝 Warunki', kind: 'text', width: 700, height: 110, text: '{{terms}}', fontSize: 10, fontWeight: 400, hint: 'Punkty i warunki' },
  { id: 'footer', label: '📄 Stopka', kind: 'text', width: 700, height: 26, text: '{{documentFooter}}', fontSize: 9, fontWeight: 400, align: 'center', hint: 'Treść stopki' },
  { id: 'signatureLeft', label: '✍ Podpis', kind: 'signature', width: 260, height: 70, text: 'Wystawiający', hint: 'Pole podpisu' },
  { id: 'signatureRight', label: '✍ Podpis', kind: 'signature', width: 260, height: 70, text: 'Odbierający', hint: 'Pole podpisu' },
  { id: 'separator', label: '📌 Separator', kind: 'line', width: 700, height: 1, color: '#cbd5e1', hint: 'Linia podziału' },
  { id: 'customText', label: '📃 Tekst własny', kind: 'text', width: 260, height: 50, text: 'Tekst własny', fontSize: 11, fontWeight: 400, hint: 'Dowolny tekst' }
];

export function getDesignerLibraryItem(libraryId) {
  return DOCUMENT_DESIGNER_LIBRARY.find((item) => item.id === libraryId) ?? DOCUMENT_DESIGNER_LIBRARY[0];
}

export function createDocumentDesignerElement(libraryId, index = 0) {
  const base = getDesignerLibraryItem(libraryId);
  const rowOffset = (index % 4) * 14;
  return {
    id: `${base.id}-${Date.now()}-${Math.round(Math.random() * 1000)}`,
    libraryId: base.id,
    kind: base.kind,
    x: 56 + rowOffset,
    y: 76 + rowOffset,
    width: base.width,
    height: base.height,
    text: base.text ?? '',
    align: base.align ?? 'left',
    fontSize: base.fontSize ?? 10,
    fontWeight: base.fontWeight ?? 400,
    color: base.color ?? '#111827',
    visible: true,
    tableType: base.tableType ?? 'equipmentTable',
    logoDataUrl: '',
    columns: [
      { key: 'lp', label: 'LP', width: 44, visible: true },
      { key: 'name', label: 'Nazwa', width: 180, visible: true },
      { key: 'details', label: 'Szczegóły', width: 180, visible: true },
      { key: 'status', label: 'Status', width: 90, visible: true },
      { key: 'notes', label: 'Uwagi', width: 140, visible: true }
    ]
  };
}

export function mapTemplateColumnsToDesignerColumns(columns = DEFAULT_GENERIC_TEMPLATE_COLUMNS) {
  return columns
    .filter((column) => column.enabled !== false)
    .map((column) => ({
      key: column.key,
      label: column.label,
      width: DESIGNER_EQUIPMENT_COLUMN_WIDTHS[column.key] ?? 120,
      visible: true
    }));
}

export function getDesignerWorkArea(margins = DEFAULT_DESIGNER_MARGINS) {
  const left = Math.round(Number(margins.left ?? DEFAULT_DESIGNER_MARGINS.left) * DESIGNER_MM_TO_PX);
  const top = Math.round(Number(margins.top ?? DEFAULT_DESIGNER_MARGINS.top) * DESIGNER_MM_TO_PX);
  const right = DOCUMENT_DESIGNER_PAGE.width - Math.round(Number(margins.right ?? DEFAULT_DESIGNER_MARGINS.right) * DESIGNER_MM_TO_PX);
  const bottom = DOCUMENT_DESIGNER_PAGE.height - Math.round(Number(margins.bottom ?? DEFAULT_DESIGNER_MARGINS.bottom) * DESIGNER_MM_TO_PX);
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(120, right - left),
    height: Math.max(120, bottom - top),
    centerX: left + (right - left) / 2,
    centerY: top + (bottom - top) / 2
  };
}

export function clampDesignerElementToWorkArea(element = {}, margins = DEFAULT_DESIGNER_MARGINS) {
  const area = getDesignerWorkArea(margins);
  const minSize = getDesignerElementMinSize(element);
  const minW = minSize.width;
  const minH = minSize.height;
  const rawWidth = Number(element.width);
  const rawHeight = Number(element.height);
  let width = Math.max(minW, Math.min(area.width, Number.isFinite(rawWidth) && rawWidth > 0 ? rawWidth : minW));
  let height = Math.max(minH, Math.min(area.height, Number.isFinite(rawHeight) && rawHeight > 0 ? rawHeight : minH));
  let x = Number(element.x) || area.left;
  let y = Number(element.y) || area.top;

  if (width > area.width) width = area.width;
  if (height > area.height) height = area.height;

  x = Math.min(area.right - width, Math.max(area.left, x));
  y = Math.min(area.bottom - height, Math.max(area.top, y));

  const outOfBounds = x < area.left || y < area.top || x + width > area.right || y + height > area.bottom;
  if (outOfBounds) {
    x = Math.round(area.left + (area.width - width) / 2);
    y = Math.round(area.top + (area.height - height) / 2);
  }

  return { ...element, x, y, width, height };
}

export function fitDesignerTableColumns(columns = [], targetWidth = 640) {
  const visible = columns.filter((column) => column.visible !== false);
  if (!visible.length) return columns;
  const total = visible.reduce((sum, column) => sum + (Number(column.width) || 120), 0);
  if (total <= targetWidth) return columns;
  const scale = targetWidth / total;
  return columns.map((column) => ({
    ...column,
    width: Math.max(50, Math.round((Number(column.width) || 120) * scale))
  }));
}

export function designerLayoutElement(libraryId, layout = {}, overrides = {}) {
  const base = createDocumentDesignerElement(libraryId, 0);
  return { ...base, ...layout, ...overrides };
}

export function buildServiceCompletionDesignerLayout(margins, defaults, typeDef) {
  const area = getDesignerWorkArea(margins);
  const gap = 10;
  const colGap = 16;
  const metaW = Math.min(250, Math.floor(area.width * 0.38));
  const metaX = area.right - metaW;
  const leftColW = Math.min(340, Math.floor(area.width * 0.55));
  const logoH = 56;
  let y = area.top;
  const elements = [];

  elements.push(
    designerLayoutElement('logo', { x: area.left, y, width: 100, height: logoH }),
    designerLayoutElement('companyName', { x: area.left, y: y + logoH + 6, width: leftColW, height: 22, fontSize: 14, fontWeight: 700, text: '{{companyName}}' }),
    designerLayoutElement('companyDetails', { x: area.left, y: y + logoH + 30, width: leftColW, height: 58, fontSize: 10, fontWeight: 400, text: '{{companyAddress}}\n{{companyTaxData}}\n{{companyContact}}' }),
    designerLayoutElement('customText', { x: metaX, y, width: metaW, height: 18, align: 'right', fontSize: 10, fontWeight: 600, text: 'Numer zlecenia: {{serviceNumber}}' }),
    designerLayoutElement('customText', { x: metaX, y: y + 22, width: metaW, height: 18, align: 'right', fontSize: 10, fontWeight: 600, text: 'Data: {{issueDate}}' }),
    designerLayoutElement('customText', { x: metaX, y: y + 44, width: metaW, height: 18, align: 'right', fontSize: 10, fontWeight: 600, text: 'Status: {{serviceStatus}}' })
  );

  y = area.top + logoH + 30 + 58 + gap + 4;

  elements.push(designerLayoutElement('customText', {
    x: area.left,
    y,
    width: area.width,
    height: 28,
    align: 'center',
    fontSize: 16,
    fontWeight: 700,
    text: defaults.title ?? typeDef.label
  }));
  y += 28 + gap;

  const introText = String(defaults.introText ?? 'Niniejszym potwierdzono zakończenie obsługi serwisowej.').trim();
  if (introText) {
    elements.push(designerLayoutElement('customText', {
      x: area.left,
      y,
      width: area.width,
      height: 24,
      align: 'center',
      fontSize: 10,
      fontWeight: 400,
      text: introText
    }));
    y += 24 + gap;
  }

  y += 2;

  [
    { text: '{{serviceCompletionOrderBlock}}', height: 96 },
    { text: '{{serviceCompletionEquipmentBlock}}', height: 112 },
    { text: '{{serviceCompletionWorkBlock}}', height: 148 },
    { text: '{{serviceCompletionFinalNoteBlock}}', height: 88 },
    { text: '{{serviceCompletionConfirmation}}', height: 28, fontSize: 10.5 }
  ].forEach((section) => {
    elements.push(designerLayoutElement('customText', {
      x: area.left,
      y,
      width: area.width,
      height: section.height,
      fontSize: section.fontSize ?? 10,
      fontWeight: 400,
      text: section.text,
      summaryRole: 'serviceCompletionFlow'
    }));
    y += section.height + 10;
  });

  const sigW = Math.min(280, Math.floor((area.width - colGap) / 2));
  const sigY = area.bottom - 118;
  elements.push(
    designerLayoutElement('signatureLeft', { x: area.left, y: sigY, width: sigW, height: 72, text: defaults.signatureIssuer ?? 'Serwis' }),
    designerLayoutElement('signatureRight', { x: area.left + sigW + colGap, y: sigY, width: sigW, height: 72, text: defaults.signatureBorrower ?? 'Klient' })
  );

  elements.push(designerLayoutElement('footer', {
    x: area.left,
    y: area.bottom - 20,
    width: area.width,
    height: 16,
    align: 'center',
    fontSize: 9,
    text: '{{documentFooter}}'
  }));

  return elements.map((element) => clampDesignerElementToWorkArea(element, margins));
}

export function buildServiceReportDesignerLayout(margins, defaults, typeDef) {
  const area = getDesignerWorkArea(margins);
  const gap = 12;
  const colGap = 16;
  const rightColW = Math.min(280, Math.floor(area.width * 0.42));
  const rightColX = area.right - rightColW;
  const leftColW = Math.min(300, Math.floor(area.width * 0.44));
  const logoH = 58;
  const elements = [];
  let y = area.top;

  elements.push(
    designerLayoutElement('logo', { x: area.left, y, width: 110, height: logoH }),
    designerLayoutElement('companyName', { x: area.left, y: y + logoH + 8, width: leftColW, height: 22, fontSize: 14, fontWeight: 700, text: '{{companyName}}' }),
    designerLayoutElement('companyDetails', { x: area.left, y: y + logoH + 34, width: leftColW, height: 58, fontSize: 10, fontWeight: 400, text: '{{companyAddress}}\n{{companyTaxData}}\n{{companyContact}}' }),
    designerLayoutElement('customText', { x: rightColX, y, width: rightColW, height: 86, align: 'right', fontSize: 10, fontWeight: 400, text: '{{clientName}}\n{{clientAddress}}\n{{clientNip}}\n{{clientContact}}' })
  );

  y = area.top + logoH + 34 + 58 + gap + 6;

  elements.push(designerLayoutElement('customText', {
    x: area.left,
    y,
    width: area.width,
    height: 30,
    align: 'center',
    fontSize: 16,
    fontWeight: 700,
    text: defaults.title ?? typeDef.label
  }));
  y += 30 + gap;

  elements.push(designerLayoutElement('customText', {
    x: area.left,
    y,
    width: area.width,
    height: 72,
    fontSize: 10,
    fontWeight: 400,
    text: 'Numer zlecenia: {{serviceNumber}}\nData przyjęcia: {{acceptedDate}}\nData zakończenia: {{completedDate}}\nStatus: {{serviceStatus}}'
  }));
  y += 72 + gap;

  elements.push(designerLayoutElement('customText', {
    x: area.left,
    y,
    width: area.width,
    height: 18,
    fontSize: 10,
    fontWeight: 700,
    text: 'SPRZĘT'
  }));
  y += 18 + 6;

  const tableColumns = defaults.columns ?? DEFAULT_SERVICE_REPORT_TEMPLATE_COLUMNS;
  const tableHeight = 52;
  const tableEl = createDesignerTableElement('equipmentTable', tableColumns, {
    x: area.left,
    y,
    width: area.width,
    height: tableHeight
  }, 'serviceReport');
  tableEl.columns = fitDesignerTableColumns(mapTemplateColumnsToDesignerColumns(tableColumns), area.width);
  elements.push(tableEl);
  y += tableHeight + gap;

  elements.push(designerLayoutElement('customText', {
    x: area.left,
    y,
    width: area.width,
    height: 120,
    fontSize: 10,
    fontWeight: 400,
    text: '{{serviceReportWorkBlock}}',
    summaryRole: 'serviceCompletionFlow'
  }));
  y += 120 + gap;

  const sigW = Math.min(300, Math.floor((area.width - colGap) / 2));
  const sigY = Math.min(y, area.bottom - 98);
  elements.push(
    designerLayoutElement('signatureLeft', { x: area.left, y: sigY, width: sigW, height: 70, text: defaults.signatureIssuer ?? 'Serwis' }),
    designerLayoutElement('signatureRight', { x: area.left + sigW + colGap, y: sigY, width: sigW, height: 70, text: defaults.signatureBorrower ?? 'Klient' })
  );

  elements.push(designerLayoutElement('footer', {
    x: area.left,
    y: Math.min(sigY + 78, area.bottom - 26),
    width: area.width,
    height: 24,
    align: 'center',
    fontSize: 9,
    text: defaults.footerText ?? '{{documentFooter}}'
  }));

  return elements.map((element) => clampDesignerElementToWorkArea(element, margins));
}

export function buildFactoryDocumentDesignerLayout(documentTypeId, margins = DEFAULT_DESIGNER_MARGINS) {
  const typeDef = getDocumentTemplateTypeById(documentTypeId);
  const defaults = typeDef.defaultTemplate ?? {};
  if (documentTypeId === 'serviceCompletion') {
    return buildServiceCompletionDesignerLayout(margins, defaults, typeDef);
  }
  if (documentTypeId === 'serviceReport') {
    return buildServiceReportDesignerLayout(margins, defaults, typeDef);
  }
  const area = getDesignerWorkArea(margins);
  const gap = 12;
  const colGap = 16;
  const colW = Math.floor((area.width - colGap) / 2);
  const metaW = Math.min(240, Math.floor(area.width * 0.36));
  const metaX = area.right - metaW;
  const leftColW = Math.min(300, Math.floor(area.width * 0.44));
  const logoH = 58;
  const elements = [];
  let y = area.top;

  elements.push(
    designerLayoutElement('logo', { x: area.left, y, width: 110, height: logoH }),
    designerLayoutElement('companyName', { x: area.left, y: y + logoH + 8, width: leftColW, height: 22, fontSize: 14, fontWeight: 700, text: '{{companyName}}' }),
    designerLayoutElement('companyDetails', { x: area.left, y: y + logoH + 34, width: leftColW, height: 42, fontSize: 10, fontWeight: 400, text: '{{companyAddress}}' }),
    designerLayoutElement('documentNumber', { x: metaX, y, width: metaW, height: 20, align: 'right', fontSize: 10, fontWeight: 600, text: 'Numer: {{documentNumber}}' }),
    designerLayoutElement('documentDate', { x: metaX, y: y + 22, width: metaW, height: 20, align: 'right', fontSize: 10, fontWeight: 600, text: 'Data: {{issueDate}}' })
  );

  if (['serviceIntake', 'serviceCompletion', 'serviceReport', 'returnProtocol', 'issueProtocol'].includes(documentTypeId)) {
    elements.push(designerLayoutElement('documentStatus', { x: metaX, y: y + 44, width: metaW, height: 20, align: 'right', fontSize: 10, text: 'Status: {{serviceStatus}}' }));
  }

  y = area.top + logoH + 34 + 42 + gap + 6;

  elements.push(designerLayoutElement('customText', {
    x: area.left,
    y,
    width: area.width,
    height: 30,
    align: 'center',
    fontSize: 16,
    fontWeight: 700,
    text: defaults.title ?? typeDef.label
  }));
  y += 30 + gap;

  if (String(defaults.introText ?? '').trim()) {
    elements.push(designerLayoutElement('customText', {
      x: area.left,
      y,
      width: area.width,
      height: 46,
      fontSize: 10,
      fontWeight: 400,
      text: defaults.introText
    }));
    y += 46 + gap;
  }

  const borrowerText = String(defaults.borrowerText ?? '').trim();
  if (borrowerText) {
    elements.push(
      designerLayoutElement('customText', {
        x: area.left,
        y,
        width: colW,
        height: 78,
        fontSize: 10,
        fontWeight: 400,
        text: defaults.issuerText ?? '{{companyName}}'
      }),
      designerLayoutElement('customText', {
        x: area.left + colW + colGap,
        y,
        width: colW,
        height: 78,
        fontSize: 10,
        fontWeight: 400,
        text: defaults.borrowerText ?? '{{clientName}}\n{{clientAddress}}\n{{clientNip}}'
      })
    );
    y += 78 + gap;
  } else if (String(defaults.issuerText ?? '').trim()) {
    elements.push(designerLayoutElement('customText', {
      x: area.left,
      y,
      width: area.width,
      height: 56,
      fontSize: 10,
      fontWeight: 400,
      text: defaults.issuerText
    }));
    y += 56 + gap;
  }

  if (documentTypeId === 'rentalAgreement') {
    elements.push(designerLayoutElement('rentalPeriod', {
      x: area.left,
      y,
      width: area.width,
      height: 42,
      fontSize: 10,
      fontWeight: 600,
      text: '{{rentalPeriodText}}'
    }));
    y += 42 + gap;
  }

  const tableLibraryId = ['rentalAgreement', 'rentalConfirmation', 'issueProtocol', 'returnProtocol'].includes(documentTypeId)
    ? 'equipmentTable'
    : 'itemsTable';
  const tableColumns = documentTypeId === 'serviceIntake'
    ? (defaults.columns ?? DEFAULT_SERVICE_INTAKE_TEMPLATE_COLUMNS)
    : EQUIPMENT_DOCUMENT_TYPE_IDS.includes(documentTypeId)
      ? getDocumentEquipmentTableColumns(documentTypeId)
      : (defaults.columns ?? DEFAULT_GENERIC_TEMPLATE_COLUMNS);

  if (documentTypeId === 'internalDocument') {
    elements.push(designerLayoutElement('customText', {
      x: area.left,
      y,
      width: area.width,
      height: 140,
      fontSize: 10,
      text: defaults.termsText ?? '{{notes}}'
    }));
    y += 140 + gap;
  } else {
    const bottomReserve = documentTypeId === 'rentalAgreement' ? 320 : 250;
    const tableHeight = Math.min(210, Math.max(160, area.bottom - y - bottomReserve));
    const tableEl = createDesignerTableElement(tableLibraryId, tableColumns, {
      x: area.left,
      y,
      width: area.width,
      height: tableHeight
    }, documentTypeId);
    tableEl.columns = fitDesignerTableColumns(tableEl.columns, area.width);
    elements.push(tableEl);
    y += tableHeight + gap;

    if (documentTypeId === 'rentalAgreement') {
      const summaryW = Math.min(320, Math.floor(area.width * 0.46));
      const summaryX = area.right - summaryW;
      const summaryHeight = 120;
      elements.push(designerLayoutElement('rentalCostSummary', {
        x: summaryX,
        y,
        width: summaryW,
        height: summaryHeight
      }));
      y += summaryHeight + gap;
    }
  }

  if (documentTypeId !== 'internalDocument' && String(defaults.termsText ?? '').trim()) {
    const termsHeight = Math.min(112, Math.max(72, area.bottom - y - 150));
    elements.push(designerLayoutElement('terms', {
      x: area.left,
      y,
      width: area.width,
      height: termsHeight,
      fontSize: 10,
      text: '{{terms}}'
    }));
    y += termsHeight + gap;
  }

  const sigW = Math.min(300, Math.floor((area.width - colGap) / 2));
  const sigY = Math.min(y, area.bottom - 98);
  elements.push(
    designerLayoutElement('signatureLeft', { x: area.left, y: sigY, width: sigW, height: 70, text: defaults.signatureIssuer ?? 'Wystawiający' }),
    designerLayoutElement('signatureRight', { x: area.left + sigW + colGap, y: sigY, width: sigW, height: 70, text: defaults.signatureBorrower ?? 'Odbierający' })
  );

  const footerY = Math.min(sigY + 78, area.bottom - 26);
  elements.push(designerLayoutElement('footer', {
    x: area.left,
    y: footerY,
    width: area.width,
    height: 24,
    align: 'center',
    fontSize: 9,
    text: defaults.footerText ?? '{{documentFooter}}'
  }));

  return elements.map((element) => clampDesignerElementToWorkArea(element, margins));
}

export function createDesignerTableElement(libraryId, columns, position = {}, documentTypeId = '') {
  const element = createDocumentDesignerElement(libraryId, 0);
  if (libraryId === 'equipmentTable' && documentTypeId) {
    element.columns = mergeEquipmentDesignerColumns(mapTemplateColumnsToDesignerColumns(columns), documentTypeId);
  } else {
    element.columns = mapTemplateColumnsToDesignerColumns(columns);
  }
  return { ...element, ...position };
}

export function isLegacyDesignerTemplateLayout(template) {
  if (Number(template?.layoutVersion) >= DOCUMENT_DESIGNER_LAYOUT_VERSION) return false;
  if (!template?.elements?.length) return true;
  const margins = template.margins ?? DEFAULT_DESIGNER_MARGINS;
  const area = getDesignerWorkArea(margins);
  const companyNameEl = template.elements.find((element) => element.libraryId === 'companyName');
  const logoEl = template.elements.find((element) => element.libraryId === 'logo');
  const companyDetailsEl = template.elements.find((element) => element.libraryId === 'companyDetails');
  if (!companyNameEl || !logoEl) return true;
  if (Number(companyNameEl.x) > area.left + 130) return true;
  if (Number(companyNameEl.y) < Number(logoEl.y) + Number(logoEl.height) - 8) return true;
  if (companyDetailsEl && Number(companyDetailsEl.x) > area.left + 130) return true;
  if (template.documentTypeId === 'serviceIntake' && template.elements.some((element) => element.libraryId === 'serviceDetails')) return true;
  if (template.documentTypeId === 'serviceCompletion') {
    const elements = Array.isArray(template.elements) ? template.elements : [];
    const hasFlowBlocks = elements.some((element) => element.summaryRole === 'serviceCompletionFlow');
    if (!hasFlowBlocks || elements.some((element) => element.kind === 'table' || element.summaryRole === 'serviceWorkDescription')) return true;
    return false;
  }
  if (template.documentTypeId === 'serviceReport') {
    return !isServiceReportDesignerTemplateValid(template);
  }
  return template.elements.some((element) => Number(element.x) <= 60 && Number(element.width) >= 680);
}

export function upgradeLegacyDesignerTemplate(template) {
  if (!isLegacyDesignerTemplateLayout(template)) return template;
  const fresh = createDefaultDocumentDesignerTemplate(template.documentTypeId, template.name);
  return { ...fresh, id: template.id, name: template.name };
}

export function createDefaultDocumentDesignerTemplate(documentTypeId, name = 'Domyślny') {
  const margins = { ...DEFAULT_DESIGNER_MARGINS };
  const elements = buildFactoryDocumentDesignerLayout(documentTypeId, margins)
    .map((element) => clampDesignerElementToWorkArea(normalizeDocumentDesignerElement(element), margins));
  return {
    id: `layout-${documentTypeId}-${Date.now()}-${Math.round(Math.random() * 1000)}`,
    name,
    documentTypeId,
    margins,
    elements,
    layoutVersion: DOCUMENT_DESIGNER_LAYOUT_VERSION
  };
}

export function normalizeDocumentDesignerElement(element = {}) {
  const base = createDocumentDesignerElement(element.libraryId || 'customText');
  const merged = { ...base, ...element };
  const sourceColumns = Array.isArray(element.columns) && element.columns.length ? element.columns : base.columns;
  return {
    ...merged,
    x: Math.max(0, Number(element.x ?? base.x) || 0),
    y: Math.max(0, Number(element.y ?? base.y) || 0),
    width: resolveDesignerElementWidth(merged, base),
    height: resolveDesignerElementHeight(merged, base),
    fontSize: Math.max(8, Number(element.fontSize ?? base.fontSize) || base.fontSize),
    fontWeight: Number(element.fontWeight ?? base.fontWeight) >= 700 ? 700 : Number(element.fontWeight ?? base.fontWeight) >= 600 ? 600 : Number(element.fontWeight ?? base.fontWeight) >= 500 ? 500 : 400,
    align: ['left', 'center', 'right'].includes(String(element.align ?? base.align)) ? String(element.align ?? base.align) : 'left',
    color: normalizeHexColor(element.color, base.color),
    logoDataUrl: String(element.logoDataUrl ?? base.logoDataUrl ?? ''),
    visible: element.visible !== false,
    summaryRole: String(element.summaryRole ?? merged.summaryRole ?? '').trim(),
    columns: sourceColumns
      .map((column, index) => ({
        key: String(column?.key ?? `col-${index}`),
        label: String(column?.label ?? `Kolumna ${index + 1}`),
        width: Math.max(50, Number(column?.width ?? 120) || 120),
        visible: column?.visible !== false
      }))
      .filter((column) => column.key)
  };
}

export function normalizeDocumentDesignerTemplate(template = {}, fallbackTypeId = DOCUMENT_TEMPLATE_TYPES[0].id) {
  const margins = {
    top: Math.max(0, Math.min(40, Number(template.margins?.top ?? DEFAULT_DESIGNER_MARGINS.top) || DEFAULT_DESIGNER_MARGINS.top)),
    right: Math.max(0, Math.min(40, Number(template.margins?.right ?? DEFAULT_DESIGNER_MARGINS.right) || DEFAULT_DESIGNER_MARGINS.right)),
    bottom: Math.max(0, Math.min(40, Number(template.margins?.bottom ?? DEFAULT_DESIGNER_MARGINS.bottom) || DEFAULT_DESIGNER_MARGINS.bottom)),
    left: Math.max(0, Math.min(40, Number(template.margins?.left ?? DEFAULT_DESIGNER_MARGINS.left) || DEFAULT_DESIGNER_MARGINS.left))
  };
  const documentTypeId = String(template.documentTypeId ?? fallbackTypeId);
  const normalizedElements = (Array.isArray(template.elements) ? template.elements : [])
    .map((element) => normalizeDocumentDesignerElement(element))
    .map((element) => clampDesignerElementToWorkArea(element, margins))
    .map((element) => {
      if (!isEquipmentDocumentTable(element, documentTypeId)) return element;
      return {
        ...element,
        columns: mergeEquipmentDesignerColumns(element.columns, documentTypeId)
      };
    });
  return {
    id: String(template.id ?? `layout-${Date.now()}-${Math.round(Math.random() * 1000)}`),
    name: String(template.name ?? 'Szablon').trim() || 'Szablon',
    documentTypeId,
    margins,
    elements: normalizedElements,
    layoutVersion: DOCUMENT_DESIGNER_LAYOUT_VERSION
  };
}

export function getDefaultDocumentDesignerState() {
  return {
    templates: DOCUMENT_TEMPLATE_TYPES.map((type) => createDefaultDocumentDesignerTemplate(type.id, `Domyślny • ${type.label}`))
  };
}

export function normalizeDocumentDesignerState(value) {
  const defaults = getDefaultDocumentDesignerState();
  const incomingTemplates = Array.isArray(value?.templates) ? value.templates : defaults.templates;
  const normalizedTemplates = incomingTemplates
    .map((template) => normalizeDocumentDesignerTemplate(template, template?.documentTypeId))
    .map((template) => ensureRentalAgreementPeriodClause(template))
    .filter(Boolean);
  DOCUMENT_TEMPLATE_TYPES.forEach((type) => {
    if (normalizedTemplates.some((template) => template.documentTypeId === type.id)) return;
    normalizedTemplates.push(createDefaultDocumentDesignerTemplate(type.id, `Domyślny • ${type.label}`));
  });
  return { templates: normalizedTemplates };
}

export function migrateServiceReportDesignerTemplatesOnce() {
  if (localStorage.getItem(DOCUMENT_DESIGNER_SERVICE_REPORT_MIGRATION_KEY) === '1') return;
  const stored = getAppSetting(APP_SETTING_KEYS.documentDesigner) ?? getStoredJson(DOCUMENT_DESIGNER_STORAGE_KEY, null);
  const templates = Array.isArray(stored?.templates) && stored.templates.length
    ? stored.templates
    : getDefaultDocumentDesignerState().templates;
  const migratedTemplates = templates.map((template) => (
    template.documentTypeId === 'serviceReport'
      ? createDefaultDocumentDesignerTemplate('serviceReport', template.name || 'Domyślny • Raport serwisowy')
      : template
  ));
  saveDocumentDesignerState({ templates: migratedTemplates });
  localStorage.setItem(DOCUMENT_DESIGNER_SERVICE_REPORT_MIGRATION_KEY, '1');
}

export function migrateServiceCompletionDesignerTemplatesOnce() {
  if (localStorage.getItem(DOCUMENT_DESIGNER_SERVICE_COMPLETION_MIGRATION_KEY) === '1') return;
  const stored = getAppSetting(APP_SETTING_KEYS.documentDesigner) ?? getStoredJson(DOCUMENT_DESIGNER_STORAGE_KEY, null);
  const templates = Array.isArray(stored?.templates) && stored.templates.length
    ? stored.templates
    : getDefaultDocumentDesignerState().templates;
  const migratedTemplates = templates.map((template) => (
    template.documentTypeId === 'serviceCompletion'
      ? createDefaultDocumentDesignerTemplate('serviceCompletion', template.name || 'Domyślny • Potwierdzenie zakończenia serwisu')
      : template
  ));
  saveDocumentDesignerState({ templates: migratedTemplates });
  localStorage.setItem(DOCUMENT_DESIGNER_SERVICE_COMPLETION_MIGRATION_KEY, '1');
}

export function migrateLegacyDocumentDesignerStorageOnce() {
  if (localStorage.getItem(DOCUMENT_DESIGNER_LEGACY_MIGRATION_KEY) === '1') return;
  const raw = getStoredJson(DOCUMENT_DESIGNER_STORAGE_KEY, null);
  if (!raw || !Array.isArray(raw.templates) || !raw.templates.length) {
    localStorage.setItem(DOCUMENT_DESIGNER_LEGACY_MIGRATION_KEY, '1');
    return;
  }
  const migratedTemplates = raw.templates
    .map((template) => {
      const upgraded = upgradeLegacyDesignerTemplate({
        id: String(template.id ?? ''),
        name: String(template.name ?? 'Szablon'),
        documentTypeId: String(template.documentTypeId ?? DOCUMENT_TEMPLATE_TYPES[0].id),
        margins: template.margins,
        elements: Array.isArray(template.elements) ? template.elements : [],
        layoutVersion: Number(template.layoutVersion) || 0
      });
      return normalizeDocumentDesignerTemplate(upgraded, upgraded.documentTypeId);
    });
  DOCUMENT_TEMPLATE_TYPES.forEach((type) => {
    if (migratedTemplates.some((template) => template.documentTypeId === type.id)) return;
    migratedTemplates.push(createDefaultDocumentDesignerTemplate(type.id, `Domyślny • ${type.label}`));
  });
  localStorage.setItem(DOCUMENT_DESIGNER_STORAGE_KEY, JSON.stringify({ templates: migratedTemplates }));
  localStorage.setItem(DOCUMENT_DESIGNER_LEGACY_MIGRATION_KEY, '1');
}

export function getDocumentDesignerState() {
  migrateLegacyDocumentDesignerStorageOnce();
  migrateServiceCompletionDesignerTemplatesOnce();
  migrateServiceReportDesignerTemplatesOnce();
  const stored = getAppSetting(APP_SETTING_KEYS.documentDesigner);
  if (stored && Array.isArray(stored.templates) && stored.templates.length) {
    return normalizeDocumentDesignerState(stored);
  }
  return normalizeDocumentDesignerState(getDefaultDocumentDesignerState());
}

export function saveDocumentDesignerState(state) {
  const normalized = normalizeDocumentDesignerState(state);
  setAppSettingCache(APP_SETTING_KEYS.documentDesigner, normalized);
  return normalized;
}

export async function persistDocumentDesignerState(state) {
  const normalized = saveDocumentDesignerState(state);
  return persistAppSetting(APP_SETTING_KEYS.documentDesigner, normalized);
}
