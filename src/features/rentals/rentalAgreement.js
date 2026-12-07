import { buildRentalAgreementDocumentHtml, mapSharedTemplateToRentalAgreementTemplate } from '../../documents/documentRender.js';
import { getDocumentSettings } from '../../documents/documentSettings.js';
import { DEFAULT_GENERIC_TEMPLATE_COLUMNS, DEFAULT_RENTAL_AGREEMENT_COLUMNS, DEFAULT_SHARED_TEMPLATE_SECTION_ORDER, DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY, EQUIPMENT_DOCUMENT_TYPE_IDS, RENTAL_AGREEMENT_TEMPLATE_KEY, getDocumentEquipmentTableColumns, getDocumentTemplateLibrary, normalizeRentalAgreementTemplate, normalizeSharedDocumentTemplate, resolveDocumentTableRows } from '../../documents/documentTemplates.js';
import { getRentalNumberingSettings } from '../../documents/numbering.js';
import { formatRentalItemStatus, getLocalIsoDate, getRentalItemBrand, getRentalItemModel } from './rentalHelpers.jsx';
import { buildRentalFinancialTotalsFromRental, formatPolishMoneyAmount, formatRentalTermsMoney, getRentalBaseItems, parseRentalMoneyInput } from './rentalMoney.js';
import { getCompanyProfile } from '../settings/companyProfile.js';
import { formatCompanyContactLines, formatCompanyTaxDataLines } from '../../shared/companyFormatting.js';
import { escapeHtml, printHtmlInIframe } from '../../shared/exportTable.js';
import { onlyDigits } from '../../shared/validation.js';

export function getRentalEquipmentCode(item) {
  return item?.serial || item?.barcode || item?.inventory_number || '—';
}

export function getRentalAgreementTemplate(settings = getDocumentSettings()) {
  const fallback = normalizeRentalAgreementTemplate(settings?.documentTemplates?.[RENTAL_AGREEMENT_TEMPLATE_KEY]);
  const sharedLibrary = getDocumentTemplateLibrary();
  const sharedRental = sharedLibrary.rentalAgreement;
  return sharedRental ? mapSharedTemplateToRentalAgreementTemplate(sharedRental, fallback) : fallback;
}

export function formatAgreementDate(value) {
  if (!value) return '';
  const text = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return String(value);
  return new Date(`${text}T12:00:00`).toLocaleDateString('pl-PL');
}

export function compactLines(lines) {
  return lines.map((line) => String(line ?? '').trim()).filter(Boolean);
}

export function compactTemplateMultilineText(text) {
  return compactLines(String(text ?? '').split('\n')).join('\n');
}

export function shouldShowDocumentCountry(country, options = {}) {
  if (options.includeCountry) return Boolean(String(country ?? '').trim());
  const normalized = String(country ?? '').trim().toLocaleLowerCase('pl');
  if (!normalized) return false;
  return !['polska', 'poland', 'pl'].includes(normalized);
}

export function formatDocumentAddress(entity = {}, options = {}) {
  const street = String(entity.street ?? '').trim();
  const building = String(entity.building_number ?? entity.buildingNumber ?? '').trim();
  const apartment = String(entity.apartment_number ?? entity.apartmentNumber ?? '').trim();
  let streetLine = '';
  if (street && building) {
    streetLine = apartment ? `${street} ${building}/${apartment}` : `${street} ${building}`;
  } else if (street) {
    streetLine = street;
  } else if (building) {
    streetLine = apartment ? `${building}/${apartment}` : building;
  }
  const postalCode = String(entity.postal_code ?? entity.postalCode ?? '').trim();
  const city = String(entity.city ?? '').trim();
  const cityLine = [postalCode, city].filter(Boolean).join(' ');
  const country = String(entity.country ?? '').trim();
  const lines = compactLines([streetLine, cityLine]);
  if (shouldShowDocumentCountry(country, options)) lines.push(country);
  return lines.join('\n');
}

export function formatDocumentAddressLines(entity = {}, options = {}) {
  return compactLines(formatDocumentAddress(entity, options).split('\n'));
}

