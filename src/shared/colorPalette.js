// Jeden wspólny zestaw kolorów programu (statusy, kolory notatek, projektów i sekcji).
// Pasuje do granatowego akcentu: bez fioletu, indygo, turkusu i różu.
// Opis zasady: docs/STANDARD_WYGLADU.md, sekcja „Kolory oznaczeń”.
export const APP_COLOR_PALETTE = [
  { id: 'blue', label: 'Niebieski', color: '#3B82F6' },
  { id: 'green', label: 'Zielony', color: '#22C55E' },
  { id: 'yellow', label: 'Żółty', color: '#EAB308' },
  { id: 'orange', label: 'Pomarańczowy', color: '#F97316' },
  { id: 'red', label: 'Czerwony', color: '#EF4444' },
  { id: 'gray', label: 'Szary', color: '#64748B' },
  { id: 'slate', label: 'Jasnoszary', color: '#94A3B8' }
];

export const APP_COLOR_HEXES = APP_COLOR_PALETTE.map((item) => item.color);

const PALETTE_BY_ID = Object.fromEntries(APP_COLOR_PALETTE.map((item) => [item.id, item.color]));
// Dawne nazwy kolorów notatek.
PALETTE_BY_ID.purple = PALETTE_BY_ID.blue;

function hexToHsl(hex) {
  const value = hex.slice(1);
  const r = parseInt(value.slice(0, 2), 16) / 255;
  const g = parseInt(value.slice(2, 4), 16) / 255;
  const b = parseInt(value.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

/**
 * Zwraca kolor z zestawu programu najbliższy podanemu (hex albo dawna nazwa).
 * Dzięki temu stare, dowolnie wybrane kolory też wyglądają jak reszta programu,
 * bez zmieniania danych w bazie. Pusty / „default” → null (brak koloru).
 */
export function toPaletteColor(value) {
  const raw = String(value ?? '').trim();
  if (!raw || raw === 'default') return null;
  if (PALETTE_BY_ID[raw]) return PALETTE_BY_ID[raw];
  let hex = raw.toUpperCase();
  if (/^#[0-9A-F]{3}$/.test(hex)) hex = `#${hex.slice(1).split('').map((c) => c + c).join('')}`;
  if (!/^#[0-9A-F]{6}$/.test(hex)) return null;
  if (APP_COLOR_HEXES.includes(hex)) return hex;
  const { h, s, l } = hexToHsl(hex);
  if (s < 0.18 || l < 0.12 || l > 0.94) return l > 0.6 ? PALETTE_BY_ID.slate : PALETTE_BY_ID.gray;
  if (h < 15 || h >= 300) return PALETTE_BY_ID.red;
  if (h < 40) return PALETTE_BY_ID.orange;
  if (h < 68) return PALETTE_BY_ID.yellow;
  if (h < 185) return PALETTE_BY_ID.green;
  return PALETTE_BY_ID.blue;
}
