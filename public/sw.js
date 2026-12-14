// Fixer: powiadomienia na telefonie także przy zamkniętym programie (wzór: Velora).
// Ten plik tylko pokazuje powiadomienie i po dotknięciu otwiera właściwą pozycję.
// Nie zmienia sposobu ładowania stron (brak pamięci podręcznej stron).
//
// Po dotknięciu adres ekranu (np. #/zadania/zadanie-<id>) jest też zapisywany w Cache API
// (src/shared/notificationOpen.js). Program sam go odczyta po otwarciu — to obejście błędu iOS,
// w którym openWindow przy zamkniętym programie otwiera stronę główną zamiast podanego adresu.

const OPEN_CACHE = 'fixer-open';
const OPEN_ENTRY = '/__fixer-open';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Fixer', {
      body: data.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url: typeof data.url === 'string' ? data.url : '/' }
    })
  );
});

async function rememberTarget(hash) {
  try {
    const cache = await caches.open(OPEN_CACHE);
    await cache.put(OPEN_ENTRY, new Response(JSON.stringify({ hash, at: Date.now() }), {
      headers: { 'Content-Type': 'application/json' }
    }));
  } catch {
    // bez pamięci podręcznej zostaje zwykłe otwarcie adresu
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || '/';
  const target = new URL(raw, self.location.origin);
  // Otwieramy tylko ekrany tego programu.
  const hash = target.origin === self.location.origin ? target.hash : '';
  const path = `/${hash}`;

  event.waitUntil((async () => {
    if (hash) await rememberTarget(hash);
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
        // Program już otwarty: przełącz ekran bez przeładowania.
        client.postMessage({ type: 'fixer-open', hash });
        try {
          return await client.focus();
        } catch {
          return undefined;
        }
      }
    }
    return self.clients.openWindow(path);
  })());
});
