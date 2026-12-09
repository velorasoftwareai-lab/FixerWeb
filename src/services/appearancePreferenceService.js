import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { normalizeUiAppearance } from '../app/uiTheme.js';

/*
 * Wygląd (tryb + kolor akcentu) zapisany na koncie użytkownika, żeby był taki sam
 * na każdym komputerze i telefonie. Bez nowej tabeli: korzysta z istniejącej
 * user_table_preferences (RLS: każdy widzi tylko swoje wiersze), wiersz
 * table_key = 'ui-appearance', wartość w kolumnie column_widths (jsonb).
 */
const APPEARANCE_KEY = 'ui-appearance';

async function getUserId() {
  if (!isSupabaseConfigured) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

export async function fetchAccountAppearance() {
  const userId = await getUserId();
  if (!userId) return { data: null, error: null };
  const { data, error } = await supabase
    .from('user_table_preferences')
    .select('column_widths')
    .eq('user_id', userId)
    .eq('table_key', APPEARANCE_KEY)
    .maybeSingle();
  if (error || !data?.column_widths) return { data: null, error };
  return { data: normalizeUiAppearance(data.column_widths), error: null };
}

export async function saveAccountAppearance(appearance) {
  const userId = await getUserId();
  if (!userId) return { error: null };
  const { error } = await supabase
    .from('user_table_preferences')
    .upsert({
      user_id: userId,
      table_key: APPEARANCE_KEY,
      visible_columns: [],
      column_order: [],
      column_widths: normalizeUiAppearance(appearance),
      updated_at: new Date().toISOString()
    }, { onConflict: 'user_id,table_key' });
  return { error };
}
