import { COLOR_THEME_SEQUENCE, normalizeColorThemeMode } from './Topbar.jsx';
import { getStoredJson } from '../shared/storage.js';

export const UI_THEME_PRESETS_STORAGE_KEY = 'fixer:ui-theme-presets';
export const UI_THEME_ACTIVE_STORAGE_KEY = 'fixer:active-ui-theme';

export const UI_THEME_TOKEN_DEFINITIONS = [
  { key: 'appBg', cssVar: '--fw-color-app-bg', label: 'Tło aplikacji', description: 'Główne tło całego interfejsu.' },
  { key: 'panelBg', cssVar: '--fw-color-surface', label: 'Tło paneli / kart', description: 'Powierzchnia kart, paneli i sekcji.' },
  { key: 'tableBg', cssVar: '--fw-color-table-bg', label: 'Tło tabel', description: 'Tło obszaru tabel i list.' },
  { key: 'border', cssVar: '--fw-color-border', label: 'Obramowania', description: 'Kolor granic i separatorów.' },
  { key: 'textMain', cssVar: '--fw-color-text', label: 'Tekst główny', description: 'Podstawowy kolor tekstu.' },
  { key: 'textMuted', cssVar: '--fw-color-text-muted', label: 'Tekst drugorzędny', description: 'Opisy, metadane i mniej ważne treści.' },
  { key: 'accent', cssVar: '--fw-color-primary', label: 'Kolor akcentu', description: 'Akcje i wyróżnienia interfejsu.' },
  { key: 'menuActive', cssVar: '--fw-color-menu-active', label: 'Aktywna pozycja menu', description: 'Kolor aktywnego elementu nawigacji.' },
  { key: 'primaryButton', cssVar: '--fw-color-button-primary', label: 'Przycisk główny', description: 'Kolor przycisków typu primary.' },
  { key: 'success', cssVar: '--fw-color-success', label: 'Sukces', description: 'Kolor komunikatów i akcji pozytywnych.' },
  { key: 'warning', cssVar: '--fw-color-warning', label: 'Ostrzeżenie', description: 'Kolor ostrzeżeń i uwag.' },
  { key: 'danger', cssVar: '--fw-color-danger', label: 'Błąd', description: 'Kolor błędów i akcji destrukcyjnych.' }
];

