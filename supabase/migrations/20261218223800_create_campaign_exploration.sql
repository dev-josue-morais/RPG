begin;

alter table public.campaign_characters
  add constraint campaign_characters_campaign_id_id_key
  unique (campaign_id, id);

create table public.campaign_exploration_regions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  normalized_name text generated always as (lower(btrim(name))) stored,
  description text not null check (char_length(btrim(description)) between 1 and 3000),
  discovered_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaign_exploration_regions_campaign_name_key
    unique (campaign_id, normalized_name),
  constraint campaign_exploration_regions_id_campaign_key
    unique (id, campaign_id)
);

create table public.campaign_exploration_zones (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  region_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  normalized_name text generated always as (lower(btrim(name))) stored,
  description text not null check (char_length(btrim(description)) between 1 and 3000),
  zone_type text not null check (char_length(btrim(zone_type)) between 1 and 120),
  discovered_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaign_exploration_zones_region_campaign_fkey
    foreign key (region_id, campaign_id)
    references public.campaign_exploration_regions (id, campaign_id) on delete cascade,
  constraint campaign_exploration_zones_campaign_region_name_key
    unique (campaign_id, region_id, normalized_name),
  constraint campaign_exploration_zones_id_campaign_key
    unique (id, campaign_id)
);

create table public.campaign_exploration_places (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  zone_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  normalized_name text generated always as (lower(btrim(name))) stored,
  description text not null check (char_length(btrim(description)) between 1 and 3000),
  discovered_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaign_exploration_places_zone_campaign_fkey
    foreign key (zone_id, campaign_id)
    references public.campaign_exploration_zones (id, campaign_id) on delete cascade,
  constraint campaign_exploration_places_campaign_zone_name_key
    unique (campaign_id, zone_id, normalized_name),
  constraint campaign_exploration_places_id_campaign_zone_key
    unique (id, campaign_id, zone_id)
);

create table public.campaign_exploration_connections (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  from_zone_id uuid not null,
  to_zone_id uuid not null,
  zone_low_id uuid generated always as (least(from_zone_id, to_zone_id)) stored,
  zone_high_id uuid generated always as (greatest(from_zone_id, to_zone_id)) stored,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  normalized_name text generated always as (lower(btrim(name))) stored,
  connection_type text not null check (char_length(btrim(connection_type)) between 1 and 120),
  travel_notes text check (travel_notes is null or char_length(btrim(travel_notes)) <= 2000),
  discovered_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaign_exploration_connections_distinct_zones_check
    check (from_zone_id <> to_zone_id),
  constraint campaign_exploration_connections_from_campaign_fkey
    foreign key (from_zone_id, campaign_id)
    references public.campaign_exploration_zones (id, campaign_id) on delete cascade,
  constraint campaign_exploration_connections_to_campaign_fkey
    foreign key (to_zone_id, campaign_id)
    references public.campaign_exploration_zones (id, campaign_id) on delete cascade,
  constraint campaign_exploration_connections_path_name_key
    unique (campaign_id, zone_low_id, zone_high_id, normalized_name),
  constraint campaign_exploration_connections_id_campaign_key
    unique (id, campaign_id)
);

create table public.campaign_exploration_positions (
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  character_id uuid not null,
  zone_id uuid not null,
  place_id uuid,
  updated_at timestamptz not null default now(),
  primary key (campaign_id, character_id),
  constraint campaign_exploration_positions_character_campaign_fkey
    foreign key (campaign_id, character_id)
    references public.campaign_characters (campaign_id, id) on delete cascade,
  constraint campaign_exploration_positions_zone_campaign_fkey
    foreign key (zone_id, campaign_id)
    references public.campaign_exploration_zones (id, campaign_id) on delete restrict,
  constraint campaign_exploration_positions_place_scope_fkey
    foreign key (place_id, campaign_id, zone_id)
    references public.campaign_exploration_places (id, campaign_id, zone_id) on delete restrict
);

