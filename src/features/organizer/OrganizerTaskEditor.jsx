import React, { useState } from 'react';
import { Save } from 'lucide-react';
import { AppInput, AppSelect, AppTextarea, ButtonPrimary, ButtonSecondary, FormField } from '../../design-system';
import { WORK_STATUSES, getDefaultWorkPriority, normalizeWorkPriority, normalizeWorkStatus } from '../../services/projectsService';
import { DEFAULT_WORK_PRIORITIES } from '../../services/workDictionariesService';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';

export function OrganizerTaskEditor({ task, categories, workPriorities = DEFAULT_WORK_PRIORITIES, onClose, onSave }) {
  const [form, setForm] = useState(() => ({
    title: task?.title ?? '',
    description: task?.description ?? '',
    status: normalizeWorkStatus(task?.status) || WORK_STATUSES[0],
    priority: normalizeWorkPriority(task?.priority) || getDefaultWorkPriority(),
    due_date: task?.due_date ?? '',
    reminder_at: task?.reminder_at ? String(task.reminder_at).slice(0, 16) : '',
    category: task?.category ?? '',
    linked_module: task?.linked_module ?? '',
    linked_label: task?.linked_label ?? '',
    ...(task ? { id: task.id, localId: task.localId, archived: task.archived, completed_date: task.completed_date, created_at: task.created_at } : {})
  }));
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = () => {
    if (!form.title.trim()) { alert('Tytuł zadania jest wymagany.'); return; }
    onSave({ ...form, reminder_at: form.reminder_at ? new Date(form.reminder_at).toISOString() : null, due_date: form.due_date || null });
  };
  return <ResizableModalFrame
    className="organizer-task-modal"
    storageKey="fixer-organizer-task-modal"
    defaultSize={{ width: 760, height: 560 }}
    minSize={{ width: 560, height: 420 }}
    eyebrow="Zadania i projekty"
    title={form.title || 'Nowe zadanie'}
    onClose={onClose}
    footer={<><ButtonSecondary onClick={onClose}>Anuluj</ButtonSecondary><ButtonPrimary onClick={submit}><Save size={16} />Zapisz</ButtonPrimary></>}
  >
    <div className="organizer-task-fields organizer-task-compact-form">
      <FormField label="Tytuł *"><AppInput value={form.title} onChange={(e) => update('title', e.target.value)} placeholder="Co trzeba zrobić?" /></FormField>
      <FormField label="Opis"><AppTextarea resizeKey="fixer:ui-resize:organizer-task-editor:description" value={form.description} onChange={(e) => update('description', e.target.value)} rows={3} placeholder="Opcjonalne szczegóły, notatki, instrukcje..." /></FormField>
      <div className="organizer-task-meta-grid">
        <div className="organizer-task-meta-column">
          <FormField label="Status"><AppSelect value={normalizeWorkStatus(form.status)} onChange={(e) => update('status', e.target.value)}>{WORK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</AppSelect></FormField>
          <FormField label="Priorytet"><AppSelect value={normalizeWorkPriority(form.priority)} onChange={(e) => update('priority', e.target.value)}>{workPriorities.map((p) => <option key={p} value={p}>{p}</option>)}</AppSelect></FormField>
          <FormField label="Kategoria"><AppSelect value={form.category} onChange={(e) => update('category', e.target.value)}><option value="">Brak kategorii</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</AppSelect></FormField>
        </div>
        <div className="organizer-task-meta-column">
          <FormField label="Termin wykonania"><AppInput type="date" value={form.due_date} onChange={(e) => update('due_date', e.target.value)} /></FormField>
          <FormField label="Przypomnienie"><AppInput type="datetime-local" value={form.reminder_at} onChange={(e) => update('reminder_at', e.target.value)} /></FormField>
          <FormField label="Powiązanie z modułem"><AppSelect value={form.linked_module} onChange={(e) => update('linked_module', e.target.value)}><option value="">Brak</option><option value="service">Serwis</option><option value="rental">Wypożyczenie</option><option value="client">Klient</option><option value="equipment">Sprzęt</option></AppSelect></FormField>
        </div>
      </div>
      {form.linked_module && <FormField label="Opis powiązania"><AppInput value={form.linked_label} onChange={(e) => update('linked_label', e.target.value)} placeholder="np. numer zlecenia" /></FormField>}
    </div>
  </ResizableModalFrame>;
}
