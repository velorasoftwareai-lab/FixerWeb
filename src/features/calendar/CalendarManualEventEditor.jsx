import React, { useRef, useState } from 'react';
import { Bell, Save, Trash2 } from 'lucide-react';
import { AppInput, AppTextarea, ColorSwatchPicker, ButtonPrimary, ButtonSecondary, FormField, AppNotice } from '../../design-system';
import { CALENDAR_EVENT_COLORS, addCalendarDays, addCalendarInputMinutes, calendarInputDayDistance, toCalendarDate, toCalendarDateTimeInputValue, toIsoDateValue } from './calendarHelpers.js';
import { getLocalIsoDate } from '../rentals/rentalHelpers.jsx';
import { ResizableModalFrame } from '../../shared/floatingModal.jsx';

export function CalendarManualEventEditor({ event, initialDate, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(() => {
    const allDay = event?.all_day !== false;
    const fallbackDate = initialDate || getLocalIsoDate();
    const inputStartAt = toCalendarDateTimeInputValue(event?.start_at) || `${fallbackDate}T09:00`;
    const inputEndAt = toCalendarDateTimeInputValue(event?.end_at);
    const startAt = allDay ? `${inputStartAt.slice(0, 10)}T00:00` : inputStartAt;
    const endAt = allDay
      ? `${(inputEndAt || inputStartAt).slice(0, 10)}T23:59`
      : (inputEndAt || addCalendarInputMinutes(startAt, 60));
    return {
      title: event?.title ?? '',
      description: event?.description ?? '',
      start_at: startAt,
      end_at: endAt,
      all_day: allDay,
      location: event?.location ?? '',
      color: event?.color ?? '#14b8a6'
    };
  });
  const [formError, setFormError] = useState('');
  // Blokada wielokrotnego zapisu: kolejne kliknięcia „Zapisz”, zanim baza odpowie, nic nie robią
  // (na telefonie przy wolnym połączeniu każde stuknięcie dodawało osobny, identyczny wpis).
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const update = (key, value) => {
    setFormError('');
    setForm((current) => ({ ...current, [key]: value }));
  };
  const updateStart = (value) => {
    setFormError('');
    setForm((current) => {
      if (current.all_day) {
        const dayDistance = calendarInputDayDistance(current.start_at, current.end_at);
        const nextStart = toCalendarDate(value);
        const nextEndDate = nextStart ? toIsoDateValue(addCalendarDays(nextStart, dayDistance)) : value;
        return { ...current, start_at: `${value}T00:00`, end_at: `${nextEndDate}T23:59` };
      }
      const oldStart = toCalendarDate(current.start_at);
      const oldEnd = toCalendarDate(current.end_at);
      const duration = oldStart && oldEnd && oldEnd > oldStart ? oldEnd - oldStart : 60 * 60 * 1000;
      const nextStart = toCalendarDate(value);
      return { ...current, start_at: value, end_at: nextStart ? toCalendarDateTimeInputValue(new Date(nextStart.getTime() + duration)) : current.end_at };
    });
  };
  const updateEnd = (value) => {
    setFormError('');
    setForm((current) => ({ ...current, end_at: current.all_day ? `${value}T23:59` : value }));
  };
  const toggleAllDay = (allDay) => {
    setFormError('');
    setForm((current) => {
      const startDate = current.start_at.slice(0, 10) || getLocalIsoDate();
      const endDate = current.end_at.slice(0, 10) || startDate;
      return {
        ...current,
        all_day: allDay,
        start_at: `${startDate}T${allDay ? '00:00' : '09:00'}`,
        end_at: `${endDate}T${allDay ? '23:59' : (endDate === startDate ? '10:00' : '17:00')}`
      };
    });
  };
  const submit = async () => {
    if (savingRef.current) return;
    if (!form.title.trim()) { setFormError('Tytuł wydarzenia jest wymagany.'); return; }
    if (!form.start_at || !form.end_at) { setFormError('Podaj datę rozpoczęcia i zakończenia.'); return; }
    const start = toCalendarDate(form.start_at);
    const end = toCalendarDate(form.end_at);
    if (!start || !end) { setFormError('Podany termin jest nieprawidłowy.'); return; }
    if (end < start) { setFormError('Koniec wydarzenia nie może być wcześniejszy niż jego początek.'); return; }
    setFormError('');
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave({ ...event, ...form, start_at: start.toISOString(), end_at: end.toISOString() });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return <ResizableModalFrame
    className="calendar-event-modal"
    storageKey="fixer-calendar-event-modal-v2"
    defaultSize={{ width: 680, height: 460 }}
    minSize={{ width: 520, height: 410 }}
    eyebrow="Kalendarz"
    title={event ? 'Wydarzenie ręczne' : 'Nowe wydarzenie'}
    onClose={onClose}
    footer={<><ButtonSecondary className="phone-hide" onClick={onClose}>Anuluj</ButtonSecondary>{event && <ButtonSecondary className="danger-action" onClick={() => onDelete(event)}><Trash2 size={15} />Usuń</ButtonSecondary>}<ButtonPrimary onClick={submit} disabled={saving}><Save size={16} />{saving ? 'Zapisywanie…' : 'Zapisz'}</ButtonPrimary></>}
  >
    <div className="calendar-event-form">
      {formError && <AppNotice variant="error" className="service-form-notice">{formError}</AppNotice>}
      <FormField label="Tytuł" required><AppInput autoFocus value={form.title} onChange={(event) => update('title', event.target.value)} /></FormField>
      <label className="settings-check calendar-all-day-check"><input type="checkbox" checked={form.all_day} onChange={(event) => toggleAllDay(event.target.checked)} />Wydarzenie całodniowe</label>
      <div className="calendar-event-form-row">
        <FormField label={form.all_day ? 'Data rozpoczęcia' : 'Start'} required>
          <AppInput type={form.all_day ? 'date' : 'datetime-local'} value={form.all_day ? form.start_at.slice(0, 10) : form.start_at} onChange={(event) => updateStart(event.target.value)} />
        </FormField>
        <FormField label={form.all_day ? 'Data zakończenia' : 'Koniec'} required hint={form.all_day ? 'Dzień zakończenia jest wliczony w wydarzenie.' : ''}>
          <AppInput type={form.all_day ? 'date' : 'datetime-local'} min={form.all_day ? form.start_at.slice(0, 10) : form.start_at} value={form.all_day ? form.end_at.slice(0, 10) : form.end_at} onChange={(event) => updateEnd(event.target.value)} />
        </FormField>
      </div>
      <div className="calendar-event-form-row calendar-event-compact-row">
        <FormField label="Miejsce"><AppInput value={form.location} onChange={(event) => update('location', event.target.value)} /></FormField>
        <FormField label="Kolor">
          <div className="calendar-event-color-control">
            <ColorSwatchPicker options={CALENDAR_EVENT_COLORS} value={form.color} onChange={(value) => update('color', value)} label="Kolor wydarzenia" />
            <AppInput className="system-color-input" type="color" value={form.color} onChange={(event) => update('color', event.target.value)} aria-label="Własny kolor wydarzenia" title="Własny kolor" />
          </div>
        </FormField>
      </div>
      <FormField label="Opis"><AppTextarea className="calendar-event-description" resizeKey="fixer:textarea:calendar:description" value={form.description} onChange={(event) => update('description', event.target.value)} /></FormField>
      <div className="calendar-event-notification-note"><Bell size={15} /><span>{form.all_day ? 'Powiadomienie pojawi się w dniu wydarzenia.' : 'Powiadomienie pojawi się przed rozpoczęciem wydarzenia.'}</span></div>
    </div>
  </ResizableModalFrame>;
}
