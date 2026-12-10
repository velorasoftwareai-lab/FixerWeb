import React from 'react';
import { ColorSwatchPicker } from '../design-system';
import { APP_COLOR_PALETTE, toPaletteColor } from './colorPalette.js';

const OPTIONS = [{ id: 'none', label: 'Bez koloru', value: '' }, ...APP_COLOR_PALETTE.map((item) => ({ ...item, value: item.color }))];

// Wybór koloru notatki / projektu / sekcji: zawsze ten sam zestaw kolorów programu.
// value: hex albo pusty (bez koloru); onChange dostaje hex albo '' (bez koloru).
export function ItemColorPicker({ value, onChange, disabled = false, label = 'Kolor', allowNone = true, className = '' }) {
  const current = toPaletteColor(value) ?? '';
  return <ColorSwatchPicker
    className={className}
    options={allowNone ? OPTIONS : OPTIONS.slice(1)}
    value={current}
    onChange={onChange}
    disabled={disabled}
    label={label}
  />;
}
