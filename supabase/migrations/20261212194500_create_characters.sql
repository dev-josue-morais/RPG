create table public.character_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null
    references public.profiles (id) on delete restrict,
  name text not null
    check (char_length(btrim(name)) between 1 and 120),
  description text
    check (description is null or char_length(description) <= 2000),
  appearance text
    check (appearance is null or char_length(appearance) <= 5000),
  background text
    check (background is null or char_length(background) <= 10000),
  race text
    check (race is null or char_length(btrim(race)) between 1 and 100),
  character_class text
    check (character_class is null or char_length(btrim(character_class)) between 1 and 100),
  level integer,
  attributes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(attributes) = 'object'),
  current_hp integer,
  maximum_hp integer,
  defense integer,
  experience integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.campaign_characters (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null
    references public.campaigns (id) on delete cascade,
  template_id uuid
    references public.character_templates (id) on delete set null,
  owner_id uuid not null
    references public.profiles (id) on delete restrict,
  name text not null
    check (char_length(btrim(name)) between 1 and 120),
  race text
    check (race is null or char_length(btrim(race)) between 1 and 100),
  character_class text
    check (character_class is null or char_length(btrim(character_class)) between 1 and 100),
  level integer,
  attributes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(attributes) = 'object'),
  current_hp integer,
  maximum_hp integer,
  defense integer,
  experience integer,
  notes text
    check (notes is null or char_length(notes) <= 10000),
  status text not null default 'active'
    check (status in ('active', 'inactive', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index character_templates_owner_created_idx
  on public.character_templates (owner_id, created_at desc, id desc);

create index campaign_characters_campaign_created_idx
  on public.campaign_characters (campaign_id, created_at, id);

create index campaign_characters_owner_created_idx
  on public.campaign_characters (owner_id, created_at desc, id desc);

create index campaign_characters_template_idx
  on public.campaign_characters (template_id)
  where template_id is not null;

create or replace function public.set_character_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger character_templates_set_updated_at
  before update on public.character_templates
  for each row execute function public.set_character_updated_at();

create trigger campaign_characters_set_updated_at
  before update on public.campaign_characters
  for each row execute function public.set_character_updated_at();

create or replace function public.guard_character_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.owner_id is distinct from old.owner_id then
    raise exception 'The owner of a character cannot be changed.'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

create trigger character_templates_guard_owner
  before update on public.character_templates
  for each row execute function public.guard_character_owner();

create trigger campaign_characters_guard_owner
  before update on public.campaign_characters
  for each row execute function public.guard_character_owner();

create or replace function public.validate_campaign_character_template()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.template_id is not null then
    perform 1
      from public.character_templates as ct
      where ct.id = new.template_id
        and ct.owner_id = new.owner_id;

    if not found then
      raise exception 'The character template is not available to this owner.'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger campaign_characters_validate_template
  before insert or update of template_id, owner_id
  on public.campaign_characters
  for each row execute function public.validate_campaign_character_template();

alter table public.character_templates enable row level security;
alter table public.campaign_characters enable row level security;

create policy "Owners can read their character templates"
  on public.character_templates for select
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "Users can create their character templates"
  on public.character_templates for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "Owners can update their character templates"
  on public.character_templates for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "Owners can delete their character templates"
  on public.character_templates for delete
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "Campaign members can read campaign characters"
  on public.campaign_characters for select
  to authenticated
  using (
    exists (
      select 1
      from public.campaign_members as cm
      where cm.campaign_id = campaign_characters.campaign_id
        and cm.user_id = (select auth.uid())
    )
  );

create policy "Members can create their campaign characters"
  on public.campaign_characters for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.campaign_members as cm
      where cm.campaign_id = campaign_characters.campaign_id
        and cm.user_id = (select auth.uid())
    )
  );

create policy "Owners can update characters in their campaigns"
  on public.campaign_characters for update
  to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.campaign_members as cm
      where cm.campaign_id = campaign_characters.campaign_id
        and cm.user_id = (select auth.uid())
    )
  )
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.campaign_members as cm
      where cm.campaign_id = campaign_characters.campaign_id
        and cm.user_id = (select auth.uid())
    )
  );

create policy "Owners can delete their campaign characters"
  on public.campaign_characters for delete
  to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1
      from public.campaign_members as cm
      where cm.campaign_id = campaign_characters.campaign_id
        and cm.user_id = (select auth.uid())
    )
  );

revoke all on table public.character_templates, public.campaign_characters
  from public, anon, authenticated, service_role;

grant select on table public.character_templates, public.campaign_characters
  to authenticated;

grant insert (
  owner_id,
  name,
  description,
  appearance,
  background,
  race,
  character_class,
  level,
  attributes,
  current_hp,
  maximum_hp,
  defense,
  experience
) on public.character_templates to authenticated;

grant update (
  name,
  description,
  appearance,
  background,
  race,
  character_class,
  level,
  attributes,
  current_hp,
  maximum_hp,
  defense,
  experience
) on public.character_templates to authenticated;

grant delete on table public.character_templates to authenticated;

grant insert (
  campaign_id,
  template_id,
  owner_id,
  name,
  race,
  character_class,
  level,
  attributes,
  current_hp,
  maximum_hp,
  defense,
  experience,
  notes,
  status
) on public.campaign_characters to authenticated;

grant update (
  name,
  race,
  character_class,
  level,
  attributes,
  current_hp,
  maximum_hp,
  defense,
  experience,
  notes,
  status
) on public.campaign_characters to authenticated;

grant delete on table public.campaign_characters to authenticated;

revoke all on function public.set_character_updated_at()
  from public, anon, authenticated;
revoke all on function public.guard_character_owner()
  from public, anon, authenticated;
revoke all on function public.validate_campaign_character_template()
  from public, anon, authenticated;
