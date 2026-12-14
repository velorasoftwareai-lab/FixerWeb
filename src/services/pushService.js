// Powiadomienia na telefonie i komputerze (push), także przy zamkniętym programie. Wzór: Velora.
// Urządzenie zapisuje się w bazie (push_subscribe), rodzaje w push_preferences,
// a wysyła je funkcja Supabase „push-send” (supabase/057_push_notifications.sql).
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

export const PUSH_KINDS = [
  { id: 'chat', label: 'Czat', description: 'Nowa wiadomość do Ciebie, w czacie ogólnym lub w kanale.' },
  { id: 'assigned', label: 'Przypisane zadania', description: 'Ktoś przypisał Ci zadanie.' },
  { id: 'mention', label: 'Wzmianki @', description: 'Ktoś oznaczył Cię @ w komentarzu do zadania.' },
  { id: 'service_ready', label: 'Serwis gotowy do odbioru', description: 'Zlecenie zmieniło status na „Gotowe do odbioru”.' },
  { id: 'calendar', label: 'Wydarzenia z kalendarza', description: 'Przypomnienie godzinę przed wydarzeniem.' },
  { id: 'summary', label: 'Poranne podsumowanie', description: 'O 8:00 w dni robocze: zwroty, serwis, zadania i wydarzenia na dziś.' },
  { id: 'summary_overdue', label: 'W podsumowaniu także rzeczy po terminie', description: 'Wypożyczenia, serwis i zadania po terminie.', parent: 'summary' }
];

export const DEFAULT_PUSH_PREFERENCES = Object.fromEntries(PUSH_KINDS.map((kind) => [kind.id, true]));

function keyToBytes(key) {
  const padded = key + '='.repeat((4 - (key.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export function isIphone() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isHomeScreenApp() {
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
}

function isPushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function currentSubscription() {
  const registration = await navigator.serviceWorker.getRegistration('/');
  return registration ? registration.pushManager.getSubscription() : null;
}

/** Stan na tym urządzeniu: unsupported | needs-app | denied | off | on */
export async function getPushDeviceState() {
  if (!isSupabaseConfigured) return 'unsupported';
  if (!isPushSupported()) return isIphone() && !isHomeScreenApp() ? 'needs-app' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const subscription = await currentSubscription();
  if (!subscription) return 'off';
  // Zapisane dla tej osoby? (Na wspólnym urządzeniu mógł być ktoś inny.)
  const { data } = await supabase.rpc('push_is_subscribed', { check_endpoint: subscription.endpoint });
  return data ? 'on' : 'off';
}

async function getPublicKey() {
  const { data, error } = await supabase.functions.invoke('push-send', { body: { action: 'key' } });
  if (error || typeof data?.publicKey !== 'string') throw new Error('Nie udało się pobrać klucza powiadomień.');
  return data.publicKey;
}

export async function turnOnPush() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const publicKey = await getPublicKey();
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  await navigator.serviceWorker.ready;
  const subscription = (await registration.pushManager.getSubscription())
    ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }));
  const json = subscription.toJSON();
  const { error } = await supabase.rpc('push_subscribe', {
    new_endpoint: subscription.endpoint,
    new_p256dh: json.keys?.p256dh ?? '',
    new_auth: json.keys?.auth ?? ''
  });
  if (error) throw error;
  await registration.showNotification('Powiadomienia włączone', {
    body: 'Powiadomienia z Fixera będą przychodzić na to urządzenie.',
    icon: '/icons/icon-192.png'
  });
  return 'on';
}

export async function turnOffPush() {
  const subscription = await currentSubscription();
  if (subscription) {
    await supabase.rpc('push_unsubscribe', { old_endpoint: subscription.endpoint });
    await subscription.unsubscribe();
  }
  return 'off';
}

export async function fetchPushPreferences(userId) {
  if (!isSupabaseConfigured || !userId) return { data: { ...DEFAULT_PUSH_PREFERENCES }, error: null };
  const { data, error } = await supabase.from('push_preferences').select('*').eq('user_id', userId).maybeSingle();
  if (error) return { data: { ...DEFAULT_PUSH_PREFERENCES }, error };
  const merged = { ...DEFAULT_PUSH_PREFERENCES };
  PUSH_KINDS.forEach((kind) => { if (typeof data?.[kind.id] === 'boolean') merged[kind.id] = data[kind.id]; });
  return { data: merged, error: null };
}

export async function savePushPreferences(userId, preferences) {
  const row = { user_id: userId, updated_at: new Date().toISOString() };
  PUSH_KINDS.forEach((kind) => { row[kind.id] = preferences[kind.id] !== false; });
  const { error } = await supabase.from('push_preferences').upsert(row, { onConflict: 'user_id' });
  return { error };
}
