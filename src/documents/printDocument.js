// Wspólny wygląd wszystkich dokumentów do druku (wariant B).
// Szkielet jest jeden: nagłówek (logo lub nazwa firmy + ramka z rodzajem, numerem i datą),
// pasek najważniejszych informacji, opisane strony, sekcje, podpisy i stopka z danymi firmy.
// Treść każdego dokumentu powstaje w buildRental…/buildService… i składa się z tych samych klocków.
import { getCompanyProfile } from '../features/settings/companyProfile.js';
import { compactLines, formatClientDocumentNipNumber, formatDocumentAddressLines, formatRentalVatRate, getRentalAgreementColumnValue, isRentalFreeType } from '../features/rentals/rentalAgreement.js';
import { formatRentalItemStatus, getLocalIsoDate } from '../features/rentals/rentalHelpers.jsx';
import { buildRentalFinancialTotalsFromRental, formatPolishMoneyAmount, getRentalBaseItems } from '../features/rentals/rentalMoney.js';
import { getDocumentSettings } from './documentSettings.js';
import { EQUIPMENT_COLUMN_OPTIONS, getPrintDocumentKind, getPrintDocumentSettings, normalizePrintDocumentConfig } from './printDocumentSettings.js';
import { escapeHtml, normalizeFileNamePart } from '../shared/exportTable.js';

let currentOperatorName = '';
export function setDocumentOperatorName(name) {
  currentOperatorName = String(name ?? '').trim();
}
export function getDocumentOperatorName() {
  return currentOperatorName;
}

const esc = (value) => escapeHtml(String(value ?? ''));
const dash = (value) => {
  const text = String(value ?? '').trim();
  return text || '—';
};
const money = (value) => {
  const number = Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(number) ? `${formatPolishMoneyAmount(Math.max(0, number)) || '0,00'} zł` : '—';
};
// Daty zawsze jako dd.mm.rrrr (standard programu).
const formatAgreementDate = (value) => {
  const text = String(value ?? '').slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : String(value ?? '');
};
const linesHtml = (text) => compactLines(String(text ?? '').split('\n')).map(esc).join('<br>');

