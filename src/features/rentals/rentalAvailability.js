import { EQUIPMENT_AVAILABLE_STATUS, getEquipmentSetStatus, isEquipmentSet } from '../equipment/equipmentHelpers.jsx';

export function normalizeScannerCode(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/\s+/g, '')
    .toLocaleLowerCase('pl');
}

export function getEquipmentScannerFields(item) {
  return [item?.barcode, item?.serial, item?.inventory_number].filter(Boolean);
}

export function equipmentMatchesScannerCode(item, code) {
  const normalized = normalizeScannerCode(code);
  if (!normalized) return false;
  return getEquipmentScannerFields(item).some((value) => normalizeScannerCode(value) === normalized);
}

export function getRentalEquipmentAvailabilityStatus(item) {
  if (!item) return '';
  if (isEquipmentSet(item)) return getEquipmentSetStatus(item.set_items ?? []);
  return String(item?.status ?? '').trim();
}

export function isEquipmentAvailableForRental(item) {
  return getRentalEquipmentAvailabilityStatus(item) === EQUIPMENT_AVAILABLE_STATUS;
}

export function getEquipmentUnavailableForRentalMessage(item) {
  const status = getRentalEquipmentAvailabilityStatus(item);
  if (!status) return 'Nie można wypożyczyć tego sprzętu. Brak poprawnego statusu dostępności.';
  return `Nie można wypożyczyć tego sprzętu. Aktualny status: ${status}.`;
}

export function findUnavailableRentalEquipment(equipmentItems, originalEquipmentIds = new Set()) {
  const items = Array.isArray(equipmentItems) ? equipmentItems : [];
  return items.find((item) => !originalEquipmentIds.has(item.id) && !isEquipmentAvailableForRental(item)) ?? null;
}
