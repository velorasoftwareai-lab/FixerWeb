import React from 'react';
import { renderEquipmentNameWithBadge } from '../equipment/equipmentHelpers.jsx';
import { StatusPill } from '../../shared/statusColors.jsx';

export const RENTALS_TABLE_KEY = 'rentals-table-v3';
export const RENTAL_SELECTED_EQUIPMENT_TABLE_KEY = 'rental-selected-equipment-table-v2';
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
  { key: 'rental_number', mobile: 'meta', label: 'Numer', align: 'left', width: 160, renderCell: (row) => <div className="service-device-cell"><strong>{row.rental_number}</strong>{row.rental_type && row.rental_type !== '—' && <small>{row.rental_type}</small>}</div> },
  { key: 'client', mobile: 'title', label: 'Klient', align: 'left' },
  { key: 'items_summary', mobile: 'sub', label: 'Sprzęt', align: 'left' },
  { key: 'items_count', label: 'Poz.', align: 'right', width: 64 },
  { key: 'start_date_display', label: 'Wydano', align: 'left', width: 104 },
  { key: 'planned_return_display', mobile: 'meta', mobileValue: (row) => row._overdueDays ? `${row._overdueDays} ${row._overdueDays === 1 ? 'dzień' : 'dni'} po terminie` : (row.planned_return_display ? `zwrot ${row.planned_return_display}` : ''), label: 'Termin zwrotu', align: 'left', width: 130, renderCell: (row) => row._overdueDays ? <span className="rental-overdue-date">{row.planned_return_display}<small>po terminie {row._overdueDays} {row._overdueDays === 1 ? 'dzień' : 'dni'}</small></span> : row.planned_return_display },
  { key: 'status', mobile: 'badge', label: 'Status', align: 'left', width: 160 }
];

export const RENTAL_SELECTED_EQUIPMENT_COLUMNS = [
  { key: 'name', label: 'Nazwa', align: 'left', renderCell: (row) => renderEquipmentNameWithBadge(row) },
  { key: 'brand_model', label: 'Marka i model', align: 'left', width: 200, renderCell: (row) => [row.brand, row.model].filter(Boolean).join(' ') || '—' },
  { key: 'serial', label: 'Nr seryjny', align: 'left', width: 140 },
  { key: 'code_display', label: 'Kod / nr inw.', align: 'left', width: 140 },
  { key: 'issue_status', label: 'Status', align: 'left', width: 130, renderCell: (row) => <StatusPill value={row.issue_status} /> }
];

export const RENTAL_EXPANDED_ITEMS_COLUMNS = [
  { key: 'item_type', label: 'Typ', align: 'left' },
  { key: 'name', label: 'Nazwa', align: 'left', renderCell: (row) => <span title={row.name}>{row.name}</span> },
  { key: 'brand', label: 'Marka', align: 'left' },
  { key: 'model', label: 'Model', align: 'left' },
  { key: 'serial', label: 'Numer seryjny', align: 'left' },
  { key: 'code_display', label: 'Kod / nr inw.', align: 'left' },
  { key: 'status', label: 'Status', align: 'left', renderCell: (row) => row.status === 'Zwrócony' ? <span className="rental-item-status-returned">{row.status}</span> : <StatusPill value={row.status} /> }
];

const RENTAL_EXPANDED_ALWAYS_VISIBLE = new Set(['name', 'status']);

export function getRentalExpandedItemColumns(rows = []) {
  return RENTAL_EXPANDED_ITEMS_COLUMNS.filter((column) => RENTAL_EXPANDED_ALWAYS_VISIBLE.has(column.key) || rows.some((row) => {
    const value = String(row[column.key] ?? '').trim();
    return value && value !== '—';
  }));
}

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
