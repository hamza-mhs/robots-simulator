-- CircuitLab Phase 1: profile, progress and private project documents.
-- Every table is owner-scoped with row-level security; the client is never trusted to filter.
-- Tested against PGlite in tests/rls.test.ts (two users, cross-user reads/writes must fail).

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  created_at timestamptz not null default now()
);

-- One progress document per user (schema 2, same shape as the browser store).
create table if not exists public.progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null check (data ->> 'schema' = '2' and pg_column_size(data) <= 1000000),
  updated_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  kind text not null check (kind in ('circuit')),
  title text not null check (char_length(title) between 1 and 80),
  data jsonb not null check (pg_column_size(data) <= 2000000),
  revision integer not null default 1 check (revision >= 1),
  conflict_of uuid references public.documents (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists documents_owner_updated on public.documents (owner_id, updated_at desc);

alter table public.profiles enable row level security;
alter table public.progress enable row level security;
alter table public.documents enable row level security;

create policy "own profile" on public.profiles for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
create policy "own progress" on public.progress for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Documents: read and delete your own. Inserts/updates go through save_document so the revision
-- check can't be skipped; direct UPDATE is not granted.
create policy "read own documents" on public.documents for select to authenticated using (owner_id = auth.uid());
create policy "delete own documents" on public.documents for delete to authenticated using (owner_id = auth.uid());

revoke all on public.documents from anon, authenticated;
grant select, delete on public.documents to authenticated;
revoke all on public.progress, public.profiles from anon;
grant select, insert, update, delete on public.progress, public.profiles to authenticated;

-- Save with optimistic concurrency. p_id null → create (revision 1).
-- Stale p_expected_revision → the incoming data is stored as a separate conflict copy; nothing is
-- overwritten. Returns the row that now holds the caller's data plus a status.
-- SECURITY DEFINER so clients need no INSERT/UPDATE grant at all; ownership is therefore checked
-- explicitly against auth.uid() in every statement below.
create or replace function public.save_document(p_id uuid, p_kind text, p_title text, p_data jsonb, p_expected_revision integer)
returns table (id uuid, revision integer, status text)
language plpgsql security definer set search_path = public, pg_temp as $$
declare cur public.documents;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if p_id is null then
    return query insert into public.documents (owner_id, kind, title, data) values (auth.uid(), p_kind, p_title, p_data)
      returning documents.id, documents.revision, 'created'::text;
    return;
  end if;
  select * into cur from public.documents d where d.id = p_id and d.owner_id = auth.uid() for update;
  if not found then raise exception 'document not found' using errcode = 'P0002'; end if;
  if cur.revision <> p_expected_revision then
    return query insert into public.documents (owner_id, kind, title, data, conflict_of)
      values (auth.uid(), cur.kind, left(cur.title || ' (conflict copy)', 80), p_data, cur.id)
      returning documents.id, documents.revision, 'conflict'::text;
    return;
  end if;
  return query update public.documents d set data = p_data, title = coalesce(p_title, d.title), revision = d.revision + 1, updated_at = now()
    where d.id = p_id and d.owner_id = auth.uid() returning d.id, d.revision, 'saved'::text;
end $$;

revoke execute on function public.save_document(uuid, text, text, jsonb, integer) from public, anon;
grant execute on function public.save_document(uuid, text, text, jsonb, integer) to authenticated;