create table public.campaign_exploration_events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  character_id uuid,
  event_type text not null check (event_type in (
    'region_discovered',
    'zone_discovered',
    'place_discovered',
    'connection_discovered',
    'connection_traversed',
    'position_changed'
  )),
  region_id uuid,
  zone_id uuid,
  place_id uuid,
  connection_id uuid,
  summary text not null check (char_length(btrim(summary)) between 1 and 1000),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  occurred_at timestamptz not null default now(),
  constraint campaign_exploration_events_character_campaign_fkey
    foreign key (campaign_id, character_id)
    references public.campaign_characters (campaign_id, id) on delete set null (character_id),
  constraint campaign_exploration_events_region_campaign_fkey
    foreign key (region_id, campaign_id)
    references public.campaign_exploration_regions (id, campaign_id) on delete set null (region_id),
  constraint campaign_exploration_events_zone_campaign_fkey
    foreign key (zone_id, campaign_id)
    references public.campaign_exploration_zones (id, campaign_id) on delete set null (zone_id),
  constraint campaign_exploration_events_place_campaign_zone_fkey
    foreign key (place_id, campaign_id, zone_id)
    references public.campaign_exploration_places (id, campaign_id, zone_id) on delete set null (place_id),
  constraint campaign_exploration_events_connection_campaign_fkey
    foreign key (connection_id, campaign_id)
    references public.campaign_exploration_connections (id, campaign_id) on delete set null (connection_id),
  constraint campaign_exploration_events_place_requires_zone_check
    check (place_id is null or zone_id is not null)
);

create table public.campaign_exploration_memories (
  campaign_id uuid primary key references public.campaigns (id) on delete cascade,
  summary text not null default '' check (char_length(summary) <= 6000),
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now()
);

create table public.campaign_exploration_operations (
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  request_id uuid not null,
  actor_id uuid not null references public.profiles (id) on delete restrict,
  character_id uuid not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{32}$'),
  result jsonb,
  created_at timestamptz not null default now(),
  primary key (campaign_id, request_id),
  constraint campaign_exploration_operations_character_campaign_fkey
    foreign key (campaign_id, character_id)
    references public.campaign_characters (campaign_id, id) on delete cascade
);

create index campaign_exploration_regions_campaign_created_idx
  on public.campaign_exploration_regions (campaign_id, created_at, id);
create index campaign_exploration_zones_campaign_region_created_idx
  on public.campaign_exploration_zones (campaign_id, region_id, created_at, id);
create index campaign_exploration_places_campaign_zone_created_idx
  on public.campaign_exploration_places (campaign_id, zone_id, created_at, id);
create index campaign_exploration_connections_campaign_from_idx
  on public.campaign_exploration_connections (campaign_id, from_zone_id, created_at, id);
create index campaign_exploration_connections_campaign_to_idx
  on public.campaign_exploration_connections (campaign_id, to_zone_id, created_at, id);
create index campaign_exploration_positions_campaign_zone_idx
  on public.campaign_exploration_positions (campaign_id, zone_id);
create index campaign_exploration_events_campaign_occurred_idx
  on public.campaign_exploration_events (campaign_id, occurred_at desc, id desc);

create or replace function public.set_campaign_exploration_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger campaign_exploration_regions_set_updated_at
  before update on public.campaign_exploration_regions
  for each row execute function public.set_campaign_exploration_updated_at();
create trigger campaign_exploration_zones_set_updated_at
  before update on public.campaign_exploration_zones
  for each row execute function public.set_campaign_exploration_updated_at();
create trigger campaign_exploration_places_set_updated_at
  before update on public.campaign_exploration_places
  for each row execute function public.set_campaign_exploration_updated_at();
create trigger campaign_exploration_connections_set_updated_at
  before update on public.campaign_exploration_connections
  for each row execute function public.set_campaign_exploration_updated_at();

create or replace function public.record_campaign_exploration_event(
  p_campaign_id uuid,
  p_actor_id uuid,
  p_character_id uuid,
  p_event_type text,
  p_region_id uuid,
  p_zone_id uuid,
  p_place_id uuid,
  p_connection_id uuid,
  p_summary text,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
begin
  insert into public.campaign_exploration_events (
    campaign_id, actor_id, character_id, event_type, region_id, zone_id,
    place_id, connection_id, summary, metadata
  )
  values (
    p_campaign_id, p_actor_id, p_character_id, p_event_type, p_region_id, p_zone_id,
    p_place_id, p_connection_id, p_summary, coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into v_event_id;

  insert into public.campaign_exploration_memories as memory (campaign_id, summary, revision)
  values (p_campaign_id, pg_catalog.left(p_summary, 1000), 1)
  on conflict (campaign_id) do update
  set summary = pg_catalog.right(
        case
          when memory.summary = '' then excluded.summary
          else memory.summary || E'\n' || excluded.summary
        end,
        6000
      ),
      revision = memory.revision + 1,
      updated_at = pg_catalog.now();

  return v_event_id;
end;
$$;

create or replace function public.apply_campaign_exploration_proposal(
  p_campaign_id uuid,
  p_actor_id uuid,
  p_character_id uuid,
  p_request_id uuid,
  p_proposal jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_discovery jsonb;
  v_kind text;
  v_name text;
  v_description text;
  v_zone_type text;
  v_region_id uuid;
  v_zone_id uuid;
  v_place_id uuid;
  v_connection_id uuid;
  v_from_zone_id uuid;
  v_to_zone_id uuid;
  v_current_zone_id uuid;
  v_existing_request_hash text;
  v_existing_actor_id uuid;
  v_existing_character_id uuid;
  v_existing_result jsonb;
  v_request_hash text;
  v_region_created boolean := false;
  v_zone_created boolean := false;
  v_place_created boolean := false;
  v_connection_created boolean := false;
  v_position_changed boolean := false;
  v_candidate_id uuid;
  v_candidate_count integer;
  v_result jsonb;
  v_place jsonb;
begin
  if p_campaign_id is null or p_actor_id is null or p_character_id is null
    or p_request_id is null or p_proposal is null then
    raise exception 'Campaign, actor, character, request and proposal are required.'
      using errcode = '22023';
  end if;

  perform 1
  from public.campaign_members as cm
  where cm.campaign_id = p_campaign_id
    and cm.user_id = p_actor_id
  for key share;
  if not found then
    raise exception 'The actor is not a member of this campaign.'
      using errcode = '42501';
  end if;

  perform 1
  from public.campaign_characters as cc
  where cc.id = p_character_id
    and cc.campaign_id = p_campaign_id
    and cc.owner_id = p_actor_id
  for update;
  if not found then
    raise exception 'The actor does not own this character in the campaign.'
      using errcode = '42501';
  end if;

  if pg_catalog.jsonb_typeof(p_proposal) <> 'object'
    or p_proposal ->> 'status' <> 'proposal'
    or pg_catalog.jsonb_typeof(p_proposal -> 'discovery') <> 'object' then
    raise exception 'Only validated discovery proposals can be persisted.'
      using errcode = '22023';
  end if;

  v_discovery := p_proposal -> 'discovery';
  v_kind := v_discovery ->> 'kind';
  v_request_hash := pg_catalog.md5(p_proposal::text);

  insert into public.campaign_exploration_operations (
    campaign_id, request_id, actor_id, character_id, request_hash
  )
  values (p_campaign_id, p_request_id, p_actor_id, p_character_id, v_request_hash)
  on conflict (campaign_id, request_id) do nothing;

  select request_hash, actor_id, character_id, result
  into v_existing_request_hash, v_existing_actor_id, v_existing_character_id, v_existing_result
  from public.campaign_exploration_operations
  where campaign_id = p_campaign_id
    and request_id = p_request_id
  for update;

  if v_existing_request_hash is distinct from v_request_hash
    or v_existing_actor_id is distinct from p_actor_id
    or v_existing_character_id is distinct from p_character_id then
    raise exception 'The request identifier was already used for a different operation.'
      using errcode = '23505';
  end if;

  if v_existing_result is not null then
    return v_existing_result;
  end if;

  if v_kind = 'region' then
    v_name := v_discovery ->> 'name';
    v_description := v_discovery ->> 'description';
    insert into public.campaign_exploration_regions (campaign_id, name, description, discovered_by)
    values (p_campaign_id, v_name, v_description, p_actor_id)
    on conflict (campaign_id, normalized_name) do nothing
    returning id into v_region_id;
    v_region_created := found;

    if v_region_id is null then
      select id into v_region_id
      from public.campaign_exploration_regions
      where campaign_id = p_campaign_id
        and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_name));
    else
      perform public.record_campaign_exploration_event(
        p_campaign_id, p_actor_id, p_character_id, 'region_discovered',
        v_region_id, null, null, null,
        pg_catalog.left('Região descoberta: ' || v_name || '. ' || v_description, 1000)
      );
    end if;

    v_result := pg_catalog.jsonb_build_object(
      'status', 'applied', 'kind', v_kind, 'created', v_region_created,
      'regionId', v_region_id, 'name', v_name
    );
  elsif v_kind = 'zone' then
    v_name := v_discovery ->> 'name';
    v_description := v_discovery ->> 'description';
    v_zone_type := v_discovery ->> 'zoneType';

    if v_discovery -> 'region' ->> 'kind' = 'known' then
      select id into v_region_id
      from public.campaign_exploration_regions
      where campaign_id = p_campaign_id
        and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery -> 'region' ->> 'name'));
      if v_region_id is null then
        raise exception 'The referenced region has not been discovered.'
          using errcode = '22023';
      end if;
    elsif v_discovery -> 'region' ->> 'kind' = 'new' then
      insert into public.campaign_exploration_regions (campaign_id, name, description, discovered_by)
      values (
        p_campaign_id,
        v_discovery -> 'region' ->> 'name',
        v_discovery -> 'region' ->> 'description',
        p_actor_id
      )
      on conflict (campaign_id, normalized_name) do nothing
      returning id into v_region_id;
      if found then
        perform public.record_campaign_exploration_event(
          p_campaign_id, p_actor_id, p_character_id, 'region_discovered',
          v_region_id, null, null, null,
          pg_catalog.left(
            'Região descoberta: ' || (v_discovery -> 'region' ->> 'name') || '. '
              || (v_discovery -> 'region' ->> 'description'),
            1000
          )
        );
      else
        select id into v_region_id
        from public.campaign_exploration_regions
        where campaign_id = p_campaign_id
          and normalized_name = pg_catalog.lower(
            pg_catalog.btrim(v_discovery -> 'region' ->> 'name')
          );
      end if;
    else
      raise exception 'The proposal must identify a known or new region.'
        using errcode = '22023';
    end if;

    insert into public.campaign_exploration_zones (
      campaign_id, region_id, name, description, zone_type, discovered_by
    )
    values (p_campaign_id, v_region_id, v_name, v_description, v_zone_type, p_actor_id)
    on conflict (campaign_id, region_id, normalized_name) do nothing
    returning id into v_zone_id;
    v_zone_created := found;

    if v_zone_id is null then
      select id into v_zone_id
      from public.campaign_exploration_zones
      where campaign_id = p_campaign_id
        and region_id = v_region_id
        and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_name));
    else
      perform public.record_campaign_exploration_event(
        p_campaign_id, p_actor_id, p_character_id, 'zone_discovered',
        v_region_id, v_zone_id, null, null,
        pg_catalog.left('Zona descoberta: ' || v_name || '. ' || v_description, 1000)
      );

      for v_place in
        select value from pg_catalog.jsonb_array_elements(
          coalesce(v_discovery -> 'pointsOfInterest', '[]'::jsonb)
        )
      loop
        insert into public.campaign_exploration_places (
          campaign_id, zone_id, name, description, discovered_by
        )
        values (
          p_campaign_id,
          v_zone_id,
          v_place ->> 'name',
          v_place ->> 'description',
          p_actor_id
        )
        on conflict (campaign_id, zone_id, normalized_name) do nothing
        returning id into v_place_id;

        if found then
          perform public.record_campaign_exploration_event(
            p_campaign_id, p_actor_id, p_character_id, 'place_discovered',
            v_region_id, v_zone_id, v_place_id, null,
            pg_catalog.left(
              'Local descoberto: ' || (v_place ->> 'name') || '. ' || (v_place ->> 'description'),
              1000
            )
          );
        end if;
      end loop;
    end if;

    if pg_catalog.jsonb_typeof(v_discovery -> 'path') = 'object' then
      select count(*) into v_candidate_count
      from public.campaign_exploration_zones
      where campaign_id = p_campaign_id
        and normalized_name = pg_catalog.lower(
          pg_catalog.btrim(v_discovery -> 'path' ->> 'fromZoneName')
        );
      if v_candidate_count <> 1 then
        raise exception 'The path origin is missing or ambiguous.'
          using errcode = '22023';
      end if;

      select id into v_from_zone_id
      from public.campaign_exploration_zones
      where campaign_id = p_campaign_id
        and normalized_name = pg_catalog.lower(
          pg_catalog.btrim(v_discovery -> 'path' ->> 'fromZoneName')
        );
      if v_from_zone_id = v_zone_id then
        raise exception 'A path must connect two different zones.'
          using errcode = '22023';
      end if;

      select zone_id into v_current_zone_id
      from public.campaign_exploration_positions
      where campaign_id = p_campaign_id and character_id = p_character_id
      for update;

      insert into public.campaign_exploration_connections (
        campaign_id, from_zone_id, to_zone_id, name, connection_type, travel_notes, discovered_by
      )
      values (
        p_campaign_id,
        v_from_zone_id,
        v_zone_id,
        v_discovery -> 'path' ->> 'name',
        v_discovery -> 'path' ->> 'connectionType',
        v_discovery -> 'path' ->> 'travelNotes',
        p_actor_id
      )
      on conflict (campaign_id, zone_low_id, zone_high_id, normalized_name) do nothing
      returning id into v_connection_id;
      v_connection_created := found;

      if v_connection_id is null then
        select id into v_connection_id
        from public.campaign_exploration_connections
        where campaign_id = p_campaign_id
          and zone_low_id = least(v_from_zone_id, v_zone_id)
          and zone_high_id = greatest(v_from_zone_id, v_zone_id)
          and normalized_name = pg_catalog.lower(
            pg_catalog.btrim(v_discovery -> 'path' ->> 'name')
          );
      else
        perform public.record_campaign_exploration_event(
          p_campaign_id, p_actor_id, p_character_id, 'connection_discovered',
          v_region_id, v_zone_id, null, v_connection_id,
          'Caminho descoberto: ' || (v_discovery -> 'path' ->> 'name') || '.'
        );
      end if;

      if v_current_zone_id is null or v_current_zone_id = v_from_zone_id then
        v_to_zone_id := v_zone_id;
      elsif v_current_zone_id = v_zone_id and not v_connection_created then
        v_to_zone_id := null;
      else
        raise exception 'The path does not start at the character current position.'
          using errcode = '22023';
      end if;
    elsif v_zone_created then
      select zone_id into v_current_zone_id
      from public.campaign_exploration_positions
      where campaign_id = p_campaign_id and character_id = p_character_id
      for update;
      if v_current_zone_id is null then
        v_to_zone_id := v_zone_id;
      else
        raise exception 'A newly discovered zone must connect to the current position.'
          using errcode = '22023';
      end if;
    else
      select zone_id into v_current_zone_id
      from public.campaign_exploration_positions
      where campaign_id = p_campaign_id and character_id = p_character_id
      for update;
      if v_current_zone_id is null then
        v_to_zone_id := v_zone_id;
      end if;
    end if;

    if v_to_zone_id is not null then
      insert into public.campaign_exploration_positions (
        campaign_id, character_id, zone_id, place_id
      )
      values (p_campaign_id, p_character_id, v_to_zone_id, null)
      on conflict (campaign_id, character_id) do update
      set zone_id = excluded.zone_id,
          place_id = null,
          updated_at = pg_catalog.now()
      where public.campaign_exploration_positions.zone_id is distinct from excluded.zone_id
        or public.campaign_exploration_positions.place_id is not null
      returning zone_id into v_candidate_id;
      v_position_changed := found;

      if v_position_changed then
        perform public.record_campaign_exploration_event(
          p_campaign_id, p_actor_id, p_character_id, 'position_changed',
          v_region_id, v_to_zone_id, null, v_connection_id,
          'O personagem chegou à zona ' || v_name || '.'
        );
      end if;
    end if;

    v_result := pg_catalog.jsonb_build_object(
      'status', 'applied', 'kind', v_kind, 'created', v_zone_created,
      'regionId', v_region_id, 'zoneId', v_zone_id, 'connectionId', v_connection_id,
      'positionChanged', v_position_changed, 'name', v_name
    );
  elsif v_kind = 'place' then
    v_name := v_discovery ->> 'name';
    v_description := v_discovery ->> 'description';

    select count(*) into v_candidate_count
    from public.campaign_exploration_zones
    where campaign_id = p_campaign_id
      and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'zoneName'));
    if v_candidate_count <> 1 then
      raise exception 'The referenced zone is missing or ambiguous.'
        using errcode = '22023';
    end if;

    select id, region_id into v_zone_id, v_region_id
    from public.campaign_exploration_zones
    where campaign_id = p_campaign_id
      and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'zoneName'));

    select zone_id into v_current_zone_id
    from public.campaign_exploration_positions
    where campaign_id = p_campaign_id and character_id = p_character_id
    for update;
    if v_current_zone_id is distinct from v_zone_id then
      raise exception 'A place can only be discovered in the character current zone.'
        using errcode = '22023';
    end if;

    insert into public.campaign_exploration_places (
      campaign_id, zone_id, name, description, discovered_by
    )
    values (p_campaign_id, v_zone_id, v_name, v_description, p_actor_id)
    on conflict (campaign_id, zone_id, normalized_name) do nothing
    returning id into v_place_id;
    v_place_created := found;

    if v_place_id is null then
      select id into v_place_id
      from public.campaign_exploration_places
      where campaign_id = p_campaign_id
        and zone_id = v_zone_id
        and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_name));
    else
      perform public.record_campaign_exploration_event(
        p_campaign_id, p_actor_id, p_character_id, 'place_discovered',
        v_region_id, v_zone_id, v_place_id, null,
        pg_catalog.left('Local descoberto: ' || v_name || '. ' || v_description, 1000)
      );
    end if;

    update public.campaign_exploration_positions
    set place_id = v_place_id, updated_at = pg_catalog.now()
    where campaign_id = p_campaign_id and character_id = p_character_id
      and place_id is distinct from v_place_id;
    v_position_changed := found;
    if v_position_changed then
      perform public.record_campaign_exploration_event(
        p_campaign_id, p_actor_id, p_character_id, 'position_changed',
        v_region_id, v_zone_id, v_place_id, null,
        'O personagem chegou ao local ' || v_name || '.'
      );
    end if;

    v_result := pg_catalog.jsonb_build_object(
      'status', 'applied', 'kind', v_kind, 'created', v_place_created,
      'regionId', v_region_id, 'zoneId', v_zone_id, 'placeId', v_place_id,
      'positionChanged', v_position_changed, 'name', v_name
    );
  elsif v_kind = 'connection' then
    select count(*) into v_candidate_count
    from public.campaign_exploration_zones
    where campaign_id = p_campaign_id
      and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'fromZoneName'));
    if v_candidate_count <> 1 then
      raise exception 'The source zone is missing or ambiguous.'
        using errcode = '22023';
    end if;
    select id into v_from_zone_id
    from public.campaign_exploration_zones
    where campaign_id = p_campaign_id
      and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'fromZoneName'));

    select count(*) into v_candidate_count
    from public.campaign_exploration_zones
    where campaign_id = p_campaign_id
      and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'toZoneName'));
    if v_candidate_count <> 1 then
      raise exception 'The destination zone is missing or ambiguous.'
        using errcode = '22023';
    end if;
    select id into v_to_zone_id
    from public.campaign_exploration_zones
    where campaign_id = p_campaign_id
      and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'toZoneName'));

    if v_from_zone_id = v_to_zone_id then
      raise exception 'A path must connect two different zones.'
        using errcode = '22023';
    end if;

    select zone_id into v_current_zone_id
    from public.campaign_exploration_positions
    where campaign_id = p_campaign_id and character_id = p_character_id
    for update;
    if v_current_zone_id is null
      or (v_current_zone_id <> v_from_zone_id and v_current_zone_id <> v_to_zone_id) then
      raise exception 'A connection can only be discovered from the character current zone.'
        using errcode = '22023';
    end if;

    insert into public.campaign_exploration_connections (
      campaign_id, from_zone_id, to_zone_id, name, connection_type, travel_notes, discovered_by
    )
    values (
      p_campaign_id,
      v_from_zone_id,
      v_to_zone_id,
      v_discovery ->> 'name',
      v_discovery ->> 'connectionType',
      v_discovery ->> 'travelNotes',
      p_actor_id
    )
    on conflict (campaign_id, zone_low_id, zone_high_id, normalized_name) do nothing
    returning id into v_connection_id;
    v_connection_created := found;

    if v_connection_id is null then
      select id into v_connection_id
      from public.campaign_exploration_connections
      where campaign_id = p_campaign_id
        and zone_low_id = least(v_from_zone_id, v_to_zone_id)
        and zone_high_id = greatest(v_from_zone_id, v_to_zone_id)
        and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'name'));
    else
      perform public.record_campaign_exploration_event(
        p_campaign_id, p_actor_id, p_character_id, 'connection_discovered',
        null, null, null, v_connection_id,
        'Caminho descoberto: ' || (v_discovery ->> 'name') || '.'
      );
    end if;

    v_result := pg_catalog.jsonb_build_object(
      'status', 'applied', 'kind', v_kind, 'created', v_connection_created,
      'connectionId', v_connection_id, 'fromZoneId', v_from_zone_id, 'toZoneId', v_to_zone_id,
      'name', v_discovery ->> 'name'
    );
  elsif v_kind = 'travel' then
    select zone_id into v_from_zone_id
    from public.campaign_exploration_positions
    where campaign_id = p_campaign_id and character_id = p_character_id
    for update;
    if v_from_zone_id is null then
      raise exception 'The character does not have a current exploration position.'
        using errcode = '22023';
    end if;

    select count(*) into v_candidate_count
    from public.campaign_exploration_zones
    where campaign_id = p_campaign_id
      and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'fromZoneName'));
    if v_candidate_count <> 1 then
      raise exception 'The stated origin zone is missing or ambiguous.'
        using errcode = '22023';
    end if;
    if not exists (
      select 1
      from public.campaign_exploration_zones
      where id = v_from_zone_id
        and campaign_id = p_campaign_id
        and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'fromZoneName'))
    ) then
      raise exception 'Travel must begin at the character current position.'
        using errcode = '22023';
    end if;

    select count(*) into v_candidate_count
    from public.campaign_exploration_zones
    where campaign_id = p_campaign_id
      and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'toZoneName'));
    if v_candidate_count <> 1 then
      raise exception 'The destination zone is missing or ambiguous.'
        using errcode = '22023';
    end if;
    select id, region_id into v_to_zone_id, v_region_id
    from public.campaign_exploration_zones
    where campaign_id = p_campaign_id
      and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'toZoneName'));

    select id into v_connection_id
    from public.campaign_exploration_connections
    where campaign_id = p_campaign_id
      and zone_low_id = least(v_from_zone_id, v_to_zone_id)
      and zone_high_id = greatest(v_from_zone_id, v_to_zone_id)
      and normalized_name = pg_catalog.lower(pg_catalog.btrim(v_discovery ->> 'connectionName'));
    if v_connection_id is null then
      raise exception 'The requested path is not a known connection between these zones.'
        using errcode = '22023';
    end if;

    update public.campaign_exploration_positions
    set zone_id = v_to_zone_id, place_id = null, updated_at = pg_catalog.now()
    where campaign_id = p_campaign_id
      and character_id = p_character_id
      and (zone_id is distinct from v_to_zone_id or place_id is not null);
    v_position_changed := found;

    if v_position_changed then
      perform public.record_campaign_exploration_event(
        p_campaign_id, p_actor_id, p_character_id, 'connection_traversed',
        v_region_id, v_to_zone_id, null, v_connection_id,
        'Caminho percorrido: ' || (v_discovery ->> 'connectionName') || '.'
      );
      perform public.record_campaign_exploration_event(
        p_campaign_id, p_actor_id, p_character_id, 'position_changed',
        v_region_id, v_to_zone_id, null, v_connection_id,
        'O personagem chegou à zona ' || (v_discovery ->> 'toZoneName') || '.'
      );
    end if;

    v_result := pg_catalog.jsonb_build_object(
      'status', 'applied', 'kind', v_kind, 'created', false,
      'connectionId', v_connection_id, 'fromZoneId', v_from_zone_id,
      'toZoneId', v_to_zone_id, 'positionChanged', v_position_changed,
      'name', v_discovery ->> 'connectionName'
    );
  else
    raise exception 'The discovery kind is not supported.'
      using errcode = '22023';
  end if;

  update public.campaign_exploration_operations
  set result = v_result
  where campaign_id = p_campaign_id and request_id = p_request_id;

  return v_result;
