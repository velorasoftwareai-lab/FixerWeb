import { renderEquipmentStatusCell } from '../../shared/statusColors.jsx';

export const EQUIPMENT_SET_CATEGORY = 'Zestaw';
export const EQUIPMENT_SET_COMPONENT_STATUS = 'Składnik zestawu';
export const EQUIPMENT_AVAILABLE_STATUS = 'Dostępny';
export const EQUIPMENT_TABLE_KEY = 'equipment-table-v2';
export const EQUIPMENT_TABLE_COLUMNS = [
  { key: 'name', mobile: 'title', label: 'Nazwa', renderCell: (row) => renderEquipmentNameCell(row) },
  { key: 'category', mobile: 'sub', label: 'Kategoria', width: 130 },
  { key: 'serial', label: 'Numer seryjny', width: 150 },
  { key: 'inventory_number', label: 'Nr inw.', width: 100 },
  { key: 'status', mobile: 'badge', label: 'Status', width: 150, renderCell: renderEquipmentStatusCell },
  { key: 'location', mobile: 'meta', label: 'Lokalizacja', width: 170 },
  { key: 'price_day', label: 'Cena / dzień', width: 110, align: 'right', renderCell: (row) => formatEquipmentPrice(row.price_day) }
];

export function formatEquipmentPrice(value) {
  if (value === '' || value === null || value === undefined) return '—';
  const number = Number(String(value).replace(',', '.'));
  return Number.isFinite(number) ? `${number.toLocaleString('pl-PL', { maximumFractionDigits: 2 })} zł` : String(value);
}

export function renderEquipmentNameCell(row) {
  const isSet = isEquipmentSet(row);
  const subtitle = isSet
    ? `${row.set_items?.length ?? 0} ${(row.set_items?.length ?? 0) === 1 ? 'składnik' : 'składników'}`
    : [row.brand, row.model].filter(Boolean).join(' ');
  return <span className="service-device-cell">
    <strong>{isSet && <span className="equipment-set-badge">ZESTAW</span>}{row.name || '—'}</strong>
    {subtitle && <small>{subtitle}</small>}
  </span>;
}

export function getEquipmentKey(item) {
  return item?.id ?? item?.localId ?? item?.inventory_number ?? item?.serial ?? item?.barcode ?? item?.name ?? '';
}

export function getEquipmentDisplayName(item) {
  return [item?.name, item?.brand, item?.model, item?.serial ? `SN: ${item.serial}` : '', item?.inventory_number ? `Nr inw.: ${item.inventory_number}` : '']
    .filter(Boolean)
    .join(' · ');
}

export function isEquipmentSet(item) {
  return item?.category === EQUIPMENT_SET_CATEGORY || Array.isArray(item?.set_items) && item.set_items.length > 0 && item?.status !== EQUIPMENT_SET_COMPONENT_STATUS;
}

export function isEquipmentSetComponent(item) {
  return item?.status === EQUIPMENT_SET_COMPONENT_STATUS;
}

export function renderEquipmentNameWithBadge(row) {
  const isSet = isEquipmentSet(row) || row.item_type === 'set' || row.item_type === 'Zestaw' || row.item_type_display === 'Zestaw';
  if (!isSet) return row.name || '—';
  return (
    <span className="equipment-name-cell">
      <span className="equipment-set-badge">ZESTAW</span>
      {row.name || '—'}
    </span>
  );
}

export function normalizeSetItemFromEquipment(item) {
  return {
    id: item?.id ?? null,
    localId: item?.localId ?? null,
    key: getEquipmentKey(item),
    name: item?.name ?? '',
    category: item?.category ?? '',
    brand: item?.brand ?? '',
    model: item?.model ?? '',
    serial: item?.serial ?? '',
    inventory_number: item?.inventory_number ?? '',
    barcode: item?.barcode ?? '',
    status: item?.status ?? '',
    location: item?.location ?? '',
    required: true
  };
}

export function getSetItemKey(item) {
  return item?.id ?? item?.localId ?? item?.key ?? item?.inventory_number ?? item?.serial ?? item?.barcode ?? item?.name ?? '';
}

export function sameEquipmentKey(left, right) {
  const leftKey = typeof left === 'string' ? left : getEquipmentKey(left) || getSetItemKey(left);
  const rightKey = typeof right === 'string' ? right : getEquipmentKey(right) || getSetItemKey(right);
  return Boolean(leftKey && rightKey && String(leftKey) === String(rightKey));
}

export function isItemUsedInOtherSet(item, equipmentRows, currentSet) {
  const itemKey = getEquipmentKey(item);
  if (!itemKey) return false;
  return equipmentRows.some((row) => {
    if (!isEquipmentSet(row)) return false;
    if (currentSet && sameEquipmentKey(row, currentSet)) return false;
    return (row.set_items ?? []).some((setItem) => sameEquipmentKey(setItem, itemKey));
  });
}

export function getEquipmentSetStatus(setItems = []) {
  const items = Array.isArray(setItems) ? setItems : [];
  if (!items.length) return 'Niekompletny';
  const statuses = items.map((item) => String(item?.status ?? '').toLocaleLowerCase('pl'));
  if (statuses.some((status) => status.includes('wypo'))) return 'Wypożyczony';
  if (statuses.some((status) => status.includes('serwis') || status.includes('uszk') || status.includes('kontro'))) return 'Serwis';
  return EQUIPMENT_AVAILABLE_STATUS;
}
