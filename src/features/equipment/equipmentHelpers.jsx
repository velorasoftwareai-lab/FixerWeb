import { renderEquipmentStatusCell } from '../../shared/statusColors.jsx';

export const EQUIPMENT_SET_CATEGORY = 'Zestaw';
export const EQUIPMENT_SET_COMPONENT_STATUS = 'Składnik zestawu';
export const EQUIPMENT_AVAILABLE_STATUS = 'Dostępny';
export const EQUIPMENT_TABLE_KEY = 'equipment-table';
export const EQUIPMENT_TABLE_COLUMNS = [
  { key: 'item_type', label: 'Typ' },
  { key: 'name', label: 'Nazwa', renderCell: (row) => renderEquipmentNameWithBadge(row) },
  { key: 'category', label: 'Kategoria' },
  { key: 'brand', label: 'Marka' },
  { key: 'model', label: 'Model' },
  { key: 'serial', label: 'Numer seryjny' },
  { key: 'inventory_number', label: 'Nr inw.' },
  { key: 'status', label: 'Status', renderCell: renderEquipmentStatusCell },
  { key: 'location', label: 'Lokalizacja' },
  { key: 'set_items_count', label: 'Składniki' }
];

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
