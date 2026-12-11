import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

// Gdzie w bazie zapisywane są wartości ze słowników (tabela + kolumna).
// Po zmianie nazwy pozycji w słowniku ta sama zmiana trafia do istniejących rekordów,
// żeby stare zlecenia, sprzęt i zadania nie zostały ze starą nazwą.
export const DICTIONARY_RECORD_TARGETS = {
  service: {
    status: [{ table: 'service_orders', column: 'status' }],
    priority: [{ table: 'service_orders', column: 'priority' }],
    customer_device_category: [{ table: 'service_orders', column: 'customer_device_category' }],
    intake_condition: [{ table: 'service_orders', column: 'intake_condition' }],
    external_service: [{ table: 'service_orders', column: 'external_service' }]
  },
  equipment: {
    category: [{ table: 'equipment', column: 'category' }],
    status: [{ table: 'equipment', column: 'status' }],
    location: [{ table: 'equipment', column: 'location' }]
  },
  config: {
    equipmentConditions: [{ table: 'equipment', column: 'condition' }],
    returnConditions: [{ table: 'rental_items', column: 'condition_in' }, { table: 'rental_items', column: 'condition_out' }]
  },
  clientTypes: [{ table: 'clients', column: 'client_type' }],
  organizerCategories: [{ table: 'organizer_tasks', column: 'category' }],
  workPriority: [
    { table: 'organizer_tasks', column: 'priority' },
    { table: 'projects', column: 'priority' },
    { table: 'project_tasks', column: 'priority' }
  ]
};

export async function renameDictionaryValueInRecords(targets, oldName, newName) {
  const from = String(oldName ?? '').trim();
  const to = String(newName ?? '').trim();
  if (!isSupabaseConfigured || !targets?.length || !from || !to || from === to) return { error: null };
  for (const { table, column } of targets) {
    const { error } = await supabase.from(table).update({ [column]: to }).eq(column, from);
    if (error) return { error: new Error(`Nazwa w słowniku zmieniona, ale nie udało się jej zmienić w istniejących rekordach (${table}): ${error.message}`) };
  }
  return { error: null };
}
