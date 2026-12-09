import { getLocalTablePreference } from '../services/tablePreferencesService';
import { getDocumentSettings } from '../documents/documentSettings.js';
import { formatDocumentAddressLines } from '../features/rentals/rentalAgreement.js';
import { getCompanyProfile } from '../features/settings/companyProfile.js';
import { formatCompanyContactLines, formatCompanyTaxDataLines } from './companyFormatting.js';

export function printHtmlInIframe(html) {
  const existing = document.getElementById('__fixer-print-frame');
  if (existing) existing.remove();
  const iframe = document.createElement('iframe');
  iframe.id = '__fixer-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;width:1px;height:1px;top:-9999px;left:-9999px;border:none;opacity:0;pointer-events:none;';
  document.body.appendChild(iframe);
  const cleanHtml = html.replace(/<script>\s*window\.onload[^<]*<\/script>/g, '');
  iframe.addEventListener('load', () => {
    // Czekamy na czcionki i obrazy (logo), żeby wydruk wyglądał jak podgląd.
    const fontsReady = iframe.contentDocument?.fonts?.ready ?? Promise.resolve();
    Promise.race([fontsReady, new Promise((resolve) => setTimeout(resolve, 1500))]).then(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    });
  }, { once: true });
  iframe.srcdoc = cleanHtml;
}

export function normalizeFileNamePart(value) {
  const text = String(value ?? 'tabela').trim().toLocaleLowerCase('pl');
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'tabela';
}

export function formatExportCell(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value).replace(/\s+/g, ' ').trim();
}