export function formatClientDocumentAddress(client = {}) {
  return formatDocumentAddress(client);
}

export function isBusinessClient(client = {}) {
  return String(client.type ?? '').trim().toLocaleLowerCase('pl') === 'firma';
}

export function formatClientDocumentNipNumber(value = '') {
  const digits = onlyDigits(value);
  if (digits.length !== 10) return String(value ?? '').trim();
  return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 8)}-${digits.slice(8, 10)}`;
}

export function formatClientDocumentNip(client = {}) {
  if (!isBusinessClient(client)) return '';
  const nip = String(client.nip ?? '').trim();
  if (!nip) return '';
  return `NIP: ${formatClientDocumentNipNumber(nip)}`;
}

export function formatClientDocumentContactLines(client = {}) {
  const contactPerson = client.contact_person || client.contact_name || client.representative || '';
  return compactLines([
    contactPerson ? `Osoba kontaktowa: ${contactPerson}` : '',
    client.phone ? `Telefon: ${client.phone}` : '',
    client.email ? `E-mail: ${client.email}` : ''
  ]);
}

export function formatClientDocumentDetails(client = {}) {
  return compactLines([
    client.name,
    ...formatDocumentAddressLines(client),
    formatClientDocumentNip(client),
    ...formatClientDocumentContactLines(client)
  ]).join('\n');
}

export function mapClientToDocumentContext(client = {}) {
  return {
    clientName: client.name || '',
    clientAddress: formatClientDocumentAddress(client),
    clientNip: formatClientDocumentNip(client),
    clientDetails: formatClientDocumentDetails(client),
    clientContact: formatClientDocumentContactLines(client).join('\n')
  };
}

export function formatRentalItemType(itemType = '') {
  if (itemType === 'set') return 'Zestaw';
  if (itemType === 'set_component') return 'Składnik';
  return 'Sprzęt';
}

export function buildRentalExpandedItemRows(items = []) {
  return items.map((item, index) => {
    const equipment = item?.equipment ?? {};
    return {
      id: item.id ?? item.equipment_id ?? `rental-item-${index}`,
      item_type: formatRentalItemType(item.item_type),
      name: item.name_snapshot || equipment.name || 'Sprzęt',
      brand: getRentalItemBrand(item) || '—',
      model: getRentalItemModel(item) || '—',
      serial: item.serial_snapshot || equipment.serial || '—',
      code_display: item.barcode_snapshot || item.inventory_number_snapshot || '—',
      status: formatRentalItemStatus(item.status)
    };
  });
}

export function formatDocumentTableCell(value) {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'number' && !Number.isFinite(value)) return '—';
  const text = String(value).trim();
  if (!text || text === 'undefined' || text === 'null' || text === 'NaN' || text === '[object Object]') return '—';
  return text;
}

export function getRentalAgreementColumnValue(key, item, index) {
  const equipment = item?.equipment ?? {};
  const values = {
    lp: index + 1,
    name: item?.name_snapshot || equipment.name || 'Sprzęt',
    type: formatRentalItemType(item?.item_type),
    brand: getRentalItemBrand(item),
    model: getRentalItemModel(item),
    brandModel: compactLines([getRentalItemBrand(item), getRentalItemModel(item)]).join(' / '),
    serial: item?.serial_snapshot || equipment.serial || '',
    barcode: item?.barcode_snapshot || equipment.barcode || '',
    inventory: item?.inventory_number_snapshot || equipment.inventory_number || '',
    category: item?.category_snapshot ?? equipment.category ?? '',
    location: item?.location_snapshot ?? equipment.location ?? '',
    status: formatRentalItemStatus(item?.status) || '',
    quantity: 1,
    conditionOut: item?.condition_out || equipment.condition || '',
    notes: compactLines([item?.damage_notes, item?.settlement_notes]).join('; '),
    details: compactLines([
      compactLines([getRentalItemBrand(item), getRentalItemModel(item)]).join(' / '),
      item?.serial_snapshot || equipment.serial || ''
    ]).join(' · '),
    priceDay: formatRentalMoney(item?.price_day) || '',
    price: formatRentalMoney(item?.price_day) || '',
    linePrice: formatRentalMoney(item?.price_day) || '',
    dailyPrice: formatRentalMoney(item?.price_day) || '',
    equipmentPrice: formatRentalMoney(item?.price_day) || '',
    equipmentDailyPrice: formatRentalMoney(item?.price_day) || '',
    equipmentLinePrice: formatRentalMoney(item?.price_day) || ''
  };
  return values[key] ?? '';
}

export function isRentalFreeType(rentalType) {
  const normalized = String(rentalType ?? '').trim().toLocaleLowerCase('pl');
  return normalized === 'bezpłatne' || normalized === 'bezplatne' || normalized === 'wewnętrzne' || normalized === 'wewnetrzne';
}

export const RENTAL_VAT_RATE_OPTIONS = [
  { value: 'zw', label: 'Zw.' },
  { value: '0', label: '0%' },
  { value: '5', label: '5%' },
  { value: '8', label: '8%' },
  { value: '23', label: '23%' }
];

export function normalizeRentalVatRate(value) {
  const normalized = String(value ?? '23').trim().toLocaleLowerCase('pl').replace('.', '');
  if (normalized === 'zw' || normalized === 'zwolnione') return 'zw';
  if (RENTAL_VAT_RATE_OPTIONS.some((option) => option.value === normalized)) return normalized;
  return '23';
}

export function formatRentalVatRate(value) {
  const normalized = normalizeRentalVatRate(value);
  const option = RENTAL_VAT_RATE_OPTIONS.find((item) => item.value === normalized);
  return option?.label ?? '';
}

export function formatRentalMoney(value, currency = 'zł') {
  const parsed = parseRentalMoneyInput(value);
  if (parsed == null || parsed <= 0) return '';
  const amount = formatPolishMoneyAmount(parsed);
  return currency ? `${amount} ${currency}` : amount;
}

export function buildRentalCostSummaryContent(totals, isFree, currency = 'zł') {
  if (isFree) {
    return {
      text: 'Wypożyczenie bezpłatne.',
      html: `<div class="rental-cost-summary"><div style="font-size:8px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#1e3a5f;margin-bottom:5px;">PODSUMOWANIE KOSZTÓW</div><div style="padding:8px 10px;border:1px solid #c0c8d4;background:#f8fafc;font-size:9.5px;color:#111;">Wypożyczenie bezpłatne.</div></div>`
    };
  }

  const rows = [
    { label: 'Suma netto', value: formatRentalTermsMoney(totals.totalNet, currency), bold: false },
    { label: 'VAT', value: formatRentalVatRate(totals.vatRate), bold: false },
    { label: 'Kwota VAT', value: formatRentalTermsMoney(totals.vatAmount, currency), bold: false },
    { label: 'Razem brutto', value: formatRentalTermsMoney(totals.totalGross, currency), bold: true }
  ];
  if (totals.deposit > 0) {
    rows.push({ label: 'Kaucja', value: formatRentalTermsMoney(totals.deposit, currency), bold: false });
  }

  const body = rows.map((row) => {
    const border = row.bold ? 'border-top:1px solid #c0c8d4;background:#f8fafc;' : 'border-top:1px solid #e4eaf2;';
    const labelStyle = `padding:${row.bold ? '4px' : '3px'} 8px;font-size:${row.bold ? '9px' : '8.5px'};font-weight:${row.bold ? '700' : '400'};color:${row.bold ? '#0f1e35' : '#444'};${border}`;
    const valueStyle = `padding:${row.bold ? '4px' : '3px'} 8px;font-size:${row.bold ? '9px' : '8.5px'};font-weight:${row.bold ? '700' : '400'};color:#111;text-align:right;${border}`;
    return `<tr><td style="${labelStyle}">${escapeHtml(row.label)}</td><td style="${valueStyle}">${escapeHtml(row.value)}</td></tr>`;
  }).join('');

  return {
    text: rows.map((row) => `${row.label}: ${row.value}`).join('\n'),
    html: `<div class="rental-cost-summary"><div style="font-size:8px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#1e3a5f;margin-bottom:5px;">PODSUMOWANIE KOSZTÓW</div><table style="width:100%;border-collapse:collapse;border:1px solid #c0c8d4;background:#fff;"><tbody>${body}</tbody></table></div>`
  };
}