// ——— Czcionka: ta sama Inter co w programie (pliki dołączone do aplikacji). ———
function collectInterFontFaceCss() {
  if (typeof document === 'undefined') return '';
  const rules = [];
  for (const sheet of Array.from(document.styleSheets ?? [])) {
    let cssRules;
    try { cssRules = sheet.cssRules; } catch { continue; }
    const base = sheet.href || document.baseURI;
    for (const rule of Array.from(cssRules ?? [])) {
      if (rule.type !== 5 || !/inter/i.test(rule.style?.getPropertyValue('font-family') ?? '')) continue;
      rules.push(rule.cssText.replace(/url\((['"]?)([^'")]+)\1\)/g, (match, quote, url) => {
        try { return `url("${new URL(url, base).href}")`; } catch { return match; }
      }));
    }
  }
  return rules.join('\n');
}

export function formatCompanyNip(value) {
  const text = String(value ?? '').trim();
  return text ? formatClientDocumentNipNumber(text) : '';
}

function companyBlock(company) {
  const name = company.legalName || company.name || 'Nazwa firmy';
  const address = formatDocumentAddressLines(company);
  return {
    name,
    lines: compactLines([
      address.join(', '),
      company.nip ? `NIP ${formatCompanyNip(company.nip)}` : '',
      compactLines([company.phone ? `tel. ${company.phone}` : '', company.email]).join(' · ')
    ])
  };
}

function clientBlock(client = {}, fallbackName = '') {
  const lines = [];
  const address = formatDocumentAddressLines(client);
  if (address.length) lines.push(address.join(', '));
  const nip = String(client.nip ?? '').trim();
  if (nip) lines.push(`NIP ${formatClientDocumentNipNumber(nip)}`);
  const contactPerson = client.contact_person || client.contact_name || '';
  const contact = compactLines([contactPerson, client.phone ? `tel. ${client.phone}` : '', client.email]).join(' · ');
  if (contact) lines.push(contact);
  return { name: client.name || fallbackName || '—', lines };
}

function documentCss(accent) {
  return `
${collectInterFontFaceCss()}
/* Margines strony 0: przeglądarka nie dokleja wtedy własnego nagłówka i stopki (nazwa pliku, data, adres). */
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #fff; }
body { font-family: "Inter Variable", Inter, "Segoe UI", Arial, sans-serif; color: #111827; font-size: 9pt; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.doc { --accent: ${accent}; --tint: color-mix(in srgb, var(--accent) 8%, #fff); --line: #d6dbe4; }
html, body { height: auto; }
body { padding: 0; }
.doc { padding: 14mm 15mm 22mm; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.hd { display: flex; justify-content: space-between; align-items: flex-start; gap: 8mm; padding-bottom: 4mm; border-bottom: 0.7mm solid var(--accent); }
.co { min-width: 0; }
.co img { display: block; max-height: 15mm; max-width: 62mm; object-fit: contain; margin-bottom: 2mm; }
.co .name { font-size: 13pt; font-weight: 700; color: var(--accent); letter-spacing: -0.01em; }
.co .line { color: #5b6474; font-size: 7.5pt; }
.dt { text-align: right; flex-shrink: 0; }
.dt .kind { font-size: 7pt; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; color: #5b6474; }
.dt .no { font-size: 14pt; font-weight: 700; line-height: 1.2; margin-top: .6mm; }
.dt .date { font-size: 8.5pt; color: var(--accent); font-weight: 600; margin-top: .6mm; }
.facts { display: flex; margin-top: 4.5mm; border: 1px solid var(--line); border-radius: 1.6mm; overflow: hidden; }
.facts div { flex: 1 1 auto; padding: 2mm 3mm; border-right: 1px solid var(--line); min-width: 0; }
.facts div:last-child { border-right: 0; }
.lbl, .facts small, .party small { display: block; font-size: 6.5pt; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; color: #5b6474; }
.facts b { font-size: 9pt; font-weight: 600; white-space: nowrap; }
.intro { margin: 3.5mm 0 0; }
.parties { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; margin-top: 3.5mm; }
.party { border: 1px solid var(--line); border-radius: 1.6mm; padding: 2.4mm 3.2mm; break-inside: avoid; }
.party b { display: block; font-size: 10pt; margin: .8mm 0 .4mm; }
.party span { display: block; color: #374151; }
.sec { margin-top: 4mm; }
.sec > h2 { margin: 0 0 1.6mm; font-size: 7pt; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--accent); }
table.it { width: 100%; border-collapse: collapse; font-size: 8.5pt; }
table.it th { background: var(--tint); color: var(--accent); text-align: left; font-weight: 600; padding: 1.5mm 2.2mm; font-size: 7pt; text-transform: uppercase; letter-spacing: .05em; }
table.it td { padding: 1.4mm 2.2mm; border-bottom: 1px solid #e5e8ee; vertical-align: top; overflow-wrap: anywhere; }
table.it tr { break-inside: avoid; }
table.it .r { text-align: right; white-space: nowrap; }
table.it .empty { color: #6b7280; }
.sum { display: flex; justify-content: flex-end; margin-top: 2mm; break-inside: avoid; }
.sum table { min-width: 42%; border-collapse: collapse; font-size: 8.5pt; }
.sum td { padding: 1.2mm 2.5mm; }
.sum td:last-child { text-align: right; white-space: nowrap; }
.sum tr.total td { background: var(--tint); color: var(--accent); font-weight: 700; font-size: 9.5pt; }
.box { border: 1px solid var(--line); border-radius: 1.6mm; padding: 2mm 3mm; color: #1f2937; white-space: pre-wrap; break-inside: avoid; }
.kv { display: grid; grid-template-columns: repeat(2, 1fr); gap: 1.5mm 6mm; }
.kv div { display: flex; gap: 2mm; }
.kv span { color: #5b6474; min-width: 28mm; }
ol.terms { margin: 0; padding-left: 5mm; color: #374151; font-size: 8pt; }
ol.terms li { margin-bottom: 1mm; break-inside: avoid; }
.sig { display: grid; grid-template-columns: 1fr 1fr; gap: 16mm; margin-top: 10mm; break-inside: avoid; }
.sig div { padding-top: 12mm; }
.sig div span { display: block; border-top: 1px solid #9aa3b2; padding-top: 1.5mm; text-align: center; font-size: 7.5pt; color: #5b6474; }
.ft { display: flex; justify-content: space-between; gap: 6mm; padding-top: 2.4mm; border-top: 1px solid #e2e5ea; font-size: 7pt; color: #8a93a3; }
@media screen { body { position: relative; min-height: 297mm; } .ft { position: absolute; left: 15mm; right: 15mm; bottom: 8mm; } }
@media print { .ft { position: fixed; left: 15mm; right: 15mm; bottom: 8mm; } }
.ft div:last-child { text-align: right; }
`;
}

function renderSection(section) {
  if (section.type === 'table' && section.hidePrefix) {
    const columns = section.columns.filter((column) => !section.hidden?.[`${section.hidePrefix}.${column.key}`]);
    if (!columns.length) return '';
    section = { ...section, columns };
  }
  const title = section.title ? `<h2>${esc(section.title)}</h2>` : '';
  if (section.type === 'table') {
    const head = section.columns.map((column) => `<th${column.align === 'right' ? ' class="r"' : ''}>${esc(column.label)}</th>`).join('');
    const body = section.rows.length
      ? section.rows.map((row) => `<tr>${section.columns.map((column) => `<td${column.align === 'right' ? ' class="r"' : ''}>${esc(dash(row[column.key]))}</td>`).join('')}</tr>`).join('')
      : `<tr><td class="empty" colspan="${section.columns.length}">${esc(section.emptyText || 'Brak pozycji.')}</td></tr>`;
    const sum = section.summary?.length
      ? `<div class="sum"><table>${section.summary.map((row) => `<tr${row.total ? ' class="total"' : ''}><td>${esc(row.label)}</td><td>${esc(row.value)}</td></tr>`).join('')}</table></div>`
      : '';
    return `<section class="sec">${title}<table class="it"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${sum}</section>`;
  }
  if (section.type === 'summary') {
    return `<section class="sec">${title}<div class="sum"><table>${section.rows.map((row) => `<tr${row.total ? ' class="total"' : ''}><td>${esc(row.label)}</td><td>${esc(row.value)}</td></tr>`).join('')}</table></div></section>`;
  }
  if (section.type === 'kv') {
    return `<section class="sec">${title}<div class="box kv">${section.rows.map(([label, value]) => `<div><span>${esc(label)}</span><b>${esc(dash(value))}</b></div>`).join('')}</div></section>`;
  }
  if (section.type === 'terms') {
    if (!section.items.length) return '';
    return `<section class="sec">${title}<ol class="terms">${section.items.map((item) => `<li>${esc(item)}</li>`).join('')}</ol></section>`;
  }
  const text = String(section.text ?? '').trim();
  if (!text && section.hideEmpty) return '';
  return `<section class="sec">${title}<div class="box">${esc(text || '—')}</div></section>`;
}

export function renderPrintDocumentHtml(doc, { config, look, company = getCompanyProfile(), title = '' } = {}) {
  const accent = look?.accent || '#1e3a8a';
  const head = companyBlock(company);
  const logo = company.showLogoOnDocuments !== false && String(company.logoDataUrl ?? '').trim()
    ? `<img src="${esc(company.logoDataUrl)}" alt="">`
    : '';
  const headerExtra = compactLines(String(company.documentHeader ?? '').split('\n'));
  const hidden = config.hidden ?? {};
  const facts = (doc.facts ?? []).filter((fact) => fact && !hidden[`fact.${fact.key}`] && String(fact.value ?? '').trim());
  const partyList = doc.parties
    ? [[config.leftParty, doc.parties.left, 'party.left'], [config.rightParty, doc.parties.right, 'party.right']].filter(([, , key]) => !hidden[key])
    : [];
  const parties = partyList.length
    ? `<div class="parties">${partyList.map(([label, party]) => `<div class="party"><small>${esc(label)}</small><b>${esc(party.name)}</b>${party.lines.map((line) => `<span>${esc(line)}</span>`).join('')}</div>`).join('')}</div>`
    : '';
  const intro = [doc.introSentence, config.extraText].filter((text) => String(text ?? '').trim()).map((text) => `<p class="intro">${linesHtml(text)}</p>`).join('');
  const footerLeft = compactLines([
    compactLines([head.name, company.nip ? `NIP ${formatCompanyNip(company.nip)}` : '', company.website]).join(' · '),
    look?.showBankAccount !== false && company.bankAccount ? `Konto: ${company.bankAccount}` : ''
  ]);
  const footerRight = compactLines(String(company.documentFooter ?? '').split('\n'));
  // Ukryty podpis zostawia puste miejsce, żeby drugi podpis nie zmieniał strony.
  const signatures = hidden['sig.left'] && hidden['sig.right']
    ? ''
    : `<div class="sig"><div>${hidden['sig.left'] ? '' : `<span>${esc(config.signatureLeft)}</span>`}</div><div>${hidden['sig.right'] ? '' : `<span>${esc(config.signatureRight)}</span>`}</div></div>`;
  const docTitle = title || `${config.title} ${doc.number ?? ''}`.trim();

  return `<!DOCTYPE html><html lang="pl"><head><meta charset="utf-8"><title>${esc(docTitle)}</title><style>${documentCss(accent)}</style></head><body><div class="doc">
<header class="hd"><div class="co">${logo}<div class="name">${esc(head.name)}</div>${[...head.lines, ...headerExtra].map((line) => `<div class="line">${esc(line)}</div>`).join('')}</div>
<div class="dt"><div class="kind">${esc(config.title)}</div><div class="no">${esc(dash(doc.number))}</div><div class="date">${esc(doc.date || '')}</div></div></header>
${facts.length ? `<div class="facts">${facts.map((fact) => `<div><small>${esc(fact.label)}</small><b>${esc(fact.value)}</b></div>`).join('')}</div>` : ''}
${intro}
${parties}
${(doc.sections ?? []).map(renderSection).join('\n')}
${signatures}
<footer class="ft"><div>${footerLeft.map(esc).join('<br>')}</div><div>${footerRight.map(esc).join('<br>')}</div></footer>
</div></body></html>`;
}

// ——— Wypożyczenia ———

function equipmentColumns(config, { withPrice = true, conditionLabel = 'Stan' } = {}) {
  return EQUIPMENT_COLUMN_OPTIONS
    .filter((option) => config.columns?.[option.key])
    .filter((option) => withPrice || option.key !== 'priceDay')
    .map((option) => ({
      key: option.key,
      label: option.key === 'condition' ? conditionLabel : option.label,
      align: ['quantity', 'priceDay'].includes(option.key) ? 'right' : 'left'
    }));
}

function equipmentRow(item, index, { condition = '' } = {}) {
  const row = {};
  EQUIPMENT_COLUMN_OPTIONS.forEach(({ key }) => {
    if (key === 'condition') row[key] = condition;
    else if (key === 'lp') row[key] = String(index + 1);
    else row[key] = getRentalAgreementColumnValue(key, item, index);
  });
  return row;
}

function daysBetween(fromIso, toIso) {
  const from = String(fromIso ?? '').slice(0, 10);
  const to = String(toIso ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return null;
  const diff = Math.round((Date.parse(`${to}T12:00:00`) - Date.parse(`${from}T12:00:00`)) / 86400000);
  return diff >= 0 ? diff : null;
}

function returnNumberFor(rental) {
  const number = String(rental?.rental_number ?? '').trim();
  if (!number) return '—';
  const settings = getDocumentSettings();
  const returnPrefix = settings.numbering?.returns?.prefix || 'ZW';
  const parts = number.split('/');
  if (parts.length > 1) return [returnPrefix, ...parts.slice(1)].join('/');
  return `${returnPrefix}/${number}`;
}

export function buildRentalPrintDocument(kindId, rental, config) {
  const client = rental?.clients ?? {};
  const company = getCompanyProfile();
  const items = getRentalBaseItems(rental);
  const totals = buildRentalFinancialTotalsFromRental(rental);
  const isFree = isRentalFreeType(rental?.rental_type);
  const start = formatAgreementDate(rental?.start_date);
  const planned = formatAgreementDate(rental?.planned_return_date);
  const days = daysBetween(rental?.start_date, rental?.planned_return_date);
  const operator = getDocumentOperatorName();
  const notes = String(rental?.notes ?? '').trim();
  const parties = { left: companyBlock(company), right: clientBlock(client) };
  const sections = [];

  if (kindId === 'rentalAgreement') {
    if (config.sections.equipment) {
      sections.push({ type: 'table', title: 'Sprzęt', columns: equipmentColumns(config, { withPrice: !isFree, conditionLabel: 'Stan przy wydaniu' }), rows: items.map((item, index) => equipmentRow(item, index, { condition: item.condition_out })), emptyText: 'Brak pozycji sprzętu.' });
    }
    if (config.sections.costs) {
      sections.push(isFree
        ? { type: 'text', title: 'Rozliczenie', text: 'Wypożyczenie bezpłatne.' }
        : { type: 'summary', title: 'Podsumowanie kosztów', rows: [
          { label: 'Razem netto', value: money(totals.totalNet) },
          { label: `VAT ${formatRentalVatRate(totals.vatRate)}`, value: money(totals.vatAmount) },
          { label: 'Razem brutto', value: money(totals.totalGross), total: true },
          ...(totals.deposit > 0 ? [{ label: 'Kaucja', value: money(totals.deposit) }] : [])
        ] });
    }
    if (config.sections.terms) sections.push({ type: 'terms', title: 'Warunki umowy', items: config.terms });
    if (config.sections.notes && notes) sections.push({ type: 'text', title: 'Uwagi', text: notes });
    const city = String(company.documentCity ?? '').trim();
    return {
      number: rental?.rental_number || '—',
      date: start || formatAgreementDate(getLocalIsoDate()),
      facts: [
        { key: 'start', label: 'Wydanie', value: start },
        { key: 'planned', label: 'Planowany zwrot', value: planned },
        { key: 'days', label: 'Liczba dni', value: days === null ? '' : String(days || 1) },
        { key: 'deposit', label: isFree ? 'Rozliczenie' : 'Kaucja', value: isFree ? 'Bezpłatne' : (totals.deposit > 0 ? money(totals.deposit) : 'Brak') }
      ],
      introSentence: config.sections.intro ? `Umowa zawarta${city ? ` w ${city}` : ''} dnia ${start || formatAgreementDate(getLocalIsoDate())} pomiędzy stronami:` : '',
      parties,
      sections
    };
  }

  if (kindId === 'issueProtocol') {
    if (config.sections.equipment) {
      sections.push({ type: 'table', title: 'Wydany sprzęt', columns: equipmentColumns(config, { withPrice: !isFree, conditionLabel: 'Stan przy wydaniu' }), rows: items.map((item, index) => equipmentRow(item, index, { condition: item.condition_out || 'Sprawny' })), emptyText: 'Brak pozycji sprzętu.' });
    }
    if (config.sections.terms) sections.push({ type: 'terms', title: 'Oświadczenia', items: config.terms });
    if (config.sections.notes && notes) sections.push({ type: 'text', title: 'Uwagi', text: notes });
    return {
      number: rental?.rental_number || '—',
      date: start || formatAgreementDate(getLocalIsoDate()),
      facts: [
        { key: 'agreement', label: 'Do umowy', value: rental?.rental_number || '' },
        { key: 'start', label: 'Data wydania', value: start },
        { key: 'planned', label: 'Planowany zwrot', value: planned },
        { key: 'operator', label: 'Wydał', value: operator }
      ],
      parties,
      sections
    };
  }

  // Protokół zwrotu
  const returned = items.filter((item) => item.status && item.status !== 'issued');
  const remaining = items.filter((item) => item.status === 'issued');
  const returnIso = rental?.actual_return_date || returned.map((item) => String(item.returned_at ?? '').slice(0, 10)).filter(Boolean).sort().pop() || getLocalIsoDate();
  const returnDate = formatAgreementDate(returnIso);
  const lateDays = daysBetween(rental?.planned_return_date, returnIso);
  if (config.sections.equipment) {
    sections.push({
      type: 'table',
      title: 'Zwrócony sprzęt',
      columns: equipmentColumns(config, { withPrice: !isFree, conditionLabel: 'Stan przy zwrocie' }),
      rows: returned.map((item, index) => ({
        ...equipmentRow(item, index, { condition: item.condition_in || formatRentalItemStatus(item.status) }),
        notes: compactLines([item.damage_notes, item.settlement_notes]).join('; ')
      })),
      emptyText: 'Nie zarejestrowano jeszcze zwrotu żadnej pozycji.'
    });
  }
  if (config.sections.remaining && remaining.length) {
    sections.push({
      type: 'table',
      title: 'Sprzęt pozostający u klienta',
      hidePrefix: 'remaining',
      hidden: config.hidden,
      columns: [{ key: 'lp', label: 'Lp.' }, { key: 'name', label: 'Nazwa' }, { key: 'serial', label: 'Nr seryjny' }, { key: 'planned', label: 'Termin zwrotu' }],
      rows: remaining.map((item, index) => ({ lp: String(index + 1), name: getRentalAgreementColumnValue('name', item, index), serial: getRentalAgreementColumnValue('serial', item, index), planned: formatAgreementDate(item.planned_return_date || rental?.planned_return_date) }))
    });
  }
  if (config.sections.terms) sections.push({ type: 'terms', title: 'Oświadczenia', items: config.terms });
  if (config.sections.notes && notes) sections.push({ type: 'text', title: 'Uwagi', text: notes });
  return {
    number: returnNumberFor(rental),
    date: returnDate,
    facts: [
      { key: 'agreement', label: 'Do umowy', value: rental?.rental_number || '' },
      { key: 'returnDate', label: 'Data zwrotu', value: returnDate },
      { key: 'late', label: 'Po terminie', value: lateDays === null ? '' : (lateDays > 0 ? `${lateDays} dni` : 'Nie') },
      { key: 'operator', label: 'Przyjął', value: operator },
      { key: 'scope', label: 'Zwrot', value: remaining.length ? `Częściowy (${returned.length} z ${items.length})` : 'Całość' }
    ],
    parties: { left: companyBlock(company), right: clientBlock(client) },
    sections
  };
}

// ——— Serwis ———

function serviceDeviceRows(order) {
  const equipment = order?.equipment ?? {};
  return {
    name: order?.customer_device_name || order?.equipment_name || equipment.name || '',
    brandModel: compactLines([order?.customer_device_brand || equipment.brand, order?.customer_device_model || equipment.model]).join(' / '),
    serial: order?.customer_device_serial || equipment.serial || '',
    code: order?.customer_device_code || equipment.barcode || equipment.inventory_number || '',
    accessories: order?.intake_accessories || ''
  };
}

function estimateRows(order) {
  const items = Array.isArray(order?.estimate_items) ? order.estimate_items.filter((item) => String(item?.name ?? '').trim() || Number(item?.amount)) : [];
  if (items.length) return items.map((item, index) => ({ lp: String(index + 1), name: item.name || 'Pozycja', amount: money(item.amount) }));
  const legacy = [
    ['Robocizna', order?.labor_cost],
    ['Części', order?.parts_cost],
    ['Serwis zewnętrzny', order?.external_cost],
    ['Inne', order?.other_cost]
  ].filter(([, amount]) => Number(amount) > 0);
  return legacy.map(([name, amount], index) => ({ lp: String(index + 1), name, amount: money(amount) }));
}

export function serviceDocumentNumber(kindId, order) {
  const number = String(order?.service_number ?? '').trim() || '—';
  if (kindId !== 'serviceEstimate' || number === '—') return number;
  const prefix = getDocumentSettings().numbering?.estimates?.prefix || 'KOS';
  const parts = number.split('/');
  return parts.length > 1 ? [prefix, ...parts.slice(1)].join('/') : `${prefix}/${number}`;
}

export function buildServicePrintDocument(kindId, order, config, client = null) {
  const company = getCompanyProfile();
  const resolvedClient = client ?? order?.clients ?? { name: order?.client_name };
  const device = serviceDeviceRows(order);
  const operator = getDocumentOperatorName();
  const accepted = formatAgreementDate(order?.accepted_date);
  const planned = formatAgreementDate(order?.planned_date);
  const parties = { left: companyBlock(company), right: clientBlock(resolvedClient, order?.client_name) };
  const deviceColumns = [
    { key: 'name', label: 'Urządzenie' },
    { key: 'brandModel', label: 'Marka / model' },
    { key: 'serial', label: 'Nr seryjny' },
    ...(kindId === 'serviceIntake' ? [{ key: 'accessories', label: 'Akcesoria' }] : [])
  ];
  const sections = [];
  const total = Number(order?.total_cost) || 0;
  const costRows = estimateRows(order);

  if (config.sections.device) sections.push({ type: 'table', title: 'Urządzenie', hidePrefix: 'device', hidden: config.hidden, columns: deviceColumns, rows: [device] });

  if (kindId === 'serviceIntake') {
    if (config.sections.fault) sections.push({ type: 'text', title: 'Zgłoszona usterka', text: order?.fault_description });
    if (config.sections.condition) {
      sections.push({ type: 'text', title: 'Stan przy przyjęciu', text: compactLines([order?.intake_condition ? `Stan ogólny: ${order.intake_condition}` : '', order?.intake_visual_notes]).join('\n') });
    }
    if (config.sections.terms) sections.push({ type: 'terms', title: 'Warunki przyjęcia', items: config.terms });
    if (config.sections.notes) sections.push({ type: 'text', title: 'Uwagi', text: order?.notes, hideEmpty: true });
    return {
      number: serviceDocumentNumber(kindId, order),
      date: accepted || formatAgreementDate(getLocalIsoDate()),
      facts: [
        { key: 'operator', label: 'Przyjął', value: operator },
        { key: 'accepted', label: 'Data przyjęcia', value: accepted },
        { key: 'planned', label: 'Planowany termin', value: planned },
        { key: 'claimType', label: 'Typ zgłoszenia', value: order?.claim_type || '' }
      ],
      parties,
      sections
    };
  }

  if (kindId === 'serviceRelease') {
    const released = formatAgreementDate(order?.completed_date) || formatAgreementDate(getLocalIsoDate());
    if (config.sections.fault) sections.push({ type: 'text', title: 'Zgłoszona usterka', text: order?.fault_description });
    if (config.sections.diagnosis) sections.push({ type: 'text', title: 'Diagnoza', text: order?.diagnosis, hideEmpty: true });
    if (config.sections.work) {
      sections.push({ type: 'text', title: 'Wykonane prace', text: order?.work_performed });
      if (String(order?.parts_materials ?? '').trim()) sections.push({ type: 'text', title: 'Użyte części i materiały', text: order.parts_materials });
    }
    if (config.sections.costs && (costRows.length || total > 0)) {
      sections.push({ type: 'table', title: 'Koszt naprawy', hidePrefix: 'cost', hidden: config.hidden, columns: [{ key: 'lp', label: 'Lp.' }, { key: 'name', label: 'Pozycja' }, { key: 'amount', label: 'Kwota', align: 'right' }], rows: costRows, emptyText: 'Bez rozbicia na pozycje.', summary: [{ label: 'Do zapłaty', value: money(total), total: true }] });
    }
    if (config.sections.terms) sections.push({ type: 'terms', title: 'Oświadczenia', items: config.terms });
    if (config.sections.notes) sections.push({ type: 'text', title: 'Uwagi', text: order?.notes, hideEmpty: true });
    return {
      number: serviceDocumentNumber(kindId, order),
      date: released,
      facts: [
        { key: 'operator', label: 'Wydał', value: operator },
        { key: 'accepted', label: 'Przyjęto', value: accepted },
        { key: 'released', label: 'Wydano', value: released },
        { key: 'toPay', label: 'Do zapłaty', value: total > 0 ? money(total) : (order?.claim_type === 'Gwarancyjna' ? 'Gwarancja' : '0,00 zł') }
      ],
      parties,
      sections
    };
  }

  // Kosztorys
  if (config.sections.diagnosis) sections.push({ type: 'text', title: 'Diagnoza', text: order?.diagnosis || order?.fault_description });
  sections.push({ type: 'table', title: 'Pozycje kosztorysu', hidePrefix: 'cost', hidden: config.hidden, columns: [{ key: 'lp', label: 'Lp.' }, { key: 'name', label: 'Pozycja' }, { key: 'amount', label: 'Kwota', align: 'right' }], rows: costRows, emptyText: 'Kosztorys nie ma jeszcze pozycji.', summary: [{ label: 'Razem', value: money(total), total: true }] });
  if (config.sections.terms) sections.push({ type: 'terms', title: 'Warunki kosztorysu', items: config.terms });
  const today = formatAgreementDate(getLocalIsoDate());
  return {
    number: serviceDocumentNumber(kindId, order),
    date: today,
    facts: [
      { key: 'order', label: 'Zlecenie', value: order?.service_number || '' },
      { key: 'operator', label: 'Sporządził', value: operator },
      { key: 'status', label: 'Status', value: order?.estimate_status || '' },
      { key: 'total', label: 'Razem', value: money(total) }
    ],
    parties,
    sections
  };
}

// ——— Wejście dla całego programu ———

export const SERVICE_PRINT_KIND_BY_TYPE = { acceptance: 'serviceIntake', release: 'serviceRelease', estimate: 'serviceEstimate' };

export function buildPrintDocumentHtml(kindId, record, { client = null, settings = getPrintDocumentSettings(), company = getCompanyProfile() } = {}) {
  const kind = getPrintDocumentKind(kindId);
  const config = normalizePrintDocumentConfig(kind.id, settings?.docs?.[kind.id]);
  const doc = kind.group === 'Serwis'
    ? buildServicePrintDocument(kind.id, record, config, client)
    : buildRentalPrintDocument(kind.id, record, config);
  // Tytuł strony = nazwa pliku przy „Zapisz jako PDF”.
  const title = buildPrintDocumentFileName(kind.id, record).replace(/\.pdf$/i, '');
  return renderPrintDocumentHtml(doc, { config, look: settings?.look, company, title });
}

export function buildPrintDocumentFileName(kindId, record) {
  const kind = getPrintDocumentKind(kindId);
  const number = kind.group === 'Serwis'
    ? serviceDocumentNumber(kind.id, record)
    : (kind.id === 'returnProtocol' ? returnNumberFor(record) : record?.rental_number);
  return `${normalizeFileNamePart(kind.label)}_${normalizeFileNamePart(number || 'dokument')}.pdf`;
}

// Przykładowe dane do podglądu w Ustawieniach (zmyślone).
export function getSamplePrintRecord(kindId) {
  const kind = getPrintDocumentKind(kindId);
  const client = { name: 'Budmax Sp. z o.o.', type: 'Firma', nip: '7821112233', street: 'Polna', building_number: '8', postal_code: '60-100', city: 'Poznań', contact_person: 'Jan Kowalski', phone: '601 222 333', email: 'biuro@budmax.pl' };
  if (kind.group === 'Serwis') {
    return {
      service_number: 'SER/2026/12/01', clients: client, accepted_date: '2026-12-08', planned_date: '2026-12-12', completed_date: '2026-12-11', claim_type: 'Pogwarancyjna',
      customer_device_name: 'Wiertarka udarowa SDS', customer_device_brand: 'Makita', customer_device_model: 'HR2470', customer_device_serial: 'WD-55120', intake_accessories: 'Walizka, 2 wiertła',
      intake_condition: 'Dobry', intake_visual_notes: 'Rysy na obudowie.', fault_description: 'Nie załącza się udar, iskrzenie przy szczotkach.', diagnosis: 'Zużyte szczotki i przełącznik trybu.',
      work_performed: 'Wymiana szczotek węglowych i przełącznika, czyszczenie, test pod obciążeniem.', estimate_items: [{ name: 'Szczotki węglowe', amount: 45 }, { name: 'Przełącznik trybu', amount: 80 }, { name: 'Robocizna', amount: 120 }],
      total_cost: 245, estimate_status: 'Wysłany do klienta', notes: ''
    };
  }
  const item = (id, name, brand, model, serial, price, status, extra = {}) => ({ id, equipment_id: id, item_type: 'equipment', name_snapshot: name, brand_snapshot: brand, model_snapshot: model, serial_snapshot: serial, price_day: price, status, ...extra });
  const returnedState = kind.id === 'returnProtocol';
  return {
    rental_number: 'WYP/001/08/12/2026', clients: client, client_id: 'x', start_date: '2026-12-08', planned_return_date: '2026-12-15', actual_return_date: returnedState ? '2026-12-15' : null,
    rental_type: 'Płatne', vat_rate: '23', total_deposit: 500, notes: '',
    rental_items: [
      item('a', 'Młot wyburzeniowy', 'Bosch', 'GSH 27', 'HM30-8812', 60, returnedState ? 'returned' : 'issued', { condition_in: returnedState ? 'Sprawny' : '' }),
      item('b', 'Agregat prądotwórczy 5 kW', 'Honda', 'EG5500', 'AG5-1044', 80, returnedState ? 'returned' : 'issued', { condition_in: returnedState ? 'Brudny' : '', damage_notes: returnedState ? 'Do mycia' : '' })
    ]
  };
}
