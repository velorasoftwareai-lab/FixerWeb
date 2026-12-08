import { Briefcase, CalendarDays, LayoutDashboard, MessageSquare, Package, Settings, Users, Wrench, ClipboardList, StickyNote } from 'lucide-react';

// Kolejność i grupy menu. `path` = adres strony (#/wypozyczenia), `short` = podpis w dolnym pasku telefonu.
export const modules = [
  { id: 'dashboard', label: 'Pulpit', short: 'Pulpit', path: 'pulpit', icon: LayoutDashboard, group: null, phoneTab: true },
  { id: 'rentals', label: 'Wypożyczenia', short: 'Wypożycz.', path: 'wypozyczenia', icon: ClipboardList, group: 'Praca', phoneTab: true },
  { id: 'service', label: 'Serwis', short: 'Serwis', path: 'serwis', icon: Wrench, group: 'Praca', phoneTab: true },
  { id: 'equipment', label: 'Magazyn', short: 'Magazyn', path: 'magazyn', icon: Package, group: 'Praca' },
  { id: 'clients', label: 'Klienci', short: 'Klienci', path: 'klienci', icon: Users, group: 'Praca' },
  { id: 'projects', label: 'Zadania i projekty', short: 'Zadania', path: 'zadania', icon: Briefcase, group: 'Organizacja', phoneTab: true },
  { id: 'calendar', label: 'Kalendarz', short: 'Kalendarz', path: 'kalendarz', icon: CalendarDays, group: 'Organizacja' },
  { id: 'notes', label: 'Notatki', short: 'Notatki', path: 'notatki', icon: StickyNote, group: 'Organizacja' },
  { id: 'chat', label: 'Czat', short: 'Czat', path: 'czat', icon: MessageSquare, group: 'Organizacja' },
  { id: 'settings', label: 'Ustawienia', short: 'Ustawienia', path: 'ustawienia', icon: Settings, group: 'System' }
];

export function getModuleByPath(path) {
  return modules.find((module) => module.path === path) ?? null;
}

export const MODULE_VIEW_PERMISSIONS = Object.fromEntries(modules.map((module) => [module.id, `${module.id}.view`]));

export function getFirstAllowedModule(hasPermission) {
  return modules.find((module) => hasPermission(MODULE_VIEW_PERMISSIONS[module.id]))?.id ?? null;
}

export const BACKUP_TABLE_LABELS = {
  clients: 'Klienci',
  equipment: 'Sprzęt',
  rentals: 'Wypożyczenia',
  rental_items: 'Pozycje wypożyczeń',
  service_orders: 'Serwis',
  service_order_progress: 'Postępy serwisowe',
  service_order_attachments: 'Załączniki serwisu',
  equipment_dictionaries: 'Słowniki sprzętu',
  service_dictionaries: 'Słowniki serwisu',
  client_types: 'Statusy klientów',
  calendar_manual_events: 'Wydarzenia kalendarza',
  organizer_categories: 'Kategorie zadań',
  organizer_tasks: 'Zadania',
  organizer_task_comments: 'Komentarze zadań',
  projects: 'Projekty',
  project_tasks: 'Zadania projektów',
  project_task_sections: 'Sekcje zadań projektów',
  project_task_comments: 'Komentarze zadań projektów',
  calendar_events: 'Wydarzenia kalendarza',
  notes: 'Notatki',
  app_settings: 'Ustawienia firmy i wzory umów',
  profiles: 'Użytkownicy',
  user_permissions: 'Uprawnienia użytkowników',
  user_table_preferences: 'Układ tabel użytkowników',
  chat_conversations: 'Rozmowy czatu',
  chat_conversation_members: 'Uczestnicy rozmów',
  chat_messages: 'Wiadomości czatu',
  chat_read_state: 'Stan przeczytania czatu'
};

export function formatBackupTableLabel(table) {
  return BACKUP_TABLE_LABELS[table] ?? table;
}

export function normalizeModuleNavigation(moduleId, intent = null) {
  if (moduleId === 'documents') {
    return {
      moduleId: 'settings',
      intent: { ...(intent ?? {}), type: 'settings', section: 'documents' }
    };
  }
  if (moduleId !== 'organizer') return { moduleId, intent };
  return {
    moduleId: 'projects',
    intent: intent ? { ...intent, type: intent.type === 'organizer' ? 'projects' : intent.type, legacySource: 'organizer' } : null
  };
}
