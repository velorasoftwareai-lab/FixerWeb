import { ArrowLeftToLine, ArrowRightFromLine, Boxes, Briefcase, CalendarDays, LayoutDashboard, ListPlus, MessageSquare, Package, Settings, UserPlus, Users, Wrench, ClipboardList, StickyNote } from 'lucide-react';

// Kolejność i grupy menu. `path` = adres strony (#/wypozyczenia), `short` = podpis w dolnym pasku telefonu.
// `phoneTab` = miejsce w dolnym pasku telefonu (1 = pierwsze od lewej); bez niego moduł jest pod „Więcej”.
export const modules = [
  { id: 'dashboard', label: 'Pulpit', short: 'Pulpit', path: 'pulpit', icon: LayoutDashboard, group: null, phoneTab: 1 },
  { id: 'rentals', label: 'Wypożyczenia', short: 'Wypożycz.', path: 'wypozyczenia', icon: ClipboardList, group: 'Praca' },
  { id: 'service', label: 'Serwis', short: 'Serwis', path: 'serwis', icon: Wrench, group: 'Praca', phoneTab: 3 },
  { id: 'equipment', label: 'Magazyn', short: 'Magazyn', path: 'magazyn', icon: Package, group: 'Praca' },
  { id: 'clients', label: 'Klienci', short: 'Klienci', path: 'klienci', icon: Users, group: 'Praca' },
  { id: 'projects', label: 'Zadania i projekty', short: 'Zadania', path: 'zadania', icon: Briefcase, group: 'Organizacja', phoneTab: 4 },
  { id: 'calendar', label: 'Kalendarz', short: 'Kalendarz', path: 'kalendarz', icon: CalendarDays, group: 'Organizacja' },
  { id: 'notes', label: 'Notatki', short: 'Notatki', path: 'notatki', icon: StickyNote, group: 'Organizacja' },
  { id: 'chat', label: 'Czat', short: 'Czat', path: 'czat', icon: MessageSquare, group: 'Organizacja', phoneTab: 2 },
  { id: 'settings', label: 'Ustawienia', short: 'Ustawienia', path: 'ustawienia', icon: Settings, group: 'System' }
];

// „+ Nowy” w górnym pasku i szybkie akcje w wyszukiwarce (Ctrl+K). Ta sama lista w obu miejscach.
export const CREATE_ACTIONS = [
  { id: 'rental', label: 'Nowe wypożyczenie', hint: 'wydanie sprzętu klientowi', icon: ArrowRightFromLine, moduleId: 'rentals', intent: { type: 'rentals', action: 'create' } },
  { id: 'return', label: 'Przyjmij zwrot', hint: 'aktywne wypożyczenia', icon: ArrowLeftToLine, moduleId: 'rentals', intent: { type: 'rentals', filter: 'all' } },
  { id: 'service', label: 'Nowe zlecenie serwisowe', hint: 'przyjęcie sprzętu do naprawy', icon: Wrench, moduleId: 'service', intent: { type: 'service', action: 'create' } },
  { id: 'client', label: 'Nowy klient', hint: 'firma albo osoba prywatna', icon: UserPlus, moduleId: 'clients', intent: { type: 'clients', action: 'create' } },
  { id: 'equipment', label: 'Nowy sprzęt', hint: 'pozycja w magazynie', icon: Boxes, moduleId: 'equipment', intent: { type: 'equipment', action: 'create' } },
  { id: 'task', label: 'Nowe zadanie', hint: 'zadanie do wykonania', icon: ListPlus, moduleId: 'projects', intent: { type: 'projects', action: 'create-task' } }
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