export const BUILTIN_UI_THEME_PRESETS = [
  {
    id: 'default-light',
    name: 'Fixer — standard',
    description: 'jasny, akcent granatowy',
    group: 'light',
    builtIn: true,
    tokens: {
      appBg: '#F6F7F9',
      panelBg: '#FFFFFF',
      tableBg: '#FFFFFF',
      border: '#E4E7EB',
      textMain: '#1F2937',
      textMuted: '#5B6270',
      accent: '#1E3A8A',
      menuActive: '#1E3A8A',
      primaryButton: '#1E3A8A',
      success: '#15803D',
      warning: '#B45309',
      danger: '#B42318'
    }
  },
  {
    id: 'clean-white',
    name: 'Clean White',
    description: 'jasny czysty',
    group: 'light',
    builtIn: true,
    tokens: {
      appBg: '#FFFFFF',
      panelBg: '#FFFFFF',
      tableBg: '#FFFFFF',
      border: '#E5E7EB',
      textMain: '#111827',
      textMuted: '#6B7280',
      accent: '#3B82F6',
      menuActive: '#2563EB',
      primaryButton: '#2563EB',
      success: '#16A34A',
      warning: '#D97706',
      danger: '#DC2626'
    }
  },
  {
    id: 'soft-gray',
    name: 'Soft Gray',
    description: 'jasny miękki',
    group: 'light',
    builtIn: true,
    tokens: {
      appBg: '#E9EDF2',
      panelBg: '#F2F5F8',
      tableBg: '#F7F9FC',
      border: '#B6C0CD',
      textMain: '#202939',
      textMuted: '#5F6B7D',
      accent: '#64748B',
      menuActive: '#475569',
      primaryButton: '#4B5563',
      success: '#059669',
      warning: '#D97706',
      danger: '#DC2626'
    }
  },
  {
    id: 'blue-light',
    name: 'Blue Light',
    description: 'jasny niebieski',
    group: 'light',
    builtIn: true,
    tokens: {
      appBg: '#E6F0FF',
      panelBg: '#F1F7FF',
      tableBg: '#F8FBFF',
      border: '#93C5FD',
      textMain: '#0F2A5F',
      textMuted: '#36507A',
      accent: '#1D4ED8',
      menuActive: '#1E3A8A',
      primaryButton: '#1E40AF',
      success: '#16A34A',
      warning: '#D97706',
      danger: '#DC2626'
    }
  },
  {
    id: 'warm-paper',
    name: 'Warm Paper',
    description: 'ciepły jasny',
    group: 'light',
    builtIn: true,
    tokens: {
      appBg: '#F3EBDD',
      panelBg: '#FAF2E6',
      tableBg: '#FFF8EE',
      border: '#CDB79F',
      textMain: '#3A2D24',
      textMuted: '#7A6758',
      accent: '#B45309',
      menuActive: '#92400E',
      primaryButton: '#B45309',
      success: '#3F7D20',
      warning: '#B45309',
      danger: '#B91C1C'
    }
  },
  {
    id: 'studio-light',
    name: 'Studio Light',
    description: 'jasny studyjny',
    group: 'light',
    builtIn: true,
    tokens: {
      appBg: '#E8EEF7',
      panelBg: '#F1F5FA',
      tableBg: '#F7FAFD',
      border: '#AEBED3',
      textMain: '#1B2433',
      textMuted: '#5E6B7E',
      accent: '#2563EB',
      menuActive: '#1E40AF',
      primaryButton: '#1D4ED8',
      success: '#16A34A',
      warning: '#D97706',
      danger: '#DC2626'
    }
  },
  {
    id: 'default-dark',
    name: 'Domyślny ciemny',
    description: 'ciemny bazowy',
    group: 'dark',
    builtIn: true,
    tokens: {
      appBg: '#10141C',
      panelBg: '#171C26',
      tableBg: '#171C26',
      border: '#303747',
      textMain: '#E7EDF6',
      textMuted: '#9AA6B8',
      accent: '#6B86D9',
      menuActive: '#BCCBF5',
      primaryButton: '#2F4EA8',
      success: '#22c55e',
      warning: '#f59e0b',
      danger: '#fb7185'
    }
  },
  {
    id: 'graphite-pro',
    name: 'Graphite Pro',
    description: 'ciemny grafitowy',
    group: 'dark',
    builtIn: true,
    tokens: {
      appBg: '#0C0F14',
      panelBg: '#141A22',
      tableBg: '#11171F',
      border: '#2F3A49',
      textMain: '#E5E7EB',
      textMuted: '#9CA3AF',
      accent: '#6366F1',
      menuActive: '#A5B4FC',
      primaryButton: '#4F46E5',
      success: '#22C55E',
      warning: '#F59E0B',
      danger: '#F87171'
    }
  },
  {
    id: 'slate-pro',
    name: 'Slate Pro',
    description: 'ciemny łupkowy',
    group: 'dark',
    builtIn: true,
    tokens: {
      appBg: '#0B1220',
      panelBg: '#162235',
      tableBg: '#111C2E',
      border: '#2A3D57',
      textMain: '#E2E8F0',
      textMuted: '#94A3B8',
      accent: '#3B82F6',
      menuActive: '#93C5FD',
      primaryButton: '#2563EB',
      success: '#22C55E',
      warning: '#F59E0B',
      danger: '#EF4444'
    }
  },
  {
    id: 'night-gray',
    name: 'Night Gray',
    description: 'ciemny neutralny',
    group: 'dark',
    builtIn: true,
    tokens: {
      appBg: '#0f1117',
      panelBg: '#1a1f29',
      tableBg: '#151a23',
      border: '#3a4455',
      textMain: '#e5e7eb',
      textMuted: '#9ca3af',
      accent: '#8b9cf6',
      menuActive: '#c7d2fe',
      primaryButton: '#6366f1',
      success: '#34d399',
      warning: '#fbbf24',
      danger: '#f87171'
    }
  },
  {
    id: 'steel-blue',
    name: 'Steel Blue',
    description: 'ciemny stalowy',
    group: 'dark',
    builtIn: true,
    tokens: {
      appBg: '#0b1320',
      panelBg: '#122033',
      tableBg: '#0f1a2c',
      border: '#274464',
      textMain: '#dbeafe',
      textMuted: '#93c5fd',
      accent: '#3b82f6',
      menuActive: '#60a5fa',
      primaryButton: '#2563eb',
      success: '#22c55e',
      warning: '#f59e0b',
      danger: '#ef4444'
    }
  },
  {
    id: 'warm-slate',
    name: 'Warm Slate',
    description: 'ciemny ciepły',
    group: 'dark',
    builtIn: true,
    tokens: {
      appBg: '#1b1714',
      panelBg: '#241f1b',
      tableBg: '#201b18',
      border: '#4b4037',
      textMain: '#f3e8df',
      textMuted: '#c4b2a4',
      accent: '#d97706',
      menuActive: '#f59e0b',
      primaryButton: '#ea580c',
      success: '#65a30d',
      warning: '#f59e0b',
      danger: '#ef4444'
    }
  },
  {
    id: 'broadcast-dark',
    name: 'Broadcast Dark',
    description: 'ciemny broadcast',
    group: 'dark',
    builtIn: true,
    tokens: {
      appBg: '#05070D',
      panelBg: '#0D1220',
      tableBg: '#0A101A',
      border: '#22304A',
      textMain: '#E6EDF8',
      textMuted: '#94A3B8',
      accent: '#0EA5E9',
      menuActive: '#38BDF8',
      primaryButton: '#0284C7',
      success: '#10B981',
      warning: '#F59E0B',
      danger: '#FB7185'
    }
  },
  {
    id: 'carbon-blue',
    name: 'Carbon Blue',
    description: 'ciemny węglowo-niebieski',
    group: 'dark',
    builtIn: true,
    tokens: {
      appBg: '#070C15',
      panelBg: '#111827',
      tableBg: '#0E1624',
      border: '#2A3D57',
      textMain: '#DBEAFE',
      textMuted: '#93C5FD',
      accent: '#2563EB',
      menuActive: '#60A5FA',
      primaryButton: '#1D4ED8',
      success: '#22C55E',
      warning: '#F59E0B',
      danger: '#EF4444'
    }
  },
  {
    id: 'soft-dark',
    name: 'Pośredni',
    description: 'łagodny grafitowy',
    group: 'soft-dark',
    builtIn: true,
    tokens: {
      appBg: '#303641',
      panelBg: '#3A414D',
      tableBg: '#3A414D',
      border: '#555E6C',
      textMain: '#F3F5F7',
      textMuted: '#B3BCC8',
      accent: '#93A9EA',
      menuActive: '#DBE4FF',
      primaryButton: '#2F4EA8',
      success: '#22C55E',
      warning: '#FBBF24',
      danger: '#FB7185'
    }
  }
];

