
import { formatRentalItemStatus, getRentalItemBrand, getRentalItemModel } from './rentalHelpers.jsx';
import { formatPolishMoneyAmount, getRentalBaseItems, parseRentalMoneyInput } from './rentalMoney.js';
import { onlyDigits } from '../../shared/validation.js';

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

export function canCreateRentalAgreement(rental) {
  return Boolean(rental?.client_id && getRentalBaseItems(rental).length);
}

