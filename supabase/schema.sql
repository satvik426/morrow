create table notes (
  id text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  data jsonb not null,
  updated_at bigint not null,
  synced_at timestamptz not null default now()
);

alter table notes enable row level security;

create policy "own notes" on notes for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create function touch_synced_at() returns trigger language plpgsql as $$
begin new.synced_at = now(); return new; end $$;

create trigger notes_touch before update on notes
  for each row execute function touch_synced_at();

create index notes_user_synced on notes (user_id, synced_at);
