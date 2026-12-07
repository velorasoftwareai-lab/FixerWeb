import { isEquipmentSet, sameEquipmentKey } from '../equipment/equipmentHelpers.jsx';
import { isRentalFreeType, normalizeRentalVatRate } from './rentalAgreement.js';

export function getRentalItemEquipmentId(item) {
  return item?.equipment_id ?? item?.id ?? '';
}

export function getRentalBaseItems(rental) {
  return (rental?.rental_items ?? []).filter((item) => item.item_type !== 'set_component');
}

export function parseRentalMoneyInput(value) {
  const raw = String(value ?? '').trim().replace(/\s/g, '').replace(',', '.');
  if (!raw) return null;
  const number = Number(raw);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function formatPolishMoneyAmount(number) {
  if (!Number.isFinite(number) || number < 0) return '';
  const fixed = number.toFixed(2).replace('.', ',');
  const [whole, fraction = '00'] = fixed.split(',');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')},${fraction}`;
}

export function formatRentalMoneyInputDisplay(value, currency = 'zł') {
  const parsed = parseRentalMoneyInput(value);
  if (parsed == null) return '';
  const amount = formatPolishMoneyAmount(parsed);
  return currency ? `${amount} ${currency}` : amount;
}

export function sumRentalItemPrices(equipmentIds, itemPrices = {}) {
  return (Array.isArray(equipmentIds) ? equipmentIds : []).reduce(
    (sum, id) => sum + (parseRentalMoneyInput(itemPrices[id]) ?? 0),
    0
  );
}

export function roundRentalMoney(amount) {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100) / 100;
}

export function getRentalVatPercent(vatRate) {
  const normalized = normalizeRentalVatRate(vatRate);
  if (normalized === 'zw' || normalized === '0') return 0;
  const rate = Number(normalized);
  return Number.isFinite(rate) && rate >= 0 ? rate : 0;
}

export function computeRentalFinancialTotals({
  equipmentIds = [],
  itemPrices = {},
  vatRate = '23',
  rentalType = 'Płatne',
  deposit = null
} = {}) {
  const isFree = isRentalFreeType(rentalType);
  const paymentType = isFree ? 'Bezpłatne' : 'Płatne';
  const normalizedVatRate = normalizeRentalVatRate(vatRate);

  if (isFree) {
    return {
      paymentType,
      totalNet: 0,
      vatRate: normalizedVatRate,
      vatAmount: 0,
      totalGross: 0,
      deposit: roundRentalMoney(parseRentalMoneyInput(deposit) ?? 0)
    };
  }

  const totalNet = roundRentalMoney(sumRentalItemPrices(equipmentIds, itemPrices));
  const vatAmount = roundRentalMoney(totalNet * getRentalVatPercent(normalizedVatRate) / 100);
  const totalGross = roundRentalMoney(totalNet + vatAmount);

  return {
    paymentType,
    totalNet,
    vatRate: normalizedVatRate,
    vatAmount,
    totalGross,
    deposit: roundRentalMoney(parseRentalMoneyInput(deposit) ?? 0)
  };
}

export function buildRentalFinancialTotalsFromRental(rental) {
  const items = getRentalBaseItems(rental);
  const equipmentIds = [];
  const itemPrices = {};
  items.forEach((item) => {
    const equipmentId = getRentalItemEquipmentId(item);
    if (!equipmentId) return;
    equipmentIds.push(equipmentId);
    const draft = normalizeRentalItemPriceDraft(item.price_day);
    if (draft) itemPrices[equipmentId] = draft;
  });
  return computeRentalFinancialTotals({
    equipmentIds,
    itemPrices,
    vatRate: rental?.vat_rate,
    rentalType: rental?.rental_type,
    deposit: rental?.total_deposit
  });
}

export function formatRentalMoneyDisplay(number, currency = 'zł') {
  if (!Number.isFinite(number) || number < 0) return '';
  const amount = formatPolishMoneyAmount(number);
  return currency ? `${amount} ${currency}` : amount;
}

export function formatRentalTermsMoney(number, currency = 'zł') {
  return formatRentalMoneyDisplay(roundRentalMoney(number), currency);
}

export function normalizeRentalItemPriceDraft(value) {
  const parsed = parseRentalMoneyInput(value);
  return parsed == null ? '' : formatPolishMoneyAmount(parsed);
}

export function buildInitialRentalItemPrices(rental) {
  const map = {};
  getRentalBaseItems(rental).forEach((item) => {
    const equipmentId = getRentalItemEquipmentId(item);
    if (!equipmentId) return;
    const draft = normalizeRentalItemPriceDraft(item.price_day);
    if (draft) map[equipmentId] = draft;
  });
  return map;
}

export function getEquipmentDefaultRentalPrice(equipment) {
  return normalizeRentalItemPriceDraft(equipment?.price_day);
}

export function buildRentalItemsFromEquipmentSelection(selectedEquipment, equipmentRows, itemPrices = {}) {
  const rows = [];
  selectedEquipment.forEach((item) => {
    const isSet = isEquipmentSet(item);
    const itemPrice = itemPrices[item.id];
    rows.push({
      equipment_id: item.id,
      parent_set_equipment_id: null,
      item_type: isSet ? 'set' : 'single',
      name_snapshot: item.name ?? '',
      serial_snapshot: item.serial ?? '',
      inventory_number_snapshot: item.inventory_number ?? '',
      barcode_snapshot: item.barcode ?? '',
      status: 'issued',
      price_day: itemPrice ?? item.price_day ?? '',
      price_week: item.price_week ?? '',
      deposit: item.deposit ?? '',
      condition_out: item.condition ?? ''
    });

    if (!isSet) return;
    (item.set_items ?? []).forEach((setItem) => {
      const component = equipmentRows.find((row) => sameEquipmentKey(row, setItem)) ?? setItem;
      const componentId = component.id ?? setItem.id ?? null;
      if (!componentId) return;
      rows.push({
        equipment_id: componentId,
        parent_set_equipment_id: item.id,
        item_type: 'set_component',
        name_snapshot: component.name ?? '',
        serial_snapshot: component.serial ?? '',
        inventory_number_snapshot: component.inventory_number ?? '',
        barcode_snapshot: component.barcode ?? '',
        status: 'issued',
        price_day: '',
        price_week: '',
        deposit: '',
        condition_out: component.condition ?? ''
      });
    });
  });
  return rows;
}

export function buildManualRentalItems(manualItems = [], itemPrices = {}) {
  return manualItems.map((item) => ({
    equipment_id: null,
    parent_set_equipment_id: null,
    item_type: 'single',
    name_snapshot: String(item.name_snapshot ?? item.name ?? '').trim(),
    serial_snapshot: item.serial_snapshot ?? item.serial ?? '',
    inventory_number_snapshot: item.inventory_number_snapshot ?? '',
    barcode_snapshot: item.barcode_snapshot ?? '',
    status: item.status ?? 'issued',
    planned_return_date: item.planned_return_date ?? null,
    returned_at: item.returned_at ?? null,
    price_day: itemPrices[item.id] ?? item.price_day ?? '',
    price_week: item.price_week ?? '',
    deposit: item.deposit ?? '',
    condition_out: item.condition_out ?? '',
    condition_in: item.condition_in ?? '',
    damage_notes: item.damage_notes ?? '',
    settlement_notes: item.settlement_notes ?? ''
  }));
}