export const DEFAULT_LIGHT_THEME_ID = 'default-light';
export const DEFAULT_SOFT_DARK_THEME_ID = 'soft-dark';
export const DEFAULT_DARK_THEME_ID = 'default-dark';
export const DEFAULT_ACTIVE_THEME_ID = DEFAULT_LIGHT_THEME_ID;

export function getDefaultUiThemePresetIdForMode(mode) {
  if (mode === 'soft-dark') return DEFAULT_SOFT_DARK_THEME_ID;
  return mode === 'light' ? DEFAULT_LIGHT_THEME_ID : DEFAULT_DARK_THEME_ID;
}

export function getUiThemePresetColorMode(preset) {
  const group = String(preset?.group ?? '').toLowerCase();
  if (group === 'light' || group === 'soft-dark' || group === 'dark') return group;
  return null;
}

export function isUiThemePresetInCollection(preset, collectionMode, activePresetId) {
  const presetMode = getUiThemePresetColorMode(preset);
  if (presetMode) return presetMode === collectionMode;
  return preset?.id === activePresetId;
}

export function syncActiveUiThemeToColorTheme(colorTheme, activeUiTheme) {
  const preset = getAllUiThemePresets().find((item) => item.id === activeUiTheme.presetId);
  const presetMode = getUiThemePresetColorMode(preset);
  if (presetMode === colorTheme) return activeUiTheme;
  const defaultPresetId = getDefaultUiThemePresetIdForMode(colorTheme);
  const defaultPreset = BUILTIN_UI_THEME_PRESETS.find((item) => item.id === defaultPresetId) ?? BUILTIN_UI_THEME_PRESETS[0];
  return {
    presetId: defaultPreset.id,
    tokens: normalizeUiThemeTokens(defaultPreset.tokens)
  };
}

export function normalizeHexColor(value, fallback = '#000000') {
  const raw = String(value ?? '').trim();
  if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw)) return fallback;
  const hex = raw.slice(1).toUpperCase();
  return hex.length === 3
    ? `#${hex.split('').map((part) => `${part}${part}`).join('')}`
    : `#${hex}`;
}

export function normalizeUiThemeTokens(tokens = {}) {
  return UI_THEME_TOKEN_DEFINITIONS.reduce((acc, token) => {
    acc[token.key] = normalizeHexColor(tokens[token.key], '#000000');
    return acc;
  }, {});
}

