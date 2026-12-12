create or replace function public.is_rpg_admin()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') = 'rpg_admin', false);
$$;

revoke all on function public.is_rpg_admin() from public, anon, authenticated;
grant execute on function public.is_rpg_admin() to authenticated;

create table public.game_systems (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null
    check (char_length(btrim(name)) between 1 and 120),
  description text,
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ruleset_versions (
  id uuid primary key default gen_random_uuid(),
  game_system_id uuid not null
    references public.game_systems (id) on delete restrict,
  version_key text not null
    check (char_length(btrim(version_key)) between 1 and 80),
  schema_version integer not null default 1
    check (schema_version > 0),
  status text not null default 'draft'
    check (status in ('draft', 'published')),
  system_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(system_data) = 'object'),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ruleset_versions_system_version_key
    unique (game_system_id, version_key),
  constraint ruleset_versions_publication_timestamp
    check (
      (status = 'draft' and published_at is null)
      or (status = 'published' and published_at is not null)
    )
);

create table public.compendium_entries (
  id uuid primary key default gen_random_uuid(),
  ruleset_version_id uuid not null
    references public.ruleset_versions (id) on delete restrict,
  entry_type text not null
    check (entry_type ~ '^[a-z][a-z0-9_]*$'),
  slug text not null
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null
    check (char_length(btrim(name)) between 1 and 160),
  description text,
  system_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(system_data) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint compendium_entries_ruleset_type_slug
    unique (ruleset_version_id, entry_type, slug)
);

create index game_systems_published_slug_idx
  on public.game_systems (slug)
  where is_published;

create index ruleset_versions_system_status_idx
  on public.ruleset_versions (game_system_id, status, version_key);

create index compendium_entries_ruleset_type_name_idx
  on public.compendium_entries (ruleset_version_id, entry_type, name);

create index compendium_entries_search_idx
  on public.compendium_entries
  using gin (to_tsvector('simple', name || ' ' || coalesce(description, '')));

create or replace function public.set_game_system_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger game_systems_set_updated_at
  before update on public.game_systems
  for each row execute function public.set_game_system_updated_at();

create or replace function public.guard_ruleset_version_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  current_status text;
begin
  if tg_op = 'DELETE' then
    select rv.status
      into current_status
      from public.ruleset_versions as rv
      where rv.id = old.id
      for update;

    if not found then
      raise exception 'Ruleset version % does not exist.', old.id
        using errcode = '23503';
    end if;

    if current_status = 'published' then
      raise exception 'Published ruleset versions are immutable.'
        using errcode = '55000';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    select rv.status
      into current_status
      from public.ruleset_versions as rv
      where rv.id = old.id
      for update;

    if not found then
      raise exception 'Ruleset version % does not exist.', old.id
        using errcode = '23503';
    end if;

    if current_status = 'published' then
      raise exception 'Published ruleset versions are immutable.'
        using errcode = '55000';
    end if;
  end if;

  if new.status = 'published' then
    new.published_at := pg_catalog.now();
  else
    new.published_at := null;
  end if;

  if tg_op = 'UPDATE' then
    new.updated_at := pg_catalog.now();
  end if;

  return new;
end;
$$;

create trigger ruleset_versions_guard_mutation
  before insert or update or delete on public.ruleset_versions
  for each row execute function public.guard_ruleset_version_mutation();

