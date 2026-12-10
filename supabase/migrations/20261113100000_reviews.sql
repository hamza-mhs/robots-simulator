-- Expert review sign-off for content (spec 09 Phase 6: "content and model review capacity grows with
-- catalog"). An append-only record: who reviewed which version of which item, with what verdict.
--
--   reviewers        people allowed to sign off. Added by an administrator (SQL editor / service role):
--                    there is deliberately no policy that lets a user make themselves a reviewer.
--   content_reviews  one row per sign-off. Anyone can read them (they're shown in the Catalog);
--                    only a listed reviewer can add one, only in their own name; nobody can edit or
--                    delete one through the API (a later review supersedes an earlier one).

create table if not exists public.reviewers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  expertise text not null default '' check (char_length(expertise) <= 200),
  added_at timestamptz not null default now()
);

create table if not exists public.content_reviews (
  id uuid primary key default gen_random_uuid(),
  item_kind text not null check (item_kind in ('lab', 'lesson', 'project', 'workspace')),
  item_id text not null check (item_id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  item_version text not null check (char_length(item_version) between 1 and 40),
  -- set null if the reviewer later deletes their account; the name below keeps the record readable
  reviewer_id uuid references public.reviewers (user_id) on delete set null,
  reviewer_name text not null default '',
  verdict text not null check (verdict in ('approved', 'changes-requested')),
  notes text not null default '' check (char_length(notes) <= 4000),
  created_at timestamptz not null default now()
);
create index if not exists content_reviews_item on public.content_reviews (item_kind, item_id, created_at desc);

alter table public.reviewers enable row level security;
alter table public.content_reviews enable row level security;

create policy "reviewers are public" on public.reviewers for select to anon, authenticated using (true);
create policy "reviews are public" on public.content_reviews for select to anon, authenticated using (true);
create policy "reviewers sign off in their own name" on public.content_reviews for insert to authenticated
  with check (reviewer_id = auth.uid() and exists (select 1 from public.reviewers r where r.user_id = auth.uid()));
-- no update or delete policies: the record is append-only through the API

grant select on public.reviewers to anon, authenticated;
grant select, insert on public.content_reviews to authenticated;
grant select on public.content_reviews to anon;

-- the reviewer's name is copied from public.reviewers when the review is recorded (callers can't choose it)
create or replace function public.content_reviews_name() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  select r.name into new.reviewer_name from public.reviewers r where r.user_id = new.reviewer_id;
  return new;
end $$;
create trigger content_reviews_name before insert on public.content_reviews for each row execute function public.content_reviews_name();

-- The newest review of each item, with the reviewer's name (what the Catalog shows).
create or replace view public.latest_reviews with (security_invoker = true) as
  select distinct on (c.item_kind, c.item_id)
    c.item_kind, c.item_id, c.item_version, c.verdict, c.notes, c.created_at, c.reviewer_name as reviewer, coalesce(r.expertise, '') as expertise
  from public.content_reviews c left join public.reviewers r on r.user_id = c.reviewer_id
  order by c.item_kind, c.item_id, c.created_at desc;
grant select on public.latest_reviews to anon, authenticated;