export function getUiThemeCustomPresets() {
  const raw = getStoredJson(UI_THEME_PRESETS_STORAGE_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => ({
      id: item?.id || `custom-${Date.now()}`,
      name: String(item?.name ?? '').trim(),
      builtIn: false,
      group: COLOR_THEME_SEQUENCE.includes(item?.group) ? item.group : undefined,
      tokens: normalizeUiThemeTokens(item?.tokens ?? {})
    }))
    .filter((item) => item.name);
}

export function saveUiThemeCustomPresets(items) {
  localStorage.setItem(UI_THEME_PRESETS_STORAGE_KEY, JSON.stringify(items));
}

export function getAllUiThemePresets() {
  return [...BUILTIN_UI_THEME_PRESETS, ...getUiThemeCustomPresets()];
}

export function getStoredActiveUiTheme(preferredPresetId = DEFAULT_ACTIVE_THEME_ID) {
  const parsed = getStoredJson(UI_THEME_ACTIVE_STORAGE_KEY, null);
  if (!parsed || typeof parsed !== 'object') {
    const fallbackPreset = BUILTIN_UI_THEME_PRESETS.find((item) => item.id === preferredPresetId) ?? BUILTIN_UI_THEME_PRESETS[0];
    return { presetId: fallbackPreset.id, tokens: normalizeUiThemeTokens(fallbackPreset.tokens) };
  }
  const presetId = String(parsed.presetId ?? DEFAULT_ACTIVE_THEME_ID);
  const preset = getAllUiThemePresets().find((item) => item.id === presetId);
  const tokens = normalizeUiThemeTokens(preset?.builtIn ? preset.tokens : (parsed.tokens ?? preset?.tokens ?? BUILTIN_UI_THEME_PRESETS[0].tokens));
  return { presetId: preset ? preset.id : 'custom-live', tokens };
}

export function saveActiveUiTheme(state) {
  localStorage.setItem(UI_THEME_ACTIVE_STORAGE_KEY, JSON.stringify({
    presetId: state?.presetId ?? 'custom-live',
    tokens: normalizeUiThemeTokens(state?.tokens ?? {})
  }));
}

export let cachedInitialUiAppearance;

export function getInitialUiAppearance() {
  if (cachedInitialUiAppearance) return cachedInitialUiAppearance;
  const storedColorTheme = normalizeColorThemeMode(localStorage.getItem('fixer-color-theme'));
  let activeUiTheme = getStoredActiveUiTheme(getDefaultUiThemePresetIdForMode(storedColorTheme));
  const preset = getAllUiThemePresets().find((item) => item.id === activeUiTheme.presetId);
  const presetMode = getUiThemePresetColorMode(preset);
  let colorTheme = presetMode ?? storedColorTheme;
  activeUiTheme = syncActiveUiThemeToColorTheme(colorTheme, activeUiTheme);
  if (colorTheme !== storedColorTheme) {
    localStorage.setItem('fixer-color-theme', colorTheme);
  }
  cachedInitialUiAppearance = { colorTheme, activeUiTheme };
  return cachedInitialUiAppearance;
}

export function createUiThemeCssVariables(tokens, colorTheme = 'dark') {
  const normalized = normalizeUiThemeTokens(tokens);
  const result = {};
  UI_THEME_TOKEN_DEFINITIONS.forEach((token) => {
    result[token.cssVar] = normalized[token.key];
  });
  result['--fw-color-primary-2'] = normalized.primaryButton;
  result['--fw-color-success-text'] = normalized.success;
  result['--fw-color-warning-text'] = normalized.warning;
  result['--fw-color-danger-text'] = normalized.danger;
  const isLight = normalizeColorThemeMode(colorTheme) === 'light';
  result['--fw-color-primary-soft'] = `${normalized.accent}${isLight ? '11' : '1A'}`;
  result['--fw-color-primary-border'] = `${normalized.accent}${isLight ? '33' : '66'}`;
  result['--fw-color-selection'] = `${normalized.accent}${isLight ? '13' : '1F'}`;
  result['--fw-color-selection-bar'] = `${normalized.accent}${isLight ? '66' : 'CC'}`;
  return result;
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

export function getThemePresetPalette(preset) {
  const tokens = preset?.tokens ?? {};
  return [tokens.appBg, tokens.panelBg, tokens.accent, tokens.primaryButton, tokens.menuActive].map((value) => normalizeHexColor(value, '#000000'));
}
