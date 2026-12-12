alter table public.ruleset_versions
  add constraint ruleset_versions_id_game_system_id_key
  unique (id, game_system_id);

create table public.worlds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null
    references public.profiles (id) on delete restrict,
  name text not null
    check (char_length(btrim(name)) between 1 and 120),
  description text
    check (description is null or char_length(btrim(description)) between 1 and 2000),
  lore text
    check (lore is null or char_length(lore) <= 20000),
  ambience text
    check (ambience is null or char_length(btrim(ambience)) between 1 and 120),
  genre text
    check (genre is null or char_length(btrim(genre)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint worlds_id_owner_id_key unique (id, owner_id)
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null,
  owner_id uuid not null
    references public.profiles (id) on delete restrict,
  name text not null
    check (char_length(btrim(name)) between 1 and 120),
  description text
    check (description is null or char_length(btrim(description)) between 1 and 2000),
  game_system_id uuid not null
    references public.game_systems (id) on delete restrict,
  ruleset_version_id uuid not null,
  opening_scene text
    check (opening_scene is null or char_length(opening_scene) <= 10000),
  narrative_style text not null
    check (char_length(btrim(narrative_style)) between 1 and 80),
  difficulty text not null default 'normal'
    check (difficulty in ('easy', 'normal', 'hard', 'deadly')),
  language text not null default 'pt-BR'
    check (language ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
  status text not null default 'preparation'
    check (status in ('preparation', 'active', 'paused', 'completed')),
  started_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaigns_world_owner_fkey
    foreign key (world_id, owner_id)
    references public.worlds (id, owner_id) on delete restrict,
  constraint campaigns_ruleset_system_fkey
    foreign key (ruleset_version_id, game_system_id)
    references public.ruleset_versions (id, game_system_id) on delete restrict,
  constraint campaigns_started_at_status_check
    check (status = 'preparation' or started_at is not null)
);

create table public.campaign_members (
  campaign_id uuid not null
    references public.campaigns (id) on delete cascade,
  user_id uuid not null
    references public.profiles (id) on delete cascade,
  member_role text not null default 'player'
    check (member_role in ('owner', 'player')),
  joined_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);

create index worlds_owner_created_idx
  on public.worlds (owner_id, created_at desc, id desc);

create index campaigns_world_created_idx
  on public.campaigns (world_id, created_at desc, id desc);

create index campaigns_owner_created_idx
  on public.campaigns (owner_id, created_at desc, id desc);

create index campaign_members_user_campaign_idx
  on public.campaign_members (user_id, campaign_id);

create or replace function public.set_world_campaign_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger worlds_set_updated_at
  before update on public.worlds
  for each row execute function public.set_world_campaign_updated_at();

create trigger campaigns_set_updated_at
  before update on public.campaigns
  for each row execute function public.set_world_campaign_updated_at();

create or replace function public.guard_world_campaign_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'The owner of a world or campaign cannot be changed.'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger worlds_guard_owner
  before update on public.worlds
  for each row execute function public.guard_world_campaign_owner();

create trigger campaigns_guard_owner
  before update on public.campaigns
  for each row execute function public.guard_world_campaign_owner();

create or replace function public.guard_campaign_ruleset_and_start()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  selected_ruleset_is_published boolean;
begin
  if tg_op = 'INSERT'
    or new.game_system_id is distinct from old.game_system_id
    or new.ruleset_version_id is distinct from old.ruleset_version_id then
    select exists (
      select 1
      from public.game_systems as gs
      join public.ruleset_versions as rv
        on rv.game_system_id = gs.id
      where gs.id = new.game_system_id
        and gs.is_published
        and rv.id = new.ruleset_version_id
        and rv.status = 'published'
    )
    into selected_ruleset_is_published;

    if not selected_ruleset_is_published then
      raise exception 'Campaigns require a published game system and ruleset version.'
        using errcode = '23514';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'active' then
      new.started_at := pg_catalog.now();
    else
      new.started_at := null;
    end if;
    return new;
  end if;

  if old.started_at is not null then
    if new.status = 'preparation' then
      raise exception 'A started campaign cannot return to preparation.'
        using errcode = '55000';
    end if;
    if new.game_system_id is distinct from old.game_system_id
      or new.ruleset_version_id is distinct from old.ruleset_version_id then
      raise exception 'A campaign ruleset cannot be changed after the campaign starts.'
        using errcode = '55000';
    end if;
    new.started_at := old.started_at;
  elsif new.status in ('paused', 'completed') then
    raise exception 'A campaign must be started before it can be paused or completed.'
      using errcode = '55000';
  elsif new.status = 'active' then
    new.started_at := pg_catalog.now();
  else
    new.started_at := null;
  end if;

  return new;
end;
$$;

create trigger campaigns_guard_ruleset_and_start
  before insert or update of game_system_id, ruleset_version_id, status
  on public.campaigns
  for each row execute function public.guard_campaign_ruleset_and_start();

create or replace function public.add_campaign_owner_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.campaign_members (campaign_id, user_id, member_role)
  values (new.id, new.owner_id, 'owner');
  return new;
end;
$$;

create trigger campaigns_add_owner_member
  after insert on public.campaigns
  for each row execute function public.add_campaign_owner_member();

alter table public.worlds enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_members enable row level security;

create policy "Owners can read their worlds"
  on public.worlds for select
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "Users can create their own worlds"
  on public.worlds for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "Owners can update their worlds"
  on public.worlds for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Owners can delete their worlds"
  on public.worlds for delete
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "Campaign members can read campaigns"
  on public.campaigns for select
  to authenticated
  using (
    exists (
      select 1
      from public.campaign_members as cm
      where cm.campaign_id = id
        and cm.user_id = (select auth.uid())
    )
  );

create policy "World owners can create campaigns"
  on public.campaigns for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.worlds as w
      where w.id = world_id
        and w.owner_id = (select auth.uid())
    )
  );

create policy "Campaign owners can update campaigns"
  on public.campaigns for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Campaign owners can delete campaigns"
  on public.campaigns for delete
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "Members can read their own memberships"
  on public.campaign_members for select
  to authenticated
  using (user_id = (select auth.uid()));

revoke all on table public.worlds, public.campaigns, public.campaign_members
  from public, anon, authenticated, service_role;

grant select on table public.worlds, public.campaigns
  to authenticated;

grant insert (owner_id, name, description, lore, ambience, genre)
  on public.worlds to authenticated;

grant update (name, description, lore, ambience, genre)
  on public.worlds to authenticated;

grant delete on table public.worlds to authenticated;

grant insert (
  world_id,
  owner_id,
  name,
  description,
  game_system_id,
  ruleset_version_id,
  opening_scene,
  narrative_style,
  difficulty,
  language,
  status
) on public.campaigns to authenticated;

grant update (
  name,
  description,
  game_system_id,
  ruleset_version_id,
  opening_scene,
  narrative_style,
  difficulty,
  language,
  status
) on public.campaigns to authenticated;

grant delete on table public.campaigns to authenticated;
grant select on table public.campaign_members to authenticated;

revoke all on function public.set_world_campaign_updated_at()
  from public, anon, authenticated;
revoke all on function public.guard_world_campaign_owner()
  from public, anon, authenticated;
revoke all on function public.guard_campaign_ruleset_and_start()
  from public, anon, authenticated;
revoke all on function public.add_campaign_owner_member()
  from public, anon, authenticated;