end;
$$;

alter table public.campaign_exploration_regions enable row level security;
alter table public.campaign_exploration_zones enable row level security;
alter table public.campaign_exploration_places enable row level security;
alter table public.campaign_exploration_connections enable row level security;
alter table public.campaign_exploration_positions enable row level security;
alter table public.campaign_exploration_events enable row level security;
alter table public.campaign_exploration_memories enable row level security;
alter table public.campaign_exploration_operations enable row level security;

create policy "Campaign members can read exploration regions"
  on public.campaign_exploration_regions for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_exploration_regions.campaign_id
      and cm.user_id = (select auth.uid())
  ));
create policy "Campaign members can read exploration zones"
  on public.campaign_exploration_zones for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_exploration_zones.campaign_id
      and cm.user_id = (select auth.uid())
  ));
create policy "Campaign members can read exploration places"
  on public.campaign_exploration_places for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_exploration_places.campaign_id
      and cm.user_id = (select auth.uid())
  ));
create policy "Campaign members can read exploration connections"
  on public.campaign_exploration_connections for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_exploration_connections.campaign_id
      and cm.user_id = (select auth.uid())
  ));
create policy "Campaign members can read exploration positions"
  on public.campaign_exploration_positions for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_exploration_positions.campaign_id
      and cm.user_id = (select auth.uid())
  ));
