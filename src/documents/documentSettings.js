import { APP_SETTING_KEYS, getAppSetting, persistAppSetting, setAppSettingCache } from '../services/appSettingsService';
import { DEFAULT_DOCUMENT_NUMBERING, DEFAULT_DOCUMENT_SETTINGS, DEFAULT_DOCUMENT_TEMPLATES, DOCUMENT_TEMPLATE_OPTIONS, RENTAL_AGREEMENT_TEMPLATE_KEY, normalizeRentalAgreementTemplate } from './documentTemplates.js';

export function normalizeDocumentNumbering(value, fallback) {
  return {
    prefix: String(value?.prefix ?? fallback.prefix).trim().toUpperCase() || fallback.prefix,
    format: String(value?.format ?? fallback.format).trim() || fallback.format,
    padding: Math.max(1, Number(value?.padding ?? fallback.padding) || fallback.padding)
  };
}

export function normalizeDocumentSettings(settings) {
  const templates = { ...DEFAULT_DOCUMENT_SETTINGS.templates, ...(settings?.templates ?? {}) };
  Object.keys(templates).forEach((key) => {
    if (!DOCUMENT_TEMPLATE_OPTIONS.includes(templates[key])) templates[key] = 'Standardowy';
  });
  return {
    templates,
    documentTemplates: {
      ...DEFAULT_DOCUMENT_TEMPLATES,
      ...(settings?.documentTemplates ?? {}),
      [RENTAL_AGREEMENT_TEMPLATE_KEY]: normalizeRentalAgreementTemplate(settings?.documentTemplates?.[RENTAL_AGREEMENT_TEMPLATE_KEY])
    },
    numbering: Object.fromEntries(Object.entries(DEFAULT_DOCUMENT_NUMBERING).map(([key, fallback]) => [
      key,
      normalizeDocumentNumbering(settings?.numbering?.[key], fallback)
    ]))
  };
}

export function getDocumentSettings() {
  const stored = getAppSetting(APP_SETTING_KEYS.documentSettings);
  return normalizeDocumentSettings(stored ?? DEFAULT_DOCUMENT_SETTINGS);
}

export function saveDocumentSettings(settings) {
  const normalized = normalizeDocumentSettings(settings);
  setAppSettingCache(APP_SETTING_KEYS.documentSettings, normalized);
  return normalized;
}

export async function persistDocumentSettings(settings) {
  const normalized = saveDocumentSettings(settings);
  return persistAppSetting(APP_SETTING_KEYS.documentSettings, normalized);
}

export function formatDocumentNumber(settings, sequence, date = new Date()) {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = String(date.getFullYear());
  const nr = String(sequence).padStart(Number(settings.padding) || 3, '0');
  const parts = { PREFIX: settings.prefix, NR: nr, DD: day, MM: month, YYYY: year };
  return String(settings.format || DEFAULT_DOCUMENT_NUMBERING.service.format)
    .split('/')
    .map((part) => parts[part] ?? part)
    .join('/');
}
