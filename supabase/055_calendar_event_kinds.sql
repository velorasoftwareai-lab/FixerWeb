-- 055: Kalendarz — rodzaje wpisów ręcznych (urlop, blokada czasu, informacja, dzień wolny firmy) i osoba.
-- Tylko DODAJE dwie kolumny (bez kasowania i bez zmian istniejących danych).
-- Istniejące wydarzenia dostają rodzaj 'event' (zwykłe wydarzenie), więc wyglądają tak jak dotąd.
-- Bezpieczne do ponownego uruchomienia.

alter table public.calendar_events
  add column if not exists kind text not null default 'event';

alter table public.calendar_events
  add column if not exists person_id uuid references public.profiles(id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'calendar_events_kind_check') then
    alter table public.calendar_events
      add constraint calendar_events_kind_check check (kind in ('event', 'info', 'vacation', 'block', 'day_off'));
  end if;
end $$;

create index if not exists idx_calendar_events_person on public.calendar_events(person_id);

notify pgrst, 'reload schema';
