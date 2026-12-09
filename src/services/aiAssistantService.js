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
