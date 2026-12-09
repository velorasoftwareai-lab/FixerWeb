import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatStatusLabel, StatusPill as DesignSystemStatusPill } from '../design-system';
import { displayWorkStatus, normalizeWorkStatus } from '../services/projectsService';

/* ── Global status colour system ── */
export const STATUS_COLORS_STORAGE_KEY = 'fixer-status-colors';

export const STATUS_COLOR_PALETTE = [
  { id: 'blue', label: 'Niebieski', hex: '#3b82f6' },
  { id: 'indigo', label: 'Indygo', hex: '#6366f1' },
  { id: 'violet', label: 'Fioletowy', hex: '#8b5cf6' },
  { id: 'teal', label: 'Morski', hex: '#14b8a6' },
  { id: 'green', label: 'Zielony', hex: '#22c55e' },
  { id: 'lime', label: 'Limonkowy', hex: '#84cc16' },
  { id: 'yellow', label: 'Żółty', hex: '#eab308' },
  { id: 'orange', label: 'Pomarańczowy', hex: '#f97316' },
  { id: 'red', label: 'Czerwony', hex: '#ef4444' },
  { id: 'rose', label: 'Różowy', hex: '#f43f5e' },
  { id: 'gray', label: 'Szary', hex: '#64748b' },
  { id: 'slate', label: 'Łupkowy', hex: '#94a3b8' }
];

export const DEFAULT_STATUS_COLORS = {
  'przyjęte': '#3b82f6', 'w diagnozie': '#6366f1', 'oczekuje na części': '#f97316',
  'w naprawie': '#8b5cf6', 'gotowe do odbioru': '#22c55e', 'wydane': '#14b8a6',
  'dostępny': '#22c55e', 'wypożyczony': '#3b82f6', 'rezerwacja': '#f97316',
  'serwis': '#6366f1', 'uszkodzony': '#ef4444', 'wycofany': '#64748b', 'składnik zestawu': '#94a3b8',
  'aktywne': '#3b82f6', 'częściowo zwrócone': '#f97316', 'zwrócone': '#22c55e', 'zwrócony': '#22c55e', 'wydany': '#3b82f6', 'zagubiony': '#ef4444', 'wymaga serwisu': '#f97316', 'po terminie': '#ef4444',
  'do zrobienia': '#3b82f6', 'w toku': '#8b5cf6', 'w trakcie': '#8b5cf6', 'wstrzymane': '#f97316', 'oczekuje': '#f97316', 'zakończone': '#22c55e', 'zrobione': '#22c55e',
  'anulowane': '#ef4444',
  'niski': '#22c55e', 'normalny': '#94a3b8', 'wysoki': '#f97316', 'pilny': '#ef4444', 'pilne': '#ef4444',
  'stały': '#22c55e', 'nowy': '#3b82f6', 'vip': '#eab308', 'problematyczny': '#ef4444', 'pracownik': '#6366f1',
  'planowany': '#3b82f6', 'wstrzymany': '#f97316', 'zakończony': '#22c55e',
  'nie zwrócono': '#64748b', 'zwrócono': '#22c55e', 'zwrócono · uwaga': '#f97316', 'przeterminowane': '#ef4444'
};

export function formatSystemStatusLabel(value) {
  const text = String(value ?? '');
  const workLabel = displayWorkStatus(text);
  if (workLabel && workLabel !== text.trim()) return workLabel;
  return formatStatusLabel(text);
}

export function getStatusColors() {
  try {
    const saved = JSON.parse(localStorage.getItem(STATUS_COLORS_STORAGE_KEY) || 'null');
    if (saved && typeof saved === 'object') return { ...DEFAULT_STATUS_COLORS, ...saved };
  } catch {}
  return { ...DEFAULT_STATUS_COLORS };
}

export function saveStatusColors(colorMap) {
  localStorage.setItem(STATUS_COLORS_STORAGE_KEY, JSON.stringify(colorMap));
}

export function resolveStatusColorHex(value) {
  const text = formatSystemStatusLabel(value);
  const colors = getStatusColors();
  const normalized = normalizeWorkStatus(value);
  const candidates = [text.toLowerCase().trim(), normalized.toLowerCase().trim(), String(value ?? '').toLowerCase().trim()];
  for (const candidate of candidates) {
    if (candidate && colors[candidate]) return colors[candidate];
  }
  return null;
}

export function StatusPill({ value }) {
  const text = formatSystemStatusLabel(value);
  return <DesignSystemStatusPill value={value} label={text} color={resolveStatusColorHex(value)} />;
}

export function renderEquipmentStatusCell(row) {
  return <StatusPill value={row?.status ?? ''} />;
}

export function StatusColorPicker({ statusName, currentHex, onSelect }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const ref = useRef(null);

  const openPicker = (e) => {
    e.stopPropagation();
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const left = Math.min(rect.left, window.innerWidth - 224);
    const pickerH = 172;
    const top = rect.bottom + pickerH > window.innerHeight ? rect.top - pickerH - 4 : rect.bottom + 4;
    setPos({ top, left });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const hex = currentHex ?? DEFAULT_STATUS_COLORS[statusName.toLowerCase()] ?? '#94a3b8';
  return <>
    <button type="button" ref={ref} className="status-color-swatch" style={{ background: hex }} onClick={openPicker} title={`Kolor statusu: ${statusName}`} aria-label="Zmień kolor" />
    {open && createPortal(
      <div className="status-color-picker" style={{ top: pos.top, left: pos.left }} onMouseDown={(e) => e.stopPropagation()}>
        <p className="status-color-picker-label">{statusName}</p>
        <div className="status-color-palette">
          {STATUS_COLOR_PALETTE.map((color) => (
            <button key={color.id} type="button" className={`status-color-option${hex === color.hex ? ' selected' : ''}`} style={{ background: color.hex }} title={color.label} onClick={(e) => { e.stopPropagation(); onSelect(statusName, color.hex); setOpen(false); }} />
          ))}
        </div>
        <button type="button" className="status-color-reset-btn" onClick={(e) => { e.stopPropagation(); onSelect(statusName, DEFAULT_STATUS_COLORS[statusName.toLowerCase()] ?? null); setOpen(false); }}>Resetuj do domyślnego</button>
      </div>,
      document.body
    )}
  </>;
}