export function buildRentalFinancialContext(rental, currency = getRentalNumberingSettings()?.currency || 'zł') {
  const isFree = isRentalFreeType(rental?.rental_type);
  const totals = buildRentalFinancialTotalsFromRental(rental);
  const stripCurrency = (value) => String(value ?? '').replace(` ${currency}`, '');
  const costSummary = buildRentalCostSummaryContent(totals, isFree, currency);

  const netFormatted = isFree ? '' : formatRentalTermsMoney(totals.totalNet, currency);
  const vatRateFormatted = isFree ? '' : formatRentalVatRate(totals.vatRate);
  const vatAmountFormatted = isFree ? '' : formatRentalTermsMoney(totals.vatAmount, currency);
  const grossFormatted = isFree ? '' : formatRentalTermsMoney(totals.totalGross, currency);
  const depositFormatted = isFree ? '' : (totals.deposit > 0 ? formatRentalTermsMoney(totals.deposit, currency) : '');

  const rentalFinancialTerms = isFree
    ? 'Wypożyczenie bezpłatne.'
    : compactLines([
      'Wypożyczenie płatne.',
      netFormatted ? `Suma netto: ${netFormatted}` : '',
      vatRateFormatted ? `VAT: ${vatRateFormatted}` : '',
      `Kwota VAT: ${vatAmountFormatted || formatRentalTermsMoney(0, currency)}`,
      grossFormatted ? `Razem brutto: ${grossFormatted}` : '',
      depositFormatted ? `Kaucja: ${depositFormatted}` : ''
    ]).join('\n');

  return {
    rentalIsPaid: isFree ? 'nie' : 'tak',
    rentalPaymentType: isFree ? 'Wypożyczenie bezpłatne.' : 'Wypożyczenie płatne.',
    rentalTotalNet: stripCurrency(netFormatted),
    rentalTotalNetFormatted: netFormatted,
    rentalVatRate: isFree ? '' : totals.vatRate,
    rentalVatRateFormatted: vatRateFormatted,
    rentalVatAmount: stripCurrency(vatAmountFormatted || formatRentalTermsMoney(0, currency)),
    rentalVatAmountFormatted: vatAmountFormatted || formatRentalTermsMoney(0, currency),
    rentalTotalGross: stripCurrency(grossFormatted),
    rentalTotalGrossFormatted: grossFormatted,
    rentalDeposit: stripCurrency(depositFormatted),
    rentalDepositFormatted: depositFormatted,
    rentalPrice: stripCurrency(grossFormatted),
    rentalPriceFormatted: grossFormatted,
    rentalTotalPrice: stripCurrency(grossFormatted),
    rentalTotalPriceFormatted: grossFormatted,
    rentalCostSummary: costSummary.text,
    rentalCostSummaryHtml: costSummary.html,
    rentalFinancialTerms,
    rentalTotal: grossFormatted
  };
}

