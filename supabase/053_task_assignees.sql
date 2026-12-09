-- 053: Osoba odpowiedzialna w Zadaniach i projektach (praca zespołowa).
-- Tylko DODAJE kolumny (bez kasowania i bez zmian istniejących danych).
-- Bezpieczne do ponownego uruchomienia.

alter table public.organizer_tasks
  add column if not exists assignee_id uuid references public.profiles(id) on delete set null;

alter table public.project_tasks
  add column if not exists assignee_id uuid references public.profiles(id) on delete set null;

alter table public.projects
  add column if not exists owner_id uuid references public.profiles(id) on delete set null;

create index if not exists idx_organizer_tasks_assignee on public.organizer_tasks(assignee_id);
create index if not exists idx_project_tasks_assignee   on public.project_tasks(assignee_id);
create index if not exists idx_projects_owner           on public.projects(owner_id);

notify pgrst, 'reload schema';
