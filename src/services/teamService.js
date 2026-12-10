import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

// Zespół = aktywne konta (profiles). Używane do „osoby odpowiedzialnej” w zadaniach i projektach.
export function getMemberDisplayName(member) {
  return member?.full_name?.trim() || member?.username?.trim() || member?.email?.split('@')[0] || 'Użytkownik';
}

export function getMemberInitials(member) {
  const name = getMemberDisplayName(member);
  const parts = name.split(/\s+/).filter(Boolean);
  // Jedno słowo → jedna litera („Mariusz” → M), imię i nazwisko → dwie (JK). Tak samo w całym programie.
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : name.slice(0, 1);
  return letters.toUpperCase();
}

export async function fetchTeamMembers() {
  if (!isSupabaseConfigured) return { data: [], error: null, local: true };
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, username, full_name, user_color, is_active')
    .eq('is_active', true)
    .order('full_name', { ascending: true });
  if (error) return { data: [], error };
  return { data: (data ?? []).map((row) => ({ ...row, user_color: row.user_color || '#2563EB' })), error: null };
}

// Czy baza ma kolumny z migracji 053 (osoba odpowiedzialna). Bez nich pola osoby są ukryte.
let assigneeSupportPromise = null;
export function checkAssigneeSupport() {
  if (!isSupabaseConfigured) return Promise.resolve(false);
  if (!assigneeSupportPromise) {
    assigneeSupportPromise = supabase
      .from('organizer_tasks')
      .select('assignee_id')
      .limit(1)
      .then(({ error }) => !error)
      .catch(() => false);
  }
  return assigneeSupportPromise;
}

export async function getCurrentUserId() {
  if (!isSupabaseConfigured) return null;
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.user?.id ?? null;
  } catch {
    return null;
  }
}

// Wzmianka „@Imię Nazwisko” albo „@Imię” albo „@login” w treści komentarza.
export function getMentionTokens(member) {
  const tokens = new Set();
  const name = member?.full_name?.trim();
  if (name) {
    tokens.add(name.toLowerCase());
    tokens.add(name.split(/\s+/)[0].toLowerCase());
  }
  if (member?.username?.trim()) tokens.add(member.username.trim().toLowerCase());
  if (member?.email) tokens.add(member.email.split('@')[0].toLowerCase());
  return [...tokens].filter((token) => token.length >= 2);
}

export function textMentionsMember(text, member) {
  const lower = String(text ?? '').toLowerCase();
  if (!lower.includes('@')) return false;
  return getMentionTokens(member).some((token) => {
    let index = lower.indexOf(`@${token}`);
    while (index !== -1) {
      const next = lower.charAt(index + token.length + 1);
      if (!next || !/[\p{L}\p{N}_]/u.test(next)) return true;
      index = lower.indexOf(`@${token}`, index + 1);
    }
    return false;
  });
}