export function getRentalAgreementData(rental, settings = getDocumentSettings(), company = getCompanyProfile()) {
  const template = getRentalAgreementTemplate(settings);
  const items = getRentalBaseItems(rental);
  const enabledColumns = template.columns.filter((column) => column.enabled);
  return {
    template,
    company,
    client: rental?.clients ?? {},
    rental,
    items,
    columns: enabledColumns.length ? enabledColumns : DEFAULT_RENTAL_AGREEMENT_COLUMNS.filter((column) => column.enabled),
    issueDate: getLocalIsoDate(),
    documentNumber: rental?.rental_number || '',
    title: template.documentTitle || 'Umowa wypożyczenia sprzętu'
  };
}

export function canCreateRentalAgreement(rental) {
  return Boolean(rental?.client_id && getRentalBaseItems(rental).length);
}

export function renderPartyBlock(title, lines) {
  const safeLines = compactLines(lines);
  return `<div class="agreement-party"><h2>${escapeHtml(title)}</h2>${safeLines.length ? safeLines.map((line) => `<p>${escapeHtml(line)}</p>`).join('') : '<p>Brak danych.</p>'}</div>`;
}

export function applyTemplateVariables(text, context = {}) {
  let output = String(text ?? '');
  Object.entries(context).forEach(([key, value]) => {
    output = output.replaceAll(`{{${key}}}`, String(value ?? ''));
  });
  return output;
}

