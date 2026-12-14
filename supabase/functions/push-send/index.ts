// Fixer: wysyła powiadomienia na telefony (push), także przy zamkniętym programie. Wzór: Velora.
//
// Kolejkę powiadomień wypełnia baza (supabase/057_push_notifications.sql): wyzwalacze przy czacie,
// przypisaniu zadania, wzmiance @, serwisie gotowym do odbioru oraz zegar co minutę (wydarzenie
// za godzinę, poranne podsumowanie). Baza budzi tę funkcję; funkcja odbiera kolejkę
// (public.push_claim_outbox — każde powiadomienie tylko raz) i wysyła je na urządzenia.
// Wywołanie z zewnątrz niczego nie ujawnia: najwyżej wyśle to, co i tak czeka w kolejce.
//
// Klucze, którymi Fixer przedstawia się telefonom, funkcja tworzy sama przy pierwszym użyciu
// (tabela push_server_keys), więc nie trzeba ustawiać żadnych sekretów.
// Wdrożenie: verify_jwt wyłączone (wywołuje ją baza bez logowania).

import { createClient } from 'jsr:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const SUBJECT = 'mailto:powiadomienia@fixerweb.pl';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

type Recipient = { id: string; endpoint: string; p256dh: string; auth: string };
type Notice = { title: string; body: string; url: string; tag: string | null; recipients: Recipient[] };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method' }, 405);

  let input: { action?: unknown } = {};
  try {
    input = await request.json();
  } catch {
    input = {};
  }

  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const url = Deno.env.get('SUPABASE_URL');
  if (!serviceKey || !url) return json({ error: 'not-configured' }, 500);

  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // Para kluczy: odczyt albo jednorazowe utworzenie (wygrywa pierwszy zapis).
  async function loadKeys() {
    const read = () => admin.from('push_server_keys').select('public_key, private_key').maybeSingle();
    let { data } = await read();
    if (!data) {
      const fresh = webpush.generateVAPIDKeys();
      await admin.from('push_server_keys').upsert(
        { id: true, public_key: fresh.publicKey, private_key: fresh.privateKey },
        { onConflict: 'id', ignoreDuplicates: true }
      );
      ({ data } = await read());
    }
    return data;
  }

  const keys = await loadKeys();
  if (!keys) return json({ error: 'failed' }, 500);

  // Telefon prosi o klucz publiczny, gdy włącza powiadomienia.
  if (input?.action === 'key') return json({ publicKey: keys.public_key });

  const { data, error } = await admin.rpc('push_claim_outbox');
  if (error) return json({ error: 'failed' }, 500);

  webpush.setVapidDetails(SUBJECT, keys.public_key, keys.private_key);

  const gone: string[] = [];
  let sent = 0;

  for (const notice of (data ?? []) as Notice[]) {
    const payload = JSON.stringify({ title: notice.title, body: notice.body, url: notice.url, tag: notice.tag });
    await Promise.all(notice.recipients.map(async (device) => {
      try {
        await webpush.sendNotification(
          { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
          payload,
          { TTL: 60 * 60 * 24, urgency: 'high' }
        );
        sent += 1;
      } catch (cause) {
        const status = (cause as { statusCode?: number }).statusCode;
        // 404 / 410: urządzenie już nie przyjmuje powiadomień (np. usunięta ikona z ekranu głównego).
        if (status === 404 || status === 410) gone.push(device.id);
      }
    }));
  }

  if (gone.length > 0) await admin.rpc('push_forget', { ids: gone });

  return json({ sent });
});
