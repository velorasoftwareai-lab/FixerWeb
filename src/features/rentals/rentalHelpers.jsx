import React from 'react';
import { renderEquipmentNameWithBadge } from '../equipment/equipmentHelpers.jsx';
import { StatusPill } from '../../shared/statusColors.jsx';

export const RENTALS_TABLE_KEY = 'rentals-table';
export const RENTAL_SELECTED_EQUIPMENT_TABLE_KEY = 'rental-selected-equipment-table';
export const RENTAL_EXPANDED_ITEMS_TABLE_KEY = 'rental-expanded-items-table';

export function getRentalItemBrand(item) {
  return item?.brand_snapshot ?? item?.brand ?? item?.equipment?.brand ?? '';
}

export function getRentalItemModel(item) {
  return item?.model_snapshot ?? item?.model ?? item?.equipment?.model ?? '';
}

export function summarizeDistinctValues(values, limit = 2) {
  const unique = [...new Set(values.map((value) => String(value ?? '').trim()).filter(Boolean))];
  if (!unique.length) return '—';
  if (unique.length <= limit) return unique.join(', ');
  return `${unique.slice(0, limit).join(', ')} +${unique.length - limit}`;
}

export const RENTALS_TABLE_COLUMNS = [
  { key: 'rental_number', label: 'Numer' },
  { key: 'client', label: 'Klient' },
  { key: 'rental_type', label: 'Typ' },
  { key: 'items_count', label: 'Pozycje' },
  { key: 'items_summary', label: 'Sprzęt' },
  { key: 'brands_summary', label: 'Marka' },
  { key: 'models_summary', label: 'Model' },
  { key: 'status', label: 'Status' },
  { key: 'start_date', label: 'Wydano' },
  { key: 'planned_return_date', label: 'Termin zwrotu' },
  { key: 'actual_return_date', label: 'Zwrócono' }
];

export const RENTAL_SELECTED_EQUIPMENT_COLUMNS = [
  { key: 'name', label: 'Nazwa', renderCell: (row) => renderEquipmentNameWithBadge(row) },
  { key: 'item_type_display', label: 'Typ' },
  { key: 'brand', label: 'Marka' },
  { key: 'model', label: 'Model' },
  { key: 'serial', label: 'Numer seryjny' },
  { key: 'code_display', label: 'Kod / Nr inw.' },
  { key: 'category', label: 'Kategoria' },
  { key: 'location', label: 'Lokalizacja' },
  { key: 'issue_status', label: 'Status', renderCell: (row) => <StatusPill value={row.issue_status} /> }
];

export const RENTAL_EXPANDED_ITEMS_COLUMNS = [
  { key: 'item_type', label: 'Typ' },
  { key: 'name', label: 'Nazwa', renderCell: (row) => <strong title={row.name}>{row.name}</strong> },
  { key: 'brand', label: 'Marka' },
  { key: 'model', label: 'Model' },
  { key: 'serial', label: 'Numer seryjny' },
  { key: 'code_display', label: 'Kod / nr inw.' },
  { key: 'status', label: 'Status' }
];

export function formatRentalStatus(status) {
  if (status === 'partially_returned') return 'Częściowo zwrócone';
  if (status === 'returned') return 'Zwrócone';
  return 'Aktywne';
}

export function formatRentalItemStatus(status) {
  if (status === 'issued') return 'Wydany';
  if (status === 'returned') return 'Zwrócony';
  if (status === 'damaged') return 'Uszkodzony';
  if (status === 'lost') return 'Zagubiony';
  if (status === 'service_required') return 'Wymaga serwisu';
  return status || '—';
}

export function getLocalIsoDate() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export function getRentalOverdueDays(rental) {
  if (!rental?.planned_return_date || rental.status === 'returned') return 0;
  const planned = String(rental.planned_return_date).slice(0, 10);
  const today = getLocalIsoDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(planned) || planned >= today) return 0;
  const dayMs = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.floor((Date.parse(`${today}T00:00:00`) - Date.parse(`${planned}T00:00:00`)) / dayMs));
}

export function addDaysIso(dateIso, days) {
  const date = new Date(`${dateIso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}