export function renderTemplateMultiline(text) {
  return String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p class="ag-party-line">${escapeHtml(line)}</p>`)
    .join('');
}

export function renderTermsFromTemplate(text, fallbackTerms = []) {
  const lines = String(text ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) {
    return fallbackTerms.map((term, index) => `<li><span class="n">${index + 1}.</span>${escapeHtml(term)}</li>`).join('');
  }
  return lines.map((line) => {
    const normalized = line.replace(/^[-*]\s*/, '');
    return `<li>${escapeHtml(normalized)}</li>`;
  }).join('');
}

export function createDocumentLayoutCss() {
  return `@page{size:A4 portrait;margin:0}*{box-sizing:border-box}body{margin:0;color:#111;font-family:Arial,Helvetica,sans-serif;font-size:10px;line-height:1.38;background:#fff}.ag-doc{position:relative;width:210mm;min-height:297mm;margin:0 auto;background:#fff;padding:22mm 20mm 18mm;box-sizing:border-box}.ag-top{display:flex;gap:12px;align-items:flex-start;margin-bottom:9px;padding-bottom:8px;border-bottom:1.2px solid #1e3a5f}.ag-logo-img{width:58px;max-height:58px;object-fit:contain;display:block;flex:0 0 58px}.ag-logo-fallback{width:58px;height:58px;display:flex;align-items:center;justify-content:center;border:1.2px solid #c0ccdb;border-radius:7px;font-size:20px;font-weight:800;color:#1e3a5f;flex:0 0 58px}.ag-co-name{font-size:12.5px;font-weight:800;color:#0f1e35;margin:0 0 2px}.ag-co-info{font-size:8.8px;color:#444;margin:0 0 1px;line-height:1.35}.ag-title-block{text-align:center;margin:10px 0 8px}.ag-doc-title{font-size:16.5px;font-weight:900;color:#0f1e35;text-transform:uppercase;letter-spacing:.035em;margin:0 0 6px}.ag-meta-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;max-width:600px;margin:0 auto}.ag-meta-chip{display:grid;gap:1px;padding:5px 7px;border:1px solid #d8e0eb;border-radius:8px;background:#f8fafc;text-align:left}.ag-meta-chip-label{font-size:7.2px;color:#64748b;text-transform:uppercase;letter-spacing:.08em;font-weight:700}.ag-meta-chip-value{font-size:9.2px;color:#0f1e35;font-weight:700;line-height:1.3}.ag-divider{border:none;border-top:1px solid #c8d4e0;margin:7px 0}.ag-custom-header{background:#f5f8fc;border-left:3px solid #1e3a5f;padding:4px 8px;margin-bottom:8px;color:#334155;font-size:9px}.ag-intro{font-size:10px;color:#222;margin:0 0 8px}.ag-parties{display:grid;grid-template-columns:1fr 1fr;gap:15px;margin-bottom:8px}.ag-party-label{font-size:7.8px;font-weight:800;text-transform:uppercase;letter-spacing:.12em;color:#1e3a5f;margin:0 0 3px;padding-bottom:2px;border-bottom:1px solid #c8d4e0;display:block}.ag-party-name{font-size:10.2px;font-weight:800;color:#0f1e35;margin:0 0 1px}.ag-party-line{font-size:9.2px;color:#333;margin:0 0 1px}.ag-core{display:grid;grid-template-columns:34% minmax(0,1fr);gap:13px;align-items:start;margin-bottom:8px}.ag-section{margin-bottom:8px}.ag-section-heading{font-size:8px;font-weight:800;text-transform:uppercase;letter-spacing:.1em;color:#1e3a5f;margin:0 0 5px}.ag-period{display:grid;gap:8px;padding-top:1px}.ag-period-label{font-size:8px;color:#666;font-weight:700;text-transform:uppercase;letter-spacing:.05em;display:block;margin-bottom:1px}.ag-period-value{font-weight:800;color:#0f1e35;font-size:10px}.ag-table-wrap{border:1px solid #c0c8d4;overflow:visible}.ag-table{width:100%;border-collapse:collapse;table-layout:fixed}.ag-table thead{display:table-header-group}.ag-table tbody tr{page-break-inside:avoid;break-inside:avoid-page}.ag-table th{background:#1e3a5f;color:#fff;padding:3.2px 5px;text-align:left;font-size:7.8px;font-weight:700;word-break:break-word}.ag-table td{border-bottom:1px solid #e4eaf2;padding:3px 5px;color:#222;vertical-align:top;font-size:8.5px;word-break:break-word;hyphens:auto}.ag-table tbody tr:last-child td{border-bottom:none}.ag-table.many-cols th,.ag-table.many-cols td{font-size:7.4px;padding:2.6px 3.5px}.ag-terms{margin:0;padding:0;list-style:none}.ag-terms li{display:flex;gap:5px;font-size:9.2px;color:#333;line-height:1.3;margin-bottom:2px;break-inside:avoid}.ag-terms li .n{font-weight:800;color:#1e3a5f;min-width:15px;flex-shrink:0}.ag-signatures{margin-top:14px;break-inside:avoid}.ag-sig-grid{display:grid;grid-template-columns:1fr 1fr;gap:44px}.ag-sig-label{font-size:10px;font-weight:800;color:#0f1e35;display:block;margin-bottom:40px}.ag-sig-line{border-top:1.2px dotted #8090a8;padding-top:4px;font-size:8.5px;color:#666;text-align:center}.ag-footer{border-top:1px solid #dde3ec;margin-top:8px;padding-top:4px;color:#888;font-size:8.5px;text-align:center}.ag-page-footer{position:absolute;left:20mm;right:20mm;bottom:7mm;display:flex;justify-content:space-between;font-size:8px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:3px}.ag-page-number::after{content:counter(page)}.ag-toolbar{position:sticky;top:0;z-index:3;display:flex;gap:8px;justify-content:flex-end;margin:0 0 12px;padding:7px 12px;background:#fff;border-bottom:1px solid #dde3ed;box-shadow:0 2px 4px rgba(0,0,0,.06)}.ag-toolbar button{border:1.5px solid #1e3a5f;border-radius:6px;background:#1e3a5f;color:#fff;padding:6px 14px;font-weight:700;cursor:pointer;font-size:11px}@media print{.ag-toolbar{display:none!important}.ag-doc{margin:0;page-break-after:auto!important;break-after:auto!important}.ag-table-wrap{overflow:visible!important}.ag-table thead{display:table-header-group}.ag-table tbody tr{page-break-inside:avoid;break-inside:avoid-page}body{margin:0;padding:0}}@media(max-width:760px){.ag-doc{width:100%;min-height:auto;padding:16px 14px 24px}.ag-top,.ag-parties,.ag-sig-grid,.ag-core,.ag-meta-grid{grid-template-columns:1fr}.ag-page-footer{position:static;left:auto;right:auto;bottom:auto;margin-top:10px}}`;
}

export function buildDocumentSignaturesHtml(leftLabel, rightLabel) {
  return `<div class="ag-signatures"><div class="ag-sig-grid"><div><span class="ag-sig-label">${escapeHtml(leftLabel || 'Wystawiający')}</span><div class="ag-sig-line">miejscowość, data i podpis</div></div><div><span class="ag-sig-label">${escapeHtml(rightLabel || 'Odbierający')}</span><div class="ag-sig-line">miejscowość, data i podpis</div></div></div></div>`;
}

export function buildDocumentMetaChips({ documentNumber = '', issueDate = '', status = '' }) {
  const chips = [
    { label: 'Numer dokumentu', value: documentNumber || '—' },
    { label: 'Data wystawienia', value: issueDate || '—' }
  ];
  if (String(status ?? '').trim()) chips.push({ label: 'Status', value: status });
  return `<div class="ag-meta-grid">${chips.map((chip) => `<div class="ag-meta-chip"><span class="ag-meta-chip-label">${escapeHtml(chip.label)}</span><span class="ag-meta-chip-value">${escapeHtml(chip.value)}</span></div>`).join('')}</div>`;
}

export function buildBaseDocumentTemplateHtml({
  title,
  company,
  headerText = '',
  documentNumber = '',
  issueDate = '',
  status = '',
  partiesHtml = '',
  sectionsHtml = '',
  footerText = '',
  preview = true,
  autoPrint = false
}) {
  const companyName = company?.legalName || company?.name || 'FIXER WEB';
  const showLogo = company?.showLogoOnDocuments !== false;
  const coHeaderLines = compactLines([
    ...formatDocumentAddressLines(company ?? {}),
    ...formatCompanyTaxDataLines(company ?? {}),
    ...formatCompanyContactLines(company ?? {})
  ]);
  const logoHtml = showLogo
    ? company?.logoDataUrl
      ? `<img class="ag-logo-img" src="${escapeHtml(company.logoDataUrl)}" alt="Logo firmy"/>`
      : `<div class="ag-logo-fallback">${escapeHtml(companyName.slice(0, 1).toUpperCase())}</div>`
    : '';
  const footerBase = compactLines([companyName, company?.website]).join(' · ') || companyName;
  return `<!doctype html><html lang="pl"><head><meta charset="utf-8"/><title>${escapeHtml(title || 'Dokument')}</title><style>${createDocumentLayoutCss()}</style></head><body>${preview ? '' : '<div class="ag-toolbar"><button type="button" onclick="window.print()">Drukuj / zapisz PDF</button></div>'}<main class="ag-doc">${String(headerText ?? '').trim() ? `<div class="ag-custom-header">${renderTemplateMultiline(headerText)}</div>` : ''}<div class="ag-top">${logoHtml}<div><p class="ag-co-name">${escapeHtml(companyName)}</p>${coHeaderLines.map((line) => `<p class="ag-co-info">${escapeHtml(line)}</p>`).join('')}</div></div><div class="ag-title-block"><h1 class="ag-doc-title">${escapeHtml(title || 'Dokument')}</h1>${buildDocumentMetaChips({ documentNumber, issueDate, status })}</div><hr class="ag-divider"/>${partiesHtml}${sectionsHtml}${String(footerText ?? '').trim() ? `<footer class="ag-footer">${escapeHtml(footerText)}</footer>` : ''}<div class="ag-page-footer"><span>${escapeHtml(footerBase)}</span><span>Strona <span class="ag-page-number"></span></span></div></main>${autoPrint ? '<script>window.onload=function(){window.focus();window.print();};</script>' : ''}</body></html>`;
}

export function buildRentalAgreementHtml(rental, { preview = false, company = getCompanyProfile(), sharedTemplate = null } = {}) {
  return buildRentalAgreementDocumentHtml(rental, { preview, company, sharedTemplate });
}

export function openRentalAgreementPrint(rental) {
  if (!canCreateRentalAgreement(rental)) return;
  printHtmlInIframe(buildRentalAgreementHtml(rental, { preview: true }));
}

export function buildGenericDocumentTemplateHtml(documentType, template, context = {}, { preview = true, company = getCompanyProfile() } = {}) {
  const normalized = normalizeSharedDocumentTemplate(template, documentType?.defaultTemplate ?? {}, documentType?.id ?? '');
  const apply = (value) => applyTemplateVariables(value, context);
  const sectionVisibility = normalized.sectionVisibility ?? DEFAULT_SHARED_TEMPLATE_SECTION_VISIBILITY;
  const sectionOrder = normalized.sectionOrder?.length ? normalized.sectionOrder : DEFAULT_SHARED_TEMPLATE_SECTION_ORDER;
  const enabledColumns = (normalized.columns ?? []).filter((column) => column.enabled !== false);
  const usesRentalEquipmentTable = EQUIPMENT_DOCUMENT_TYPE_IDS.includes(documentType?.id);
  const rentalContext = context.rental ?? (context.rentalType ? { rental_type: context.rentalType } : null);
  const columns = usesRentalEquipmentTable
    ? getDocumentEquipmentTableColumns(documentType?.id, rentalContext)
    : (enabledColumns.length ? enabledColumns : DEFAULT_GENERIC_TEMPLATE_COLUMNS.filter((column) => column.enabled));
  const tableRows = usesRentalEquipmentTable
    ? resolveDocumentTableRows(context, documentType?.id)
    : resolveDocumentTableRows(context, documentType?.id);
  const manyColumns = columns.length > 6;
  const tableHeader = columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join('');
  const tableBody = tableRows.map((row) => `<tr>${columns.map((column) => `<td>${escapeHtml(formatDocumentTableCell(row[column.key]))}</td>`).join('')}</tr>`).join('');
  const mergedCompany = { ...company };
  if (!mergedCompany.name && context.companyName) mergedCompany.name = context.companyName;
  if (!mergedCompany.legalName && context.companyName) mergedCompany.legalName = context.companyName;
  if (!mergedCompany.documentHeader && context.companyHeaderText) mergedCompany.documentHeader = context.companyHeaderText;
  const sectionMap = {
    header: '',
    intro: apply(normalized.introText).trim() ? `<p class="ag-intro">${escapeHtml(apply(normalized.introText))}</p>` : '',
    issuer: apply(normalized.issuerText).trim() ? `<div><span class="ag-party-label">${escapeHtml(normalized.signatureIssuer || 'Wystawiający')}</span>${renderTemplateMultiline(apply(normalized.issuerText))}</div>` : '',
    borrower: apply(normalized.borrowerText).trim() ? `<div><span class="ag-party-label">${escapeHtml(normalized.signatureBorrower || 'Odbiorca')}</span>${renderTemplateMultiline(apply(normalized.borrowerText))}</div>` : '',
    period: `<div class="ag-section"><h2 class="ag-section-heading">Okres</h2><div class="ag-period"><div><span class="ag-period-label">Data dokumentu</span><span class="ag-period-value">${escapeHtml(context.issueDate || getLocalIsoDate())}</span></div></div></div>`,
    equipment: `<div class="ag-section"><h2 class="ag-section-heading">Tabela pozycji</h2><div class="ag-table-wrap"><table class="ag-table${manyColumns ? ' many-cols' : ''}"><thead><tr>${tableHeader}</tr></thead><tbody>${tableBody || `<tr><td colspan="${columns.length}">Brak pozycji sprzętu.</td></tr>`}</tbody></table></div></div>`,
    terms: apply(normalized.termsText).trim() ? `<div class="ag-section"><h2 class="ag-section-heading">Treść</h2><ul class="ag-terms">${renderTermsFromTemplate(apply(normalized.termsText), [])}</ul></div>` : '',
    signatures: buildDocumentSignaturesHtml(normalized.signatureIssuer || 'Wystawiający', normalized.signatureBorrower || 'Odbiorca'),
    footer: ''
  };
  const partyBlocks = [sectionMap.issuer, sectionMap.borrower].filter(Boolean);
  const ordered = sectionOrder
    .filter((sectionId) => sectionVisibility[sectionId] !== false)
    .filter((sectionId) => !['issuer', 'borrower'].includes(sectionId))
    .map((sectionId) => sectionMap[sectionId])
    .filter(Boolean)
    .join('');
  const resolvedDocumentNumber = String(context.documentNumber || context.rentalNumber || context.serviceNumber || '—');
  const resolvedIssueDate = String(context.issueDate || getLocalIsoDate());
  const resolvedStatus = String(context.status || context.serviceStatus || '');
  return buildBaseDocumentTemplateHtml({
    title: apply(normalized.title || documentType?.label || 'Dokument'),
    company: mergedCompany,
    headerText: apply(normalized.headerText),
    documentNumber: resolvedDocumentNumber,
    issueDate: resolvedIssueDate,
    status: resolvedStatus,
    partiesHtml: partyBlocks.length ? `<div class="ag-parties">${partyBlocks.join('')}</div>` : '',
    sectionsHtml: ordered,
    footerText: apply(normalized.footerText),
    preview,
    autoPrint: false
  });
}
