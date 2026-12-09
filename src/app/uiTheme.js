import { COLOR_THEME_SEQUENCE, normalizeColorThemeMode } from './Topbar.jsx';
import { getStoredJson } from '../shared/storage.js';

/*
 * MOTYW I KOLORY — jeden prosty model:
 *   tryb (Jasny / Pośredni / Ciemny) + kolor akcentu (5 sprawdzonych).
 * Tła, teksty i kolory statusów (sukces/ostrzeżenie/błąd) są stałe dla trybu,
 * żeby statusy zawsze znaczyły to samo. Akcent to paleta 9 odcieni (50–800),
 * które CSS czyta jako --fw-accent-<odcień>-rgb (patrz src/design-system/tokens.css).
 * Wybór zapisuje się w przeglądarce i na koncie (appearancePreferenceService.js).
 */

export const UI_APPEARANCE_STORAGE_KEY = 'fixer:appearance';
const LEGACY_ACTIVE_THEME_KEY = 'fixer:active-ui-theme';
const LEGACY_PRESETS_KEY = 'fixer:ui-theme-presets';

export const ACCENT_SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800];

export const UI_ACCENTS = [
  { id: 'navy', label: 'Granatowy', palette: ['#EEF2FF', '#DBE4FF', '#BCCBF5', '#97ACEB', '#6B86D9', '#4A67C7', '#2F4EA8', '#1E3A8A', '#172E6E'] },
  { id: 'graphite', label: 'Grafitowy', palette: ['#F1F5F9', '#E2E8F0', '#CBD5E1', '#A9B6C8', '#8C9AAF', '#64748B', '#475569', '#334155', '#1E293B'] },
  { id: 'green', label: 'Zielony', palette: ['#ECFDF3', '#D1FADF', '#A6E9C0', '#6FD39A', '#45B97C', '#2A9D63', '#1A7A4A', '#166534', '#11502A'] },
  { id: 'burgundy', label: 'Bordowy', palette: ['#FDF2F4', '#FBE2E7', '#F4C0CB', '#EE9AAD', '#E3728C', '#C9476A', '#A3294F', '#881337', '#6D0F2C'] },
  { id: 'orange', label: 'Pomarańczowy', palette: ['#FFF5ED', '#FFE6D1', '#FDC9A0', '#FBA66B', '#F5873F', '#E06A1F', '#C2410C', '#9A3412', '#7C2D12'] }
];
export const DEFAULT_ACCENT_ID = 'navy';

// Które odcienie akcentu pełnią jaką rolę w danym trybie (sprawdzony kontrast ≥ 4.5:1).
const ACCENT_ROLES = {
  light: { accent: 700, menuActive: 700, primaryButton: 700 },
  'soft-dark': { accent: 300, menuActive: 100, primaryButton: 600 },
  dark: { accent: 400, menuActive: 200, primaryButton: 600 }
};

// Stałe tła, teksty i statusy dla trybów.
export const THEME_MODE_BASE = {
  light: { appBg: '#F6F7F9', panelBg: '#FFFFFF', tableBg: '#FFFFFF', border: '#E4E7EB', textMain: '#1F2937', textMuted: '#5B6270', success: '#15803D', warning: '#B45309', danger: '#B42318' },
  'soft-dark': { appBg: '#303641', panelBg: '#3A414D', tableBg: '#3A414D', border: '#555E6C', textMain: '#F3F5F7', textMuted: '#B3BCC8', success: '#4ADE80', warning: '#FBBF24', danger: '#FDA4AF' },
  dark: { appBg: '#10141C', panelBg: '#171C26', tableBg: '#171C26', border: '#303747', textMain: '#E7EDF6', textMuted: '#9AA6B8', success: '#22C55E', warning: '#F59E0B', danger: '#FB7185' }
};

const TOKEN_CSS_VARS = {
  appBg: '--fw-color-app-bg',
  panelBg: '--fw-color-surface',
  tableBg: '--fw-color-table-bg',
  border: '--fw-color-border',
  textMain: '--fw-color-text',
  textMuted: '--fw-color-text-muted',
  accent: '--fw-color-primary',
  menuActive: '--fw-color-menu-active',
  primaryButton: '--fw-color-button-primary',
  success: '--fw-color-success',
  warning: '--fw-color-warning',
  danger: '--fw-color-danger'
};

export function normalizeAccentId(id) {
  return UI_ACCENTS.some((item) => item.id === id) ? id : DEFAULT_ACCENT_ID;
}

export function getAccent(id) {
  return UI_ACCENTS.find((item) => item.id === normalizeAccentId(id));
}

export function getAccentShade(accentId, shade) {
  const accent = getAccent(accentId);
  return accent.palette[ACCENT_SHADES.indexOf(shade)];
}

export function getThemeTokens(colorTheme, accentId) {
  const mode = normalizeColorThemeMode(colorTheme);
  const roles = ACCENT_ROLES[mode];
  return {
    ...THEME_MODE_BASE[mode],
    accent: getAccentShade(accentId, roles.accent),
    menuActive: getAccentShade(accentId, roles.menuActive),
    primaryButton: getAccentShade(accentId, roles.primaryButton)
  };
}

