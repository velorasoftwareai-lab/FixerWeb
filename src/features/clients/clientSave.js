import { isSupabaseConfigured } from '../../lib/supabaseClient';
import { createClientRecord, updateClientRecord } from '../../services/clientsService';

// Jedno miejsce zapisu klienta: moduł Klienci, okno wypożyczenia, zlecenia serwisowego i projektu.
export function buildClientPayload(client) {
  return {
    name: String(client.name ?? '').trim(),
    type: client.type,
    client_kind: client.client_kind,
    contact_person: client.contact_person ?? '',
    phone: client.phone,
    email: client.email,
    street: client.street,
    building_number: client.building_number,
    apartment_number: client.apartment_number,
    postal_code: client.postal_code,
    city: client.city,
    country: client.country,
    nip: client.type === 'Firma' ? client.nip : '',
    regon: client.type === 'Firma' ? client.regon : '',
    notes: client.notes
  };
}

export async function saveClientRecord(client) {
  if (!String(client?.name ?? '').trim()) return { data: null, error: new Error('Nazwa klienta jest wymagana.') };
  if (!isSupabaseConfigured) return { data: null, error: new Error('Brak konfiguracji bazy danych Supabase. Dane klientów nie mogą zostać zapisane.') };
  const payload = buildClientPayload(client);
  const result = client.id ? await updateClientRecord(client.id, payload) : await createClientRecord(payload);
  if (result.error) return { data: null, error: result.error };
  return { data: { ...client, ...payload, ...(result.data ?? {}) }, error: null };
}
