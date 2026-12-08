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
  const [error, setError] = useState('');
  const update = (key, value) => { setForm((current) => ({ ...current, [key]: value })); if (key === 'title') setError(''); };
  const submit = () => {
    if (!form.title.trim()) { setError('Wpisz tytuł zadania.'); return; }
    onSave({ ...form, reminder_at: form.reminder_at ? new Date(form.reminder_at).toISOString() : null, due_date: form.due_date || null });
  };
  return <ResizableModalFrame
    className="organizer-task-modal service-card"
    storageKey="fixer-organizer-task-card"
    defaultSize={{ width: 760, height: 520 }}
    minSize={{ width: 560, height: 400 }}
    eyebrow={task ? 'Zadanie' : 'Nowe zadanie'}
    title={form.title || 'Nowe zadanie'}
    onClose={onClose}
    footer={<><ButtonSecondary className="phone-hide" onClick={onClose}>Anuluj</ButtonSecondary><ButtonPrimary onClick={submit}><Save size={16} />Zapisz</ButtonPrimary></>}
  >
    <div className="service-card-body">
      <div className="service-card-form">
        <section className="service-card-section">
          <div className="service-card-grid">
            <FormField className="sc-span-4" label="Tytuł" required error={error}><AppInput autoFocus={!task} value={form.title} onChange={(e) => update('title', e.target.value)} placeholder="Co trzeba zrobić?" /></FormField>
            <FormField label="Status"><AppSelect value={normalizeWorkStatus(form.status)} onChange={(e) => update('status', e.target.value)}>{WORK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</AppSelect></FormField>
            <FormField label="Priorytet"><AppSelect value={normalizeWorkPriority(form.priority)} onChange={(e) => update('priority', e.target.value)}>{workPriorities.map((p) => <option key={p} value={p}>{p}</option>)}</AppSelect></FormField>
            <FormField label="Termin wykonania"><AppInput type="date" value={form.due_date ?? ''} onChange={(e) => update('due_date', e.target.value)} /></FormField>
            <FormField label="Przypomnienie"><AppInput type="datetime-local" value={form.reminder_at} onChange={(e) => update('reminder_at', e.target.value)} /></FormField>
            <FormField label="Kategoria"><AppSelect value={form.category} onChange={(e) => update('category', e.target.value)}><option value="">Brak kategorii</option>{categories.map((c) => <option key={c} value={c}>{c}</option>)}</AppSelect></FormField>
            <FormField label="Dotyczy"><AppSelect value={form.linked_module} onChange={(e) => update('linked_module', e.target.value)}><option value="">Nie dotyczy</option><option value="service">Serwisu</option><option value="rental">Wypożyczenia</option><option value="client">Klienta</option><option value="equipment">Sprzętu</option></AppSelect></FormField>
            {form.linked_module ? <FormField className="sc-span-2" label="Którego? (numer lub nazwa)"><AppInput value={form.linked_label} onChange={(e) => update('linked_label', e.target.value)} placeholder="np. SER/2026/12/08" /></FormField> : <span className="sc-span-2" />}
          </div>
        </section>
        <section className="service-card-section">
          <FormField label="Opis"><AppTextarea rows={5} value={form.description} onChange={(e) => update('description', e.target.value)} placeholder="Szczegóły, notatki, instrukcje" /></FormField>
        </section>
      </div>
    </div>
  </ResizableModalFrame>;
}
