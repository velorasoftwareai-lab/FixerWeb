
export const demoUser = { name: 'Mariusz', role: 'Administrator', email: 'admin@fixer.local' };
export const DEFAULT_USER_COLOR = '#2563EB';

export function normalizeUserColor(value) {
  const raw = String(value ?? '').trim();
  return /^#([0-9a-f]{6})$/i.test(raw) ? raw.toUpperCase() : DEFAULT_USER_COLOR;
}

export function getReadableTextColor(backgroundColor) {
  const hex = normalizeUserColor(backgroundColor).slice(1);
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  const luminance = [r, g, b].map((channel) => (
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  ));
  const relativeLuminance = 0.2126 * luminance[0] + 0.7152 * luminance[1] + 0.0722 * luminance[2];
  return relativeLuminance > 0.48 ? '#0F172A' : '#FFFFFF';
}

export function getCurrentCommentAuthor(user) {
  const profileName = String(user?.profile?.full_name ?? '').trim();
  const email = String(user?.email ?? user?.profile?.email ?? '').trim();
  const fallbackName = String(user?.name ?? '').trim();
  return {
    user_id: user?.id ?? user?.profile?.id ?? null,
    author: profileName || email || fallbackName || 'Operator',
    user_color: normalizeUserColor(user?.profile?.user_color)
  };
}