create or replace function public.guard_compendium_entry_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  old_version_id uuid;
  new_version_id uuid;
  first_version_id uuid;
  second_version_id uuid;
  first_status text;
  second_status text;
  old_status text;
  new_status text;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    old_version_id := old.ruleset_version_id;
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    new_version_id := new.ruleset_version_id;
  end if;

  if old_version_id is null then
    first_version_id := new_version_id;
  elsif new_version_id is null or old_version_id = new_version_id then
    first_version_id := old_version_id;
  elsif old_version_id < new_version_id then
    first_version_id := old_version_id;
    second_version_id := new_version_id;
  else
    first_version_id := new_version_id;
    second_version_id := old_version_id;
  end if;

  if first_version_id is not null then
    select rv.status
      into first_status
      from public.ruleset_versions as rv
      where rv.id = first_version_id
      for update;

    if not found then
      raise exception 'Ruleset version % does not exist.', first_version_id
        using errcode = '23503';
    end if;
  end if;

  if second_version_id is not null then
    select rv.status
      into second_status
      from public.ruleset_versions as rv
      where rv.id = second_version_id
      for update;

    if not found then
      raise exception 'Ruleset version % does not exist.', second_version_id
        using errcode = '23503';
    end if;
  end if;

  if old_version_id is not null then
    if old_version_id = first_version_id then
      old_status := first_status;
    else
      old_status := second_status;
    end if;
  end if;

  if new_version_id is not null then
    if new_version_id = first_version_id then
      new_status := first_status;
    else
      new_status := second_status;
    end if;
  end if;

  if tg_op in ('UPDATE', 'DELETE') and old_status = 'published' then
    raise exception 'Compendium entries in a published ruleset are immutable.'
      using errcode = '55000';
  end if;

  if tg_op in ('INSERT', 'UPDATE') and new_status = 'published' then
    raise exception 'Compendium entries cannot be added to a published ruleset.'
      using errcode = '55000';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  if tg_op = 'UPDATE' then
    new.updated_at := pg_catalog.now();
  end if;

  return new;
end;
$$;

create trigger compendium_entries_guard_mutation
  before insert or update or delete on public.compendium_entries
  for each row execute function public.guard_compendium_entry_mutation();

alter table public.game_systems enable row level security;
alter table public.ruleset_versions enable row level security;
alter table public.compendium_entries enable row level security;

create policy "Public can read published game systems"
  on public.game_systems for select
  to anon, authenticated
  using (is_published);

create policy "RPG admins can manage game systems"
  on public.game_systems for all
  to authenticated
  using ((select public.is_rpg_admin()))
  with check ((select public.is_rpg_admin()));

create policy "Public can read published rulesets"
  on public.ruleset_versions for select
  to anon, authenticated
  using (
    status = 'published'
    and exists (
      select 1
      from public.game_systems gs
      where gs.id = game_system_id
        and gs.is_published
    )
  );

create policy "RPG admins can manage rulesets"
  on public.ruleset_versions for all
  to authenticated
  using ((select public.is_rpg_admin()))
  with check ((select public.is_rpg_admin()));

create policy "Public can read published compendium entries"
  on public.compendium_entries for select
  to anon, authenticated
  using (
    exists (
      select 1
      from public.ruleset_versions rv
      join public.game_systems gs on gs.id = rv.game_system_id
      where rv.id = ruleset_version_id
        and rv.status = 'published'
        and gs.is_published
    )
  );

create policy "RPG admins can manage compendium entries"
  on public.compendium_entries for all
  to authenticated
  using ((select public.is_rpg_admin()))
  with check ((select public.is_rpg_admin()));

revoke all on table public.game_systems from public, anon, authenticated, service_role;
revoke all on table public.ruleset_versions from public, anon, authenticated, service_role;
revoke all on table public.compendium_entries from public, anon, authenticated, service_role;

grant select on table public.game_systems, public.ruleset_versions, public.compendium_entries
  to anon, authenticated;
grant insert, update, delete on table public.game_systems, public.ruleset_versions, public.compendium_entries
  to authenticated;

revoke all on function public.set_game_system_updated_at() from public, anon, authenticated;
revoke all on function public.guard_ruleset_version_mutation() from public, anon, authenticated;
revoke all on function public.guard_compendium_entry_mutation() from public, anon, authenticated;

insert into public.game_systems (slug, name, is_published)
values
  ('dnd-5e', 'Dungeons & Dragons 5e', true),
  ('tormenta-20', 'Tormenta20', true)
on conflict (slug) do nothing;