import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

/*
 * Stan powiadomień w dzwonku (przeczytane i wyczyszczone) zapisany na koncie
 * użytkownika, żeby wyczyszczone powiadomienia nie wracały po ponownym
 * uruchomieniu programu ani na innym urządzeniu. Bez nowej tabeli: korzysta
 * z istniejącej user_table_preferences (RLS: każdy widzi tylko swoje wiersze),
 * wiersz table_key = 'notifications-state', wartość w kolumnie column_widths
 * (jsonb): { read: { id: data }, deleted: { id: data } }.
 */
const NOTIFICATIONS_STATE_KEY = 'notifications-state';

function normalizeMap(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result = {};
  Object.entries(value).forEach(([id, stamp]) => {
    if (id && typeof stamp === 'string') result[id] = stamp;
  });
  return result;
}

export function normalizeNotificationState(value) {
  return { read: normalizeMap(value?.read), deleted: normalizeMap(value?.deleted) };
}

async function getUserId() {
  if (!isSupabaseConfigured) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

export async function fetchAccountNotificationState() {
  const userId = await getUserId();
  if (!userId) return { data: null, error: null };
  const { data, error } = await supabase
    .from('user_table_preferences')
    .select('column_widths')
    .eq('user_id', userId)
    .eq('table_key', NOTIFICATIONS_STATE_KEY)
    .maybeSingle();
  if (error) return { data: null, error };
  return { data: normalizeNotificationState(data?.column_widths), error: null };
}

export async function saveAccountNotificationState(state) {
  const userId = await getUserId();
  if (!userId) return { error: null };
  const { error } = await supabase
    .from('user_table_preferences')
    .upsert({
      user_id: userId,
      table_key: NOTIFICATIONS_STATE_KEY,
      visible_columns: [],
      column_order: [],
      column_widths: normalizeNotificationState(state),
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id,table_key' });
  return { error };
}