// Stare ustawienia (15 presetów) → najbliższy akcent.
const LEGACY_PRESET_ACCENT = {
  'soft-gray': 'graphite',
  'warm-paper': 'orange',
  'warm-slate': 'orange'
};

export function normalizeUiAppearance(value = {}) {
  return {
    colorTheme: normalizeColorThemeMode(value.colorTheme ?? value.mode),
    accent: normalizeAccentId(value.accent)
  };
}

export function readStoredUiAppearance() {
  const stored = getStoredJson(UI_APPEARANCE_STORAGE_KEY, null);
  if (stored && typeof stored === 'object') return normalizeUiAppearance(stored);
  const legacyMode = normalizeColorThemeMode(localStorage.getItem('fixer-color-theme'));
  const legacy = getStoredJson(LEGACY_ACTIVE_THEME_KEY, null);
  return normalizeUiAppearance({ colorTheme: legacyMode, accent: LEGACY_PRESET_ACCENT[legacy?.presetId] ?? DEFAULT_ACCENT_ID });
}

export function saveStoredUiAppearance(appearance) {
  const normalized = normalizeUiAppearance(appearance);
  localStorage.setItem(UI_APPEARANCE_STORAGE_KEY, JSON.stringify(normalized));
  localStorage.setItem('fixer-color-theme', normalized.colorTheme);
  localStorage.removeItem(LEGACY_ACTIVE_THEME_KEY);
  localStorage.removeItem(LEGACY_PRESETS_KEY);
  return normalized;
}

export let cachedInitialUiAppearance;

export function getInitialUiAppearance() {
  if (!cachedInitialUiAppearance) cachedInitialUiAppearance = readStoredUiAppearance();
  return cachedInitialUiAppearance;
}

export function hexToRgbTriple(hex) {
  const { r, g, b } = hexToRgb(hex);
  return `${r}, ${g}, ${b}`;
}

/** Zmienne CSS akcentu — ustawiane na <html>, bo :root z tokens.css z nich korzysta. */
export function createAccentCssVariables(accentId) {
  const accent = getAccent(accentId);
  return ACCENT_SHADES.reduce((acc, shade, index) => {
    acc[`--fw-accent-${shade}-rgb`] = hexToRgbTriple(accent.palette[index]);
    return acc;
  }, {});
}

export function applyAccentToDocument(accentId, root = typeof document !== 'undefined' ? document.documentElement : null) {
  if (!root) return;
  Object.entries(createAccentCssVariables(accentId)).forEach(([name, value]) => root.style.setProperty(name, value));
}

/** Zmienne CSS dla .app-shell (tryb + akcent). */
export function createUiThemeCssVariables(colorTheme, accentId) {
  const tokens = getThemeTokens(colorTheme, accentId);
  const result = { ...createAccentCssVariables(accentId) };
  Object.entries(TOKEN_CSS_VARS).forEach(([key, cssVar]) => { result[cssVar] = tokens[key]; });
  result['--fw-color-primary-2'] = tokens.primaryButton;
  result['--fw-color-success-text'] = tokens.success;
  result['--fw-color-warning-text'] = tokens.warning;
  result['--fw-color-danger-text'] = tokens.danger;
  const isLight = normalizeColorThemeMode(colorTheme) === 'light';
  result['--fw-color-primary-soft'] = `${tokens.accent}${isLight ? '11' : '1A'}`;
  result['--fw-color-primary-border'] = `${tokens.accent}${isLight ? '33' : '66'}`;
  result['--fw-color-selection'] = `${tokens.accent}${isLight ? '13' : '1F'}`;
  result['--fw-color-selection-bar'] = `${tokens.accent}${isLight ? '66' : 'CC'}`;
  return result;
}

export { COLOR_THEME_SEQUENCE };

export function normalizeHexColor(value, fallback = '#000000') {
  const raw = String(value ?? '').trim();
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return fallback;
  const hex = raw.slice(1).toUpperCase();
  return hex.length === 3
    ? `#${hex.split('').map((part) => `${part}${part}`).join('')}`
    : `#${hex}`;
}

export function hexToRgb(hex) {
  const normalized = normalizeHexColor(hex, '#000000');
  const value = normalized.slice(1);
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16)
  };
}

export function channelToLinear(value) {
  const normalized = value / 255;
  return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

export function calculateContrastRatio(bgHex, textHex) {
  const bg = hexToRgb(bgHex);
  const text = hexToRgb(textHex);
  const bgLum = 0.2126 * channelToLinear(bg.r) + 0.7152 * channelToLinear(bg.g) + 0.0722 * channelToLinear(bg.b);
  const textLum = 0.2126 * channelToLinear(text.r) + 0.7152 * channelToLinear(text.g) + 0.0722 * channelToLinear(text.b);
  const lighter = Math.max(bgLum, textLum);
  const darker = Math.min(bgLum, textLum);
  return (lighter + 0.05) / (darker + 0.05);
}