export function buildCsv(columns, rows) {
  const separator = ';';
  const escapeCell = (value) => {
    const text = formatExportCell(value);
    const escaped = text.replace(/"/g, '""');
    return /[";\n\r]/.test(escaped) ? `"${escaped}"` : escaped;
  };
  const header = columns.map((column) => escapeCell(column.label)).join(separator);
  const body = rows.map((row) => columns.map((column) => escapeCell(row[column.key])).join(separator));
  return `\ufeff${[header, ...body].join('\r\n')}`;
}

export function downloadTextFile(fileName, content, mimeType = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function normalizeExportValue(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return value;
  const text = String(value).trim();
  const numberText = text.replace(/\s/g, '').replace(',', '.');
  if (numberText && !Number.isNaN(Number(numberText))) return Number(numberText);
  const polishDate = text.match(/^(\d{2})[./-](\d{2})[./-](\d{4})/);
  if (polishDate) return Date.parse(`${polishDate[3]}-${polishDate[2]}-${polishDate[1]}T00:00:00`);
  const timestamp = Date.parse(text);
  if (!Number.isNaN(timestamp) && /\d{4}-\d{2}-\d{2}|\d{2}[./-]\d{2}[./-]\d{4}/.test(text)) return timestamp;
  return text.toLocaleLowerCase('pl');
}

export function sortRowsForExport(rows, sortKey, sortDir = 'asc') {
  if (!sortKey) return rows;
  return [...rows].sort((a, b) => {
    const left = normalizeExportValue(a[sortKey]);
    const right = normalizeExportValue(b[sortKey]);
    if (left === right) return 0;
    if (left === '') return 1;
    if (right === '') return -1;
    const result = typeof left === 'number' && typeof right === 'number'
      ? left - right
      : String(left).localeCompare(String(right), 'pl', { numeric: true, sensitivity: 'base' });
    return sortDir === 'asc' ? result : -result;
  });
}

export const TABLE_COLUMN_ALIGNMENTS = ['left', 'center', 'right'];

export function normalizeColumnAlignment(value) {
  return TABLE_COLUMN_ALIGNMENTS.includes(value) ? value : null;
}

export function getDefaultColumnAlignment(column) {
  const explicit = normalizeColumnAlignment(column?.align);
  if (explicit) return explicit;
  const key = String(column?.key ?? '').toLocaleLowerCase('pl');
  const label = String(column?.label ?? '').toLocaleLowerCase('pl');
  const text = `${key} ${label}`;
  if (/(amount|balance|cost|count|deposit|fee|gross|items_count|net|price|quantity|set_items_count|sum|total|value|wartosc|ilość|ilosc|kaucja|kwota|liczba|pozycje|składniki|skladniki|suma|cena)/.test(text)) return 'right';
  if (/(accepted|barcode|code|completed|date|deadline|due|inventory|number|phone|planned|priority|reminder|return|serial|status|type|wybrany|data|kod|nip|nr|numer|planowany|priorytet|przypomnienie|regon|seryjny|status|telefon|termin|typ|wydanie|zakończone|zakonczone)/.test(text)) return 'center';
  return 'left';
}

export function getColumnAlignment(column, columnAlignments = {}) {
  return normalizeColumnAlignment(columnAlignments?.[column.key]) ?? getDefaultColumnAlignment(column);
}

export function getExportTableData(storageKey, columns, rows) {
  const fallback = {
    visibleColumns: columns.map((column) => column.key),
    columnOrder: columns.map((column) => column.key),
    columnWidths: {},
    columnAlignments: {},
    sortKey: null,
    sortDir: 'asc'
  };
  const preference = getLocalTablePreference(storageKey, fallback);
  const columnMap = new Map(columns.map((column) => [column.key, column]));
  const orderedColumns = (preference.columnOrder ?? fallback.columnOrder).map((key) => columnMap.get(key)).filter(Boolean);
  const visible = preference.visibleColumns ?? fallback.visibleColumns;
  const activeColumns = orderedColumns.filter((column) => visible.includes(column.key));
  const safeColumns = activeColumns.length ? activeColumns : columns;
  return {
    columns: safeColumns.map((column) => ({ ...column, align: getColumnAlignment(column, preference.columnAlignments) })),
    rows: sortRowsForExport(rows, preference.sortKey, preference.sortDir)
  };
}

export function exportTableToCsv(storageKey, columns, rows) {
  const exportData = getExportTableData(storageKey, columns, rows);
  const csv = buildCsv(exportData.columns, exportData.rows);
  const date = new Date().toISOString().slice(0, 10);
  const fileName = `${normalizeFileNamePart(storageKey)}-${date}.csv`;
  downloadTextFile(fileName, csv);
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function exportTableToPdf(title, storageKey, columns, rows) {
  const exportData = getExportTableData(storageKey, columns, rows);
  const company = getCompanyProfile();
  const documentSettings = getDocumentSettings();
  const date = new Date().toLocaleDateString('pl-PL');
  const header = exportData.columns.map((column) => `<th class="align-${escapeHtml(column.align)}">${escapeHtml(column.label)}</th>`).join('');
  const body = exportData.rows.map((row) => `<tr>${exportData.columns.map((column) => `<td class="align-${escapeHtml(column.align)}">${escapeHtml(formatExportCell(row[column.key]))}</td>`).join('')}</tr>`).join('');
  const companyName = company.name || company.legalName || 'FIXER WEB';
  const companyAddressLines = formatDocumentAddressLines(company);
  const companyTaxLines = formatCompanyTaxDataLines(company);
  const companyContactLines = formatCompanyContactLines(company);
  const companyFooter = company.documentFooter?.trim();
  const showLogo = company.showLogoOnDocuments !== false;
  const logo = showLogo
    ? company.logoDataUrl ? `<img src="${escapeHtml(company.logoDataUrl)}" alt="Logo firmy"/>` : `<div class="print-logo-fallback">${escapeHtml(companyName.slice(0, 1).toUpperCase())}</div>`
    : '';
  const headerText = String(company.documentHeader ?? '').trim();
  const templateName = documentSettings.templates?.tableExport ?? 'Standardowy';
  printHtmlInIframe(`<!doctype html><html lang="pl"><head><meta charset="utf-8"/><title>${escapeHtml(title)}</title><style>
    @page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111827;margin:0}.document-kicker{color:#64748b;font-size:10px;text-transform:uppercase;letter-spacing:.12em;margin:0 0 8px}.document-custom-header{border:1px solid #cbd5e1;background:#f8fafc;border-radius:10px;padding:8px 10px;margin-bottom:10px;color:#334155;font-size:11px}.document-header{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;border-bottom:2px solid #e2e8f0;padding-bottom:12px;margin-bottom:14px}.company-block{display:flex;gap:12px;align-items:flex-start}.company-logo{width:72px;height:72px;border:1px solid #cbd5e1;border-radius:12px;display:grid;place-items:center;overflow:hidden;flex:0 0 auto}.company-logo:empty{display:none}.company-logo img{max-width:100%;max-height:100%;object-fit:contain}.print-logo-fallback{width:100%;height:100%;display:grid;place-items:center;background:#2563eb;color:#fff;font-size:28px;font-weight:800}.company-name{font-size:18px;font-weight:800;margin:0 0 4px}.company-line{margin:0 0 3px;color:#475569;font-size:10.5px}.document-meta{text-align:right}.document-meta h1{font-size:20px;margin:0 0 5px}.document-meta p{margin:0 0 3px;color:#475569;font-size:11px}table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #cbd5e1;padding:6px 7px;text-align:left;vertical-align:top}th{background:#e2e8f0;color:#0f172a;font-weight:700}.align-center{text-align:center}.align-right{text-align:right}.align-left{text-align:left}tr:nth-child(even) td{background:#f8fafc}.document-footer{border-top:1px solid #e2e8f0;margin-top:12px;padding-top:8px;color:#64748b;font-size:10px}
  </style></head><body><p class="document-kicker">Szablon: ${escapeHtml(templateName)}</p>${headerText ? `<div class="document-custom-header">${escapeHtml(headerText)}</div>` : ''}<div class="document-header"><div class="company-block"><div class="company-logo">${logo}</div><div><p class="company-name">${escapeHtml(companyName)}</p>${companyAddressLines.map((line) => `<p class="company-line">${escapeHtml(line)}</p>`).join('')}${companyTaxLines.map((line) => `<p class="company-line">${escapeHtml(line)}</p>`).join('')}${companyContactLines.map((line) => `<p class="company-line">${escapeHtml(line)}</p>`).join('')}${company.bankAccount ? `<p class="company-line">Konto: ${escapeHtml(company.bankAccount)}</p>` : ''}</div></div><div class="document-meta"><h1>${escapeHtml(title)}</h1><p>Data eksportu: ${escapeHtml(date)}</p><p>Liczba wpisów: ${exportData.rows.length}</p></div></div><table><thead><tr>${header}</tr></thead><tbody>${body || `<tr><td colspan="${exportData.columns.length}">Brak danych do eksportu.</td></tr>`}</tbody></table>${companyFooter ? `<div class="document-footer">${escapeHtml(companyFooter)}</div>` : ''}</body></html>`);
}
