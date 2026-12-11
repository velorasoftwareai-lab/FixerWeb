import { APP_SETTING_KEYS, persistAppSetting } from './appSettingsService';

export const DEFAULT_EQUIPMENT_CATEGORIES = ['Kamera', 'Obiektyw', 'Audio', 'Mikser Video', 'Streaming', 'Oświetlenie', 'Komputer', 'Akcesoria', 'Zestaw'];
export const DEFAULT_EQUIPMENT_STATUSES = ['Dostępny', 'Wypożyczony', 'Rezerwacja', 'Serwis', 'Uszkodzony', 'Wycofany', 'Składnik zestawu'];
export const DEFAULT_EQUIPMENT_LOCATIONS = ['Magazyn'];

const storageKey = 'fixer-equipment-dictionaries';
const columns = 'id, dictionary_type, name, sort_order, created_at, updated_at';

function defaultsByType(type) {
  if (type === 'status') return DEFAULT_EQUIPMENT_STATUSES;
  if (type === 'location') return DEFAULT_EQUIPMENT_LOCATIONS;
  return DEFAULT_EQUIPMENT_CATEGORIES;
}

function readLocal() {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (parsed && Array.isArray(parsed.category) && Array.isArray(parsed.status)) {
      return { category: parsed.category, status: parsed.status, location: Array.isArray(parsed.location) ? parsed.location : DEFAULT_EQUIPMENT_LOCATIONS };
    }
  } catch {}
  return { category: DEFAULT_EQUIPMENT_CATEGORIES, status: DEFAULT_EQUIPMENT_STATUSES, location: DEFAULT_EQUIPMENT_LOCATIONS };
}

function writeLocal(next) {
  localStorage.setItem(storageKey, JSON.stringify(next));
}

// Słowniki sprzętu są zapisywane w bazie (app_settings, klucz equipment_dictionaries),
// wspólne dla wszystkich urządzeń. localStorage to tylko kopia robocza, którą
// przy starcie programu wypełnia hydrateAppSettings.
async function persist() {
  try {
    await persistAppSetting(APP_SETTING_KEYS.equipmentDictionaries, readLocal());
    return { error: null };
  } catch (error) {
    return { error: error instanceof Error ? error : new Error(String(error?.message ?? error)) };
  }
}

function localRows(type) {
  return readLocal()[type].map((name, index) => ({ id: `${type}-${name}`, dictionary_type: type, name, sort_order: index + 1 }));
}

function addLocal(type, value) {
  const current = readLocal();
  const list = current[type] ?? defaultsByType(type);
  if (!list.some((item) => item.toLowerCase() === value.toLowerCase())) {
    writeLocal({ ...current, [type]: [...list, value] });
  }
}

function updateLocal(id, type, value) {
  const current = readLocal();
  const list = current[type] ?? defaultsByType(type);
  const oldName = String(id).replace(`${type}-`, '');
  const next = list.map((item) => item === oldName ? value : item);
  writeLocal({ ...current, [type]: Array.from(new Set(next)) });
}

function deleteLocal(id, type) {
  const current = readLocal();
  const oldName = String(id).replace(`${type}-`, '');
  const fallback = defaultsByType(type);
  const next = (current[type] ?? fallback).filter((item) => item !== oldName);
  writeLocal({ ...current, [type]: next.length ? next : fallback });
}

// „Domyślne” dodaje brakujące pozycje domyślne na koniec listy, niczego nie usuwa.
function resetLocal(type) {
  const current = readLocal();
  const list = current[type] ?? [];
  const lower = new Set(list.map((item) => item.toLocaleLowerCase('pl')));
  const missing = defaultsByType(type).filter((item) => !lower.has(item.toLocaleLowerCase('pl')));
  writeLocal({ ...current, [type]: [...list, ...missing] });
}

export function getLocalEquipmentDictionaryNames(type) {
  return readLocal()[type] ?? defaultsByType(type);
}

export async function fetchEquipmentDictionary(type) {
  return { data: localRows(type), error: null };
}

export async function addEquipmentDictionaryRecord(type, name) {
  const value = String(name ?? '').trim();
  if (!value) return { error: null };
  addLocal(type, value);
  return persist();
}

export async function updateEquipmentDictionaryRecord(id, type, name) {
  const value = String(name ?? '').trim();
  if (!value) return { error: null };
  updateLocal(id, type, value);
  return persist();
}

export async function deleteEquipmentDictionaryRecord(id, type) {
  deleteLocal(id, type);
  return persist();
}

export async function resetEquipmentDictionaryRecords(type) {
  resetLocal(type);
  return persist();
}
