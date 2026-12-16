create table public.campaign_inventory_catalog (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  ruleset_version_id uuid not null references public.ruleset_versions (id) on delete restrict,
  compendium_entry_id uuid references public.compendium_entries (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  description text,
  category text not null check (char_length(btrim(category)) between 1 and 80),
  equipment_type text not null check (equipment_type in ('none','weapon','armor','tool','backpack','consumable','currency','survival','special')),
  consumable boolean not null default false,
  weight numeric(12,3) check (weight is null or weight >= 0),
  value numeric(12,2) check (value is null or value >= 0),
  max_initial_quantity integer check (max_initial_quantity is null or max_initial_quantity >= 0),
  is_authorized boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.character_inventory_items (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  character_id uuid not null references public.campaign_characters (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete restrict,
  catalog_item_id uuid references public.campaign_inventory_catalog (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  description text,
  category text not null check (char_length(btrim(category)) between 1 and 80),
  equipment_type text not null check (equipment_type in ('none','weapon','armor','tool','backpack','consumable','currency','survival','special')),
  consumable boolean not null default false,
  weight numeric(12,3) check (weight is null or weight >= 0),
  value numeric(12,2) check (value is null or value >= 0),
  quantity integer not null check (quantity >= 0),
  location text not null check (location in ('equipped','carried','stored')),
  state text not null default 'normal' check (char_length(btrim(state)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint character_inventory_character_campaign_fkey
    foreign key (character_id, campaign_id)
    references public.campaign_characters (id, campaign_id) on delete cascade
);

create table public.character_inventory_events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  character_id uuid not null references public.campaign_characters (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  item_id uuid references public.character_inventory_items (id) on delete set null,
  catalog_item_id uuid references public.campaign_inventory_catalog (id) on delete set null,
  event_type text not null check (event_type in (
    'item_adquirido','item_consumido','item_descartado','item_equipado',
    'item_desequipado','quantidade_alterada','item_transferido','item_guardado'
  )),
  quantity integer not null check (quantity >= 0),
  from_location text,
  to_location text,
  origin text not null check (char_length(btrim(origin)) between 1 and 160),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  idempotency_key text check (idempotency_key is null or char_length(btrim(idempotency_key)) between 1 and 128),
  created_at timestamptz not null default now(),
  unique (campaign_id, character_id, idempotency_key)
);

create index campaign_inventory_catalog_campaign_idx
  on public.campaign_inventory_catalog (campaign_id, is_authorized, name);
create index character_inventory_campaign_character_idx
  on public.character_inventory_items (campaign_id, character_id);
create index character_inventory_events_campaign_character_idx
  on public.character_inventory_events (campaign_id, character_id, created_at desc);

create or replace function public.validate_campaign_inventory_catalog()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  campaign_ruleset uuid;
begin
  select c.ruleset_version_id into campaign_ruleset
  from public.campaigns c
  where c.id = new.campaign_id;
  if not found or campaign_ruleset is distinct from new.ruleset_version_id then
    raise exception 'Inventory catalog items must use the campaign ruleset.'
      using errcode = '23514';
  end if;
  if new.compendium_entry_id is not null and not exists (
    select 1 from public.compendium_entries ce
    where ce.id = new.compendium_entry_id
      and ce.ruleset_version_id = new.ruleset_version_id
  ) then
    raise exception 'The compendium item must belong to the campaign ruleset.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger campaign_inventory_catalog_validate
  before insert or update of campaign_id, ruleset_version_id, compendium_entry_id
  on public.campaign_inventory_catalog
  for each row execute function public.validate_campaign_inventory_catalog();

alter table public.campaign_inventory_catalog enable row level security;
alter table public.character_inventory_items enable row level security;
alter table public.character_inventory_events enable row level security;

create policy "Campaign members can read inventory catalog"
  on public.campaign_inventory_catalog for select to authenticated
  using (exists (select 1 from public.campaign_members cm where cm.campaign_id = campaign_inventory_catalog.campaign_id and cm.user_id = (select auth.uid())));

create policy "Campaign owners can manage inventory catalog"
  on public.campaign_inventory_catalog for all to authenticated
  using (exists (select 1 from public.campaign_members cm where cm.campaign_id = campaign_inventory_catalog.campaign_id and cm.user_id = (select auth.uid()) and cm.member_role = 'owner'))
  with check (exists (select 1 from public.campaign_members cm where cm.campaign_id = campaign_inventory_catalog.campaign_id and cm.user_id = (select auth.uid()) and cm.member_role = 'owner'));

create policy "Campaign members can read inventory"
  on public.character_inventory_items for select to authenticated
  using (exists (select 1 from public.campaign_members cm where cm.campaign_id = character_inventory_items.campaign_id and cm.user_id = (select auth.uid())));

create policy "Character owners can manage inventory"
  on public.character_inventory_items for all to authenticated
  using (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.campaign_characters cc
      where cc.id = character_id
        and cc.campaign_id = campaign_id
        and cc.owner_id = (select auth.uid())
    )
  )
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.campaign_characters cc
      where cc.id = character_id
        and cc.campaign_id = campaign_id
        and cc.owner_id = (select auth.uid())
    )
  );

create policy "Campaign members can read inventory events"
  on public.character_inventory_events for select to authenticated
  using (exists (select 1 from public.campaign_members cm where cm.campaign_id = character_inventory_events.campaign_id and cm.user_id = (select auth.uid())));

create policy "Character owners can insert inventory events"
  on public.character_inventory_events for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and exists (
      select 1 from public.campaign_characters cc
      where cc.id = character_id and cc.campaign_id = campaign_id and cc.owner_id = (select auth.uid())
    )
  );

revoke all on table public.campaign_inventory_catalog, public.character_inventory_items, public.character_inventory_events
  from public, anon, authenticated;
grant select on table public.campaign_inventory_catalog, public.character_inventory_items, public.character_inventory_events to authenticated;
grant insert, update, delete on table public.campaign_inventory_catalog to authenticated;
grant insert, update, delete on table public.character_inventory_items to authenticated;
grant insert on table public.character_inventory_events to authenticated;

revoke all on function public.validate_campaign_inventory_catalog()
  from public, anon, authenticated;