create policy "Campaign members can read exploration events"
  on public.campaign_exploration_events for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_exploration_events.campaign_id
      and cm.user_id = (select auth.uid())
  ));
create policy "Campaign members can read exploration memory"
  on public.campaign_exploration_memories for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_exploration_memories.campaign_id
      and cm.user_id = (select auth.uid())
  ));

revoke all on table
  public.campaign_exploration_regions,
  public.campaign_exploration_zones,
  public.campaign_exploration_places,
  public.campaign_exploration_connections,
  public.campaign_exploration_positions,
  public.campaign_exploration_events,
  public.campaign_exploration_memories,
  public.campaign_exploration_operations
from public, anon, authenticated, service_role;

grant select on table
  public.campaign_exploration_regions,
  public.campaign_exploration_zones,
  public.campaign_exploration_places,
  public.campaign_exploration_connections,
  public.campaign_exploration_positions,
  public.campaign_exploration_events,
  public.campaign_exploration_memories
to authenticated;

revoke all on function public.set_campaign_exploration_updated_at()
  from public, anon, authenticated, service_role;
revoke all on function public.record_campaign_exploration_event(
  uuid, uuid, uuid, text, uuid, uuid, uuid, uuid, text, jsonb
) from public, anon, authenticated, service_role;
revoke all on function public.apply_campaign_exploration_proposal(
  uuid, uuid, uuid, uuid, jsonb
) from public, anon, authenticated, service_role;

grant execute on function public.apply_campaign_exploration_proposal(
  uuid, uuid, uuid, uuid, jsonb
) to service_role;

commit;
