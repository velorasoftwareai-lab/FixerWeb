import { Briefcase, CalendarDays, LayoutDashboard, MessageSquare, Package, Settings, Users, Wrench, ClipboardList, StickyNote } from 'lucide-react';

export const modules = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'clients', label: 'Klienci', icon: Users },
  { id: 'equipment', label: 'Magazyn', icon: Package },
  { id: 'rentals', label: 'Wypożyczenia', icon: ClipboardList },
  { id: 'service', label: 'Serwis', icon: Wrench },
  { id: 'projects', label: 'Zadania i projekty', icon: Briefcase },
  { id: 'notes', label: 'Notatki', icon: StickyNote },
  { id: 'chat', label: 'Czat', icon: MessageSquare },
  { id: 'calendar', label: 'Kalendarz', icon: CalendarDays },
  { id: 'settings', label: 'Ustawienia', icon: Settings }
];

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
