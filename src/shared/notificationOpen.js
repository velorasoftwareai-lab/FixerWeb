// Dotknięcie powiadomienia (public/sw.js) zapisuje adres ekranu w pamięci przeglądarki (Cache API).
// Program czyta go po otwarciu i po powrocie na ekran. Dzięki temu działa także na iPhonie,
// gdzie przy zamkniętym programie otwiera się strona główna zamiast podanego adresu.

const CACHE_NAME = 'fixer-open';
const ENTRY_URL = '/__fixer-open';
const MAX_AGE_MS = 5 * 60 * 1000;

export async function takePendingNotificationTarget() {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(CACHE_NAME);
    const response = await cache.match(ENTRY_URL);
    if (!response) return null;
    await cache.delete(ENTRY_URL);
    const data = await response.json();
    if (!data?.hash || typeof data.hash !== 'string') return null;
    if (!Number.isFinite(data.at) || Date.now() - data.at > MAX_AGE_MS) return null;
    return data.hash;
  } catch {
    return null;
  }
}

export async function clearPendingNotificationTarget() {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(CACHE_NAME);
    await cache.delete(ENTRY_URL);
  } catch {
    // brak pamięci podręcznej — nic do sprzątania
  }
}
