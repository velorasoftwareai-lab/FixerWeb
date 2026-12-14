import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

// Historia zmian zrobionych przez asystenta AI (serwer MCP „fixer-mcp”, migracja 054).
// Tylko odczyt: zapisuje ją wyłącznie funkcja na serwerze, z programu nie da się jej zmienić.
export async function fetchAiActivity(limit = 100) {
  if (!isSupabaseConfigured) return { data: [], error: null, local: true };
  const { data, error } = await supabase
    .from('ai_activity_log')
    .select('id, created_at, tool, table_name, action, summary, before_data, after_data')
    .order('created_at', { ascending: false })
    .limit(limit);
  const missingTable = error && /ai_activity_log|does not exist|schema cache/i.test(error.message ?? '');
  return { data: data ?? [], error: missingTable ? null : error, missingTable: Boolean(missingTable), local: false };
}

const FIELD_LABELS = {
  title: 'tytuł', description: 'opis', status: 'status', priority: 'priorytet', due_date: 'termin', reminder_at: 'przypomnienie',
  completed_date: 'data zakończenia', completed_at: 'zakończono', planned_return_date: 'termin zwrotu', notes: 'uwagi', content: 'treść',
  planned_date: 'planowany termin', name: 'nazwa', phone: 'telefon', email: 'e-mail', street: 'ulica', building_number: 'nr budynku',
  postal_code: 'kod pocztowy', city: 'miasto', nip: 'NIP', contact_person: 'osoba kontaktowa', type: 'rodzaj', start_at: 'początek',
  end_at: 'koniec', all_day: 'cały dzień', location: 'miejsce'
};

function formatValue(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'tak' : 'nie';
  const textValue = typeof value === 'object' ? JSON.stringify(value) : String(value).replace(/<[^>]+>/g, ' ');
  return textValue.length > 120 ? `${textValue.slice(0, 120)}…` : textValue;
}

// Zmiany pól „przed → po” do pokazania w Ustawieniach.
export function describeAiChange(entry) {
  if (entry?.action !== 'update' || !entry.after_data || Array.isArray(entry.before_data)) return [];
  return Object.keys(entry.after_data).map((key) => ({
    field: FIELD_LABELS[key] ?? key,
    before: formatValue(entry.before_data?.[key]),
    after: formatValue(entry.after_data[key])
  }));
}

// Ustawienia asystenta zapisane w app_settings (klucz „ai_assistant”):
// report_time — godzina porannego raportu na czacie (i Telegramie), domyślnie 08:30;
// assistant_user_id — konto „Fixer”, którym asystent pisze na czacie (ukryte na listach osób);
// recipient_user_id — osoba, do której asystent pisze (nie dostaje już powiadomienia „Plan na dziś”).
export const AI_SETTINGS_KEY = 'ai_assistant';
export const DEFAULT_REPORT_TIME = '08:30';

export const REPORT_TIME_OPTIONS = Array.from({ length: (12 - 5) * 4 + 1 }, (_, index) => {
  const minutes = 5 * 60 + index * 15;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
});

let aiSettingsPromise = null;

export function fetchAiAssistantSettings({ force = false } = {}) {
  if (!isSupabaseConfigured) return Promise.resolve({ data: {}, error: null, local: true });
  if (!aiSettingsPromise || force) {
    aiSettingsPromise = supabase
      .from('app_settings')
      .select('setting_value')
      .eq('setting_key', AI_SETTINGS_KEY)
      .maybeSingle()
      .then(({ data, error }) => ({ data: data?.setting_value && typeof data.setting_value === 'object' ? data.setting_value : {}, error }))
      .catch((error) => ({ data: {}, error }));
  }
  return aiSettingsPromise;
}

export async function saveAiReportTime(reportTime) {
  if (!isSupabaseConfigured) return { data: null, error: new Error('Brak połączenia z bazą danych.') };
  const current = await fetchAiAssistantSettings({ force: true });
  if (current.error) return { data: null, error: current.error };
  const next = { ...current.data, report_time: reportTime };
  const { error } = await supabase
    .from('app_settings')
    .upsert({ setting_key: AI_SETTINGS_KEY, setting_value: next, updated_at: new Date().toISOString() }, { onConflict: 'setting_key' });
  aiSettingsPromise = null;
  return { data: error ? null : next, error };
}
