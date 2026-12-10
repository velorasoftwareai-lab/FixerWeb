import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatStatusLabel, StatusPill as DesignSystemStatusPill } from '../design-system';
import { displayWorkStatus, normalizeWorkStatus } from '../services/projectsService';
import { APP_COLOR_PALETTE, toPaletteColor } from './colorPalette.js';

/* ── Global status colour system ── */
export const STATUS_COLORS_STORAGE_KEY = 'fixer-status-colors';

// Ten sam zestaw kolorów co notatki i projekty (src/shared/colorPalette.js).
export const STATUS_COLOR_PALETTE = APP_COLOR_PALETTE.map((item) => ({ id: item.id, label: item.label, hex: item.color }));

const BLUE = '#3B82F6';
const GREEN = '#22C55E';
const YELLOW = '#EAB308';
const ORANGE = '#F97316';
const RED = '#EF4444';
const GRAY = '#64748B';
const SLATE = '#94A3B8';

// Znaczenie koloru jest wszędzie takie samo:
// szary = nowe / jeszcze nie ruszone, niebieski = w trakcie, pomarańczowy = czeka / wstrzymane,
// zielony = gotowe / zakończone, czerwony = problem, jasnoszary = zamknięte / bez znaczenia.
export const DEFAULT_STATUS_COLORS = {
  'przyjęte': GRAY, 'w diagnozie': BLUE, 'oczekuje na części': ORANGE,
  'w naprawie': BLUE, 'gotowe do odbioru': GREEN, 'wydane': SLATE,
  'dostępny': GREEN, 'wypożyczony': BLUE, 'rezerwacja': ORANGE,
  'serwis': YELLOW, 'uszkodzony': RED, 'wycofany': GRAY, 'składnik zestawu': SLATE,
  'aktywne': BLUE, 'częściowo zwrócone': ORANGE, 'zwrócone': GREEN, 'zwrócony': GREEN, 'wydany': BLUE, 'zagubiony': RED, 'wymaga serwisu': ORANGE, 'po terminie': RED,
  'do zrobienia': GRAY, 'w toku': BLUE, 'w trakcie': BLUE, 'wstrzymane': ORANGE, 'oczekuje': ORANGE, 'zakończone': GREEN, 'zrobione': GREEN,
  'anulowane': RED,
  'niski': GREEN, 'normalny': SLATE, 'wysoki': ORANGE, 'pilny': RED, 'pilne': RED,
  'stały': GREEN, 'nowy': BLUE, 'vip': YELLOW, 'problematyczny': RED, 'pracownik': GRAY,
  'planowany': GRAY, 'wstrzymany': ORANGE, 'zakończony': GREEN,
  'nie zwrócono': GRAY, 'zwrócono': GREEN, 'zwrócono · uwaga': ORANGE, 'przeterminowane': RED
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
    if (candidate && colors[candidate]) return toPaletteColor(colors[candidate]);
  }
  return null;
}

export function StatusPill({ value, trailing = null }) {
  const text = formatSystemStatusLabel(value);
  return <DesignSystemStatusPill value={value} label={text} color={resolveStatusColorHex(value)} trailing={trailing} />;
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

  const hex = toPaletteColor(currentHex ?? DEFAULT_STATUS_COLORS[statusName.toLowerCase()]) ?? SLATE;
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
