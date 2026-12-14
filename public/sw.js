// Fixer: powiadomienia na telefonie także przy zamkniętym programie (wzór: Velora).
// Ten plik tylko pokazuje powiadomienie i po dotknięciu otwiera właściwy ekran.
// Niczego nie zapisuje i nie zmienia sposobu ładowania stron (brak pamięci podręcznej).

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

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || '/';
  const target = new URL(raw, self.location.origin);
  // Otwieramy tylko ekrany tego programu.
  const hash = target.origin === self.location.origin ? target.hash : '';
  const path = `/${hash}`;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && 'focus' in client) {
          // Program już otwarty: przełącz ekran bez przeładowania.
          client.postMessage({ type: 'fixer-open', hash });
          return client.focus();
        }
      }
      return self.clients.openWindow(path);
    })
  );
});
