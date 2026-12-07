import { APP_SETTING_KEYS, getAppSetting, persistAppSetting, setAppSettingCache } from '../services/appSettingsService';
import { getStoredJson } from '../shared/storage.js';

export const RENTAL_NUMBERING_STORAGE_KEY = 'fixer-rental-numbering';
export const DEFAULT_RENTAL_NUMBERING = {
  prefix: 'WYP',
  format: 'PREFIX/NR/DD/MM/YYYY',
  padding: 3,
  defaultReturnDays: 7,
  currency: 'zł'
};
export const RENTAL_NUMBER_FORMATS = [
  { value: 'PREFIX/NR/DD/MM/YYYY', label: 'WYP/nr/DD/MM/RRRR' },
  { value: 'PREFIX/YYYY/MM/NR', label: 'WYP/RRRR/MM/nr' },
  { value: 'PREFIX/YYYY/NR', label: 'WYP/RRRR/nr' }
];
export const CONFIG_DICTIONARY_STORAGE_KEY = 'fixer-config-dictionaries';
export const DEFAULT_CONFIG_DICTIONARIES = {
  equipmentConditions: ['Nowy', 'Bardzo dobry', 'Dobry', 'Do kontroli', 'Uszkodzony', 'Wycofany'],
  rentalTypes: ['Płatne', 'Bezpłatne', 'Wewnętrzne'],
  returnConditions: ['Sprawny', 'Uszkodzony', 'Brak akcesoriów', 'Wymaga kontroli', 'Serwis']
};

export function getRentalNumberingSettings() {
  const stored = getAppSetting(APP_SETTING_KEYS.rentalNumbering) ?? DEFAULT_RENTAL_NUMBERING;
  return {
    ...DEFAULT_RENTAL_NUMBERING,
    ...stored,
    prefix: String(stored.prefix ?? DEFAULT_RENTAL_NUMBERING.prefix).trim() || DEFAULT_RENTAL_NUMBERING.prefix
  };
}

export function saveRentalNumberingSettings(settings) {
  const next = {
    ...DEFAULT_RENTAL_NUMBERING,
    ...settings,
    prefix: String(settings.prefix ?? '').trim().toUpperCase() || DEFAULT_RENTAL_NUMBERING.prefix
  };
  setAppSettingCache(APP_SETTING_KEYS.rentalNumbering, next);
  return next;
}

export async function persistRentalNumberingSettings(settings) {
  const next = saveRentalNumberingSettings(settings);
  return persistAppSetting(APP_SETTING_KEYS.rentalNumbering, next);
}

export function formatRentalNumber(settings, sequence, date = new Date()) {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String(date.getFullYear());
  const nr = String(sequence).padStart(Number(settings.padding) || 3, '0');
  const parts = {
    PREFIX: settings.prefix || DEFAULT_RENTAL_NUMBERING.prefix,
    NR: nr,
    DD: day,
    MM: month,
    YYYY: year
  };
  return (settings.format || DEFAULT_RENTAL_NUMBERING.format)
    .split('/')
    .map((part) => parts[part] ?? part)
    .join('/');
}

export function getNextRentalSequence(rentalsList, settings) {
  const formatParts = (settings.format || DEFAULT_RENTAL_NUMBERING.format).split('/');
  const nrIndex = formatParts.indexOf('NR');
  const prefixIndex = formatParts.indexOf('PREFIX');
  const expectedPrefix = settings.prefix || DEFAULT_RENTAL_NUMBERING.prefix;
  return (rentalsList ?? []).reduce((max, rental) => {
    const parts = String(rental?.rental_number ?? '').split('/');
    if (nrIndex < 0 || prefixIndex < 0 || parts[prefixIndex] !== expectedPrefix) return max;
    return Math.max(max, Number(parts[nrIndex]) || 0);
  }, 0) + 1;
}

export function generateNextRentalNumber(rentalsList, settings = getRentalNumberingSettings()) {
  return formatRentalNumber(settings, getNextRentalSequence(rentalsList, settings));
}

export function normalizeConfigDictionary(key, value) {
  const fallback = DEFAULT_CONFIG_DICTIONARIES[key] ?? [];
  const rows = Array.isArray(value) ? value : fallback.map((name) => ({ name, active: true }));
  const normalized = rows
    .map((item) => typeof item === 'string' ? { name: item, active: true } : { name: String(item?.name ?? '').trim(), active: item?.active !== false })
    .filter((item) => item.name);
  return normalized.length ? normalized : fallback.map((name) => ({ name, active: true }));
}

export function getConfigDictionaries() {
  const saved = getStoredJson(CONFIG_DICTIONARY_STORAGE_KEY, {});
  return Object.fromEntries(Object.keys(DEFAULT_CONFIG_DICTIONARIES).map((key) => [key, normalizeConfigDictionary(key, saved[key])]));
}

export function saveConfigDictionaries(next) {
  const normalized = Object.fromEntries(Object.keys(DEFAULT_CONFIG_DICTIONARIES).map((key) => [key, normalizeConfigDictionary(key, next[key])]));
  localStorage.setItem(CONFIG_DICTIONARY_STORAGE_KEY, JSON.stringify(normalized));
  return normalized;
}

export function getActiveConfigDictionaryNames(key) {
  return normalizeConfigDictionary(key, getConfigDictionaries()[key]).filter((item) => item.active).map((item) => item.name);
}
