begin;

create table public.campaign_combat_encounters (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  status text not null default 'preparation'
    check (status in ('preparation', 'active', 'completed', 'cancelled')),
  current_round integer not null default 0 check (current_round >= 0),
  active_participant_id uuid,
  region_id uuid,
  zone_id uuid,
  place_id uuid,
  region_name_snapshot text,
  zone_name_snapshot text,
  place_name_snapshot text,
  movement_transitions jsonb not null default '[]'::jsonb
    check (pg_catalog.jsonb_typeof(movement_transitions) = 'array'),
  reaction_trigger_types jsonb not null default '[]'::jsonb
    check (pg_catalog.jsonb_typeof(reaction_trigger_types) = 'array'),
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint campaign_combat_encounters_id_campaign_key unique (id, campaign_id),
  constraint campaign_combat_encounters_region_campaign_fkey
    foreign key (region_id, campaign_id)
    references public.campaign_exploration_regions (id, campaign_id) on delete set null (region_id),
  constraint campaign_combat_encounters_zone_campaign_fkey
    foreign key (zone_id, campaign_id)
    references public.campaign_exploration_zones (id, campaign_id) on delete set null (zone_id),
  constraint campaign_combat_encounters_place_scope_fkey
    foreign key (place_id, campaign_id, zone_id)
    references public.campaign_exploration_places (id, campaign_id, zone_id) on delete set null (place_id),
  constraint campaign_combat_encounters_place_requires_zone_check
    check (place_id is null or zone_id is not null),
  constraint campaign_combat_encounters_status_times_check
    check (
      (status = 'preparation' and current_round = 0 and started_at is null and ended_at is null)
      or (status = 'active' and current_round > 0 and started_at is not null and ended_at is null)
      or (status = 'completed' and current_round > 0 and started_at is not null and ended_at is not null)
      or (status = 'cancelled' and ended_at is not null)
    )
);

create table public.campaign_combat_participants (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  encounter_id uuid not null,
  campaign_id uuid not null,
  entity_type text not null check (entity_type ~ '^[a-z][a-z0-9_]{0,31}$'),
  entity_id uuid not null,
  character_id uuid,
  display_name text not null check (char_length(pg_catalog.btrim(display_name)) between 1 and 120),
  controller_user_id uuid references public.profiles (id) on delete set null,
  initiative_score integer,
  turn_order integer,
  status text not null default 'active'
    check (status in ('active', 'inactive', 'defeated', 'withdrawn')),
  joined_at timestamptz not null default pg_catalog.now(),
  constraint campaign_combat_participants_encounter_fkey
    foreign key (encounter_id, campaign_id)
    references public.campaign_combat_encounters (id, campaign_id) on delete cascade,
  constraint campaign_combat_participants_character_campaign_fkey
    foreign key (campaign_id, character_id)
    references public.campaign_characters (campaign_id, id) on delete set null (character_id),
  constraint campaign_combat_participants_character_snapshot_check
    check (
      (entity_type = 'character' and (character_id is null or character_id = entity_id))
      or (entity_type <> 'character' and character_id is null)
    ),
  constraint campaign_combat_participants_order_check
    check (turn_order is null or turn_order > 0),
  constraint campaign_combat_participants_encounter_campaign_id_key
    unique (encounter_id, campaign_id, id),
  constraint campaign_combat_participants_entity_key
    unique (encounter_id, entity_type, entity_id)
);

alter table public.campaign_combat_encounters
  add constraint campaign_combat_encounters_active_participant_fkey
  foreign key (id, campaign_id, active_participant_id)
  references public.campaign_combat_participants (encounter_id, campaign_id, id)
  on delete set null (active_participant_id);

create table public.campaign_combat_turns (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  encounter_id uuid not null,
  campaign_id uuid not null,
  participant_id uuid not null,
  round_number integer not null check (round_number > 0),
  turn_order integer not null check (turn_order > 0),
  status text not null default 'pending'
    check (status in ('pending', 'active', 'completed', 'skipped')),
  main_action_used boolean not null default false,
  movement_used boolean not null default false,
  reaction_used boolean not null default false,
  started_at timestamptz,
  ended_at timestamptz,
  constraint campaign_combat_turns_participant_fkey
    foreign key (encounter_id, campaign_id, participant_id)
    references public.campaign_combat_participants (encounter_id, campaign_id, id) on delete cascade,
  constraint campaign_combat_turns_encounter_round_participant_key
    unique (encounter_id, campaign_id, round_number, participant_id),
  constraint campaign_combat_turns_id_campaign_encounter_key
    unique (id, campaign_id, encounter_id),
  constraint campaign_combat_turns_status_times_check
    check (
      (status = 'pending' and started_at is null and ended_at is null)
      or (status = 'active' and started_at is not null and ended_at is null)
      or (status in ('completed', 'skipped') and ended_at is not null)
    )
);

create table public.campaign_combat_distances (
  encounter_id uuid not null,
  campaign_id uuid not null,
  participant_low_id uuid not null,
  participant_high_id uuid not null,
  distance text not null check (distance in ('ENGAGED', 'NEAR', 'FAR', 'VERY_FAR')),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint campaign_combat_distances_pk
    primary key (encounter_id, participant_low_id, participant_high_id),
  constraint campaign_combat_distances_distinct_order_check
    check (participant_low_id < participant_high_id),
  constraint campaign_combat_distances_encounter_fkey
    foreign key (encounter_id, campaign_id)
    references public.campaign_combat_encounters (id, campaign_id) on delete cascade,
  constraint campaign_combat_distances_low_participant_fkey
    foreign key (encounter_id, campaign_id, participant_low_id)
    references public.campaign_combat_participants (encounter_id, campaign_id, id) on delete cascade,
  constraint campaign_combat_distances_high_participant_fkey
    foreign key (encounter_id, campaign_id, participant_high_id)
    references public.campaign_combat_participants (encounter_id, campaign_id, id) on delete cascade
);

create table public.campaign_combat_events (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  encounter_id uuid not null,
  campaign_id uuid not null,
  round_number integer not null check (round_number >= 0),
  actor_id uuid references public.profiles (id) on delete set null,
  participant_id uuid,
  target_participant_id uuid,
  turn_id uuid,
  event_type text not null check (event_type in (
    'encounter_created',
    'participant_added',
    'initiative_registered',
    'participant_state_changed',
    'encounter_started',
    'turn_started',
    'turn_ended',
    'round_ended',
    'action_used',
    'movement',
    'reaction_used',
    'encounter_ended'
  )),
  summary text not null check (char_length(pg_catalog.btrim(summary)) between 1 and 1000),
  details jsonb not null default '{}'::jsonb
    check (pg_catalog.jsonb_typeof(details) = 'object'),
  occurred_at timestamptz not null default pg_catalog.now(),
  constraint campaign_combat_events_encounter_fkey
    foreign key (encounter_id, campaign_id)
    references public.campaign_combat_encounters (id, campaign_id) on delete cascade,
  constraint campaign_combat_events_participant_fkey
    foreign key (encounter_id, campaign_id, participant_id)
    references public.campaign_combat_participants (encounter_id, campaign_id, id)
    on delete set null (participant_id),
  constraint campaign_combat_events_target_participant_fkey
    foreign key (encounter_id, campaign_id, target_participant_id)
    references public.campaign_combat_participants (encounter_id, campaign_id, id)
    on delete set null (target_participant_id),
  constraint campaign_combat_events_turn_fkey
    foreign key (turn_id, campaign_id, encounter_id)
    references public.campaign_combat_turns (id, campaign_id, encounter_id)
    on delete set null (turn_id)
);

create table public.campaign_combat_operations (
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  request_id uuid not null,
  actor_id uuid not null references public.profiles (id) on delete restrict,
  encounter_id uuid,
  command text not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{32}$'),
  result jsonb,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (campaign_id, request_id),
  constraint campaign_combat_operations_encounter_fkey
    foreign key (encounter_id, campaign_id)
    references public.campaign_combat_encounters (id, campaign_id) on delete set null (encounter_id)
);

create index campaign_combat_encounters_campaign_created_idx
  on public.campaign_combat_encounters (campaign_id, created_at desc, id desc);
create index campaign_combat_participants_order_idx
  on public.campaign_combat_participants (encounter_id, turn_order, joined_at, id);
create index campaign_combat_turns_round_order_idx
  on public.campaign_combat_turns (encounter_id, round_number, turn_order);
create unique index campaign_combat_turns_one_active_idx
  on public.campaign_combat_turns (encounter_id, round_number)
  where status = 'active';
create index campaign_combat_events_history_idx
  on public.campaign_combat_events (encounter_id, occurred_at desc, id desc);

create or replace function public.set_campaign_combat_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger campaign_combat_encounters_set_updated_at
  before update on public.campaign_combat_encounters
  for each row execute function public.set_campaign_combat_updated_at();

create or replace function public.record_campaign_combat_event(
  p_campaign_id uuid,
  p_encounter_id uuid,
  p_actor_id uuid,
  p_round_number integer,
  p_event_type text,
  p_summary text,
  p_participant_id uuid default null,
  p_target_participant_id uuid default null,
  p_turn_id uuid default null,
  p_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid;
begin
  insert into public.campaign_combat_events (
    campaign_id, encounter_id, actor_id, round_number, event_type, summary,
    participant_id, target_participant_id, turn_id, details
  )
  values (
    p_campaign_id, p_encounter_id, p_actor_id, p_round_number, p_event_type,
    p_summary, p_participant_id, p_target_participant_id, p_turn_id,
    coalesce(p_details, '{}'::jsonb)
  )
  returning id into v_event_id;
  return v_event_id;
end;
$$;

create or replace function public.apply_campaign_combat_command(
  p_campaign_id uuid,
  p_actor_id uuid,
  p_request_id uuid,
  p_command text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campaign_owner_id uuid;
  v_member_role text;
  v_encounter public.campaign_combat_encounters%rowtype;
  v_participant public.campaign_combat_participants%rowtype;
  v_target public.campaign_combat_participants%rowtype;
  v_turn public.campaign_combat_turns%rowtype;
  v_operation public.campaign_combat_operations%rowtype;
  v_region_id uuid;
  v_zone_id uuid;
  v_place_id uuid;
  v_region_name text;
  v_zone_name text;
  v_place_name text;
  v_character_name text;
  v_character_status text;
  v_character_owner_id uuid;
  v_encounter_id uuid;
  v_participant_id uuid;
  v_target_id uuid;
  v_turn_id uuid;
  v_request_hash text;
  v_distance text;
  v_expected_distance text;
  v_new_status text;
  v_score integer;
  v_round integer;
  v_next_participant_id uuid;
  v_next_turn_id uuid;
  v_event_id uuid;
  v_event_type text;
  v_summary text;
  v_result jsonb;
  v_item jsonb;
  v_from_distance text;
  v_to_distance text;
  v_order_json jsonb;
  v_is_owner boolean;
  v_inactive_character boolean;
begin
  if p_payload is null or pg_catalog.jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Combat payload must be a JSON object.' using errcode = '22023';
  end if;

  select c.owner_id into v_campaign_owner_id
  from public.campaigns as c
  where c.id = p_campaign_id;
  if not found then
    raise exception 'Campaign does not exist.' using errcode = '42501';
  end if;

  select cm.member_role into v_member_role
  from public.campaign_members as cm
  where cm.campaign_id = p_campaign_id and cm.user_id = p_actor_id
  for key share;
  if not found then
    raise exception 'Actor is not a campaign member.' using errcode = '42501';
  end if;
  v_is_owner := v_campaign_owner_id = p_actor_id;

  v_request_hash := pg_catalog.md5(p_command || ':' || p_payload::text);
  insert into public.campaign_combat_operations (
    campaign_id, request_id, actor_id, command, request_hash
  )
  values (p_campaign_id, p_request_id, p_actor_id, p_command, v_request_hash)
  on conflict (campaign_id, request_id) do nothing;

  select * into v_operation
  from public.campaign_combat_operations
  where campaign_id = p_campaign_id and request_id = p_request_id
  for update;
  if v_operation.actor_id <> p_actor_id
    or v_operation.command <> p_command
    or v_operation.request_hash <> v_request_hash then
    raise exception 'Idempotency key was reused with a different combat command.'
      using errcode = '23505';
  end if;
  if v_operation.result is not null then
    return v_operation.result;
  end if;

  if p_command = 'create_encounter' then
    if not v_is_owner then
      raise exception 'Only the campaign owner can create an encounter.'
        using errcode = '42501';
    end if;

    v_region_id := nullif(p_payload ->> 'regionId', '')::uuid;
    v_zone_id := nullif(p_payload ->> 'zoneId', '')::uuid;
    v_place_id := nullif(p_payload ->> 'placeId', '')::uuid;
    if v_place_id is not null and v_zone_id is null then
      raise exception 'A place requires a zone.' using errcode = '22023';
    end if;
    if v_region_id is not null then
      select r.name into v_region_name
      from public.campaign_exploration_regions as r
      where r.id = v_region_id and r.campaign_id = p_campaign_id;
      if not found then
        raise exception 'Region does not belong to this campaign.' using errcode = '23503';
      end if;
    end if;
    if v_zone_id is not null then
      select z.region_id, z.name into v_region_id, v_zone_name
      from public.campaign_exploration_zones as z
      where z.id = v_zone_id and z.campaign_id = p_campaign_id;
      if not found then
        raise exception 'Zone does not belong to this campaign.' using errcode = '23503';
      end if;
      select r.name into v_region_name
      from public.campaign_exploration_regions as r
      where r.id = v_region_id and r.campaign_id = p_campaign_id;
      if p_payload ->> 'regionId' is not null
        and (p_payload ->> 'regionId')::uuid <> v_region_id then
        raise exception 'Zone and region do not match.' using errcode = '22023';
      end if;
    end if;
    if v_place_id is not null then
      select p.name into v_place_name
      from public.campaign_exploration_places as p
      where p.id = v_place_id and p.campaign_id = p_campaign_id and p.zone_id = v_zone_id;
      if not found then
        raise exception 'Place does not belong to the selected campaign zone.' using errcode = '23503';
      end if;
    end if;

    insert into public.campaign_combat_encounters (
      campaign_id, created_by, region_id, zone_id, place_id,
      region_name_snapshot, zone_name_snapshot, place_name_snapshot
    )
    values (
      p_campaign_id, p_actor_id, v_region_id, v_zone_id, v_place_id,
      v_region_name, v_zone_name, v_place_name
    )
    returning id into v_encounter_id;
    perform public.record_campaign_combat_event(
      p_campaign_id, v_encounter_id, p_actor_id, 0,
      'encounter_created', 'Encontro criado em preparação.',
      null, null, null,
      pg_catalog.jsonb_build_object(
        'regionId', v_region_id, 'zoneId', v_zone_id, 'placeId', v_place_id
      )
    );
    v_result := pg_catalog.jsonb_build_object(
      'encounterId', v_encounter_id, 'command', p_command, 'status', 'preparation'
    );
  else
    v_encounter_id := nullif(p_payload ->> 'encounterId', '')::uuid;
    if v_encounter_id is null then
      raise exception 'Encounter id is required.' using errcode = '22023';
    end if;
    select * into v_encounter
    from public.campaign_combat_encounters as e
    where e.id = v_encounter_id and e.campaign_id = p_campaign_id
    for update;
    if not found then
      raise exception 'Encounter does not belong to this campaign.' using errcode = '23503';
    end if;

    if p_command in (
      'add_participant', 'register_initiative', 'set_distance',
      'configure_movement', 'configure_reactions', 'set_participant_status', 'start_encounter'
    ) and not v_is_owner then
      raise exception 'Only the campaign owner can configure an encounter.'
        using errcode = '42501';
    end if;

    if p_command = 'add_participant' then
      if v_encounter.status <> 'preparation' then
        raise exception 'Participants can only be added during preparation.'
          using errcode = '55000';
      end if;
      v_participant_id := nullif(p_payload ->> 'characterId', '')::uuid;
      select cc.owner_id, cc.name, cc.status
      into v_character_owner_id, v_character_name, v_character_status
      from public.campaign_characters as cc
      where cc.id = v_participant_id and cc.campaign_id = p_campaign_id
      for update;
      if not found then
        raise exception 'Character does not belong to this campaign.'
          using errcode = '23503';
      end if;
      if v_character_status <> 'active' then
        raise exception 'Inactive characters cannot be added to an encounter.'
          using errcode = '22023';
      end if;
      insert into public.campaign_combat_participants (
        encounter_id, campaign_id, entity_type, entity_id, character_id,
        display_name, controller_user_id
      )
      values (
        v_encounter_id, p_campaign_id, 'character', v_participant_id, v_participant_id,
        v_character_name, v_character_owner_id
      )
      returning id into v_participant_id;
      perform public.record_campaign_combat_event(
        p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
        'participant_added', 'Personagem incluído no encontro.',
        v_participant_id, null, null,
        pg_catalog.jsonb_build_object('entityType', 'character', 'entityId', p_payload ->> 'characterId',
          'name', v_character_name)
      );
      v_result := pg_catalog.jsonb_build_object(
        'encounterId', v_encounter_id, 'command', p_command, 'participantId', v_participant_id
      );
    elsif p_command = 'register_initiative' then
      if v_encounter.status <> 'preparation' then
        raise exception 'Initiative can only be registered during preparation.'
          using errcode = '55000';
      end if;
      v_participant_id := nullif(p_payload ->> 'participantId', '')::uuid;
      v_score := (p_payload ->> 'score')::integer;
      if v_score is null or v_score < -1000000 or v_score > 1000000 then
        raise exception 'Initiative score is outside the accepted range.' using errcode = '22023';
      end if;
      update public.campaign_combat_participants
      set initiative_score = v_score, turn_order = null
      where encounter_id = v_encounter_id and campaign_id = p_campaign_id
        and id = v_participant_id;
      if not found then
        raise exception 'Participant does not belong to this encounter.'
          using errcode = '23503';
      end if;
      perform public.record_campaign_combat_event(
        p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
        'initiative_registered', 'Iniciativa registrada manualmente.',
        v_participant_id, null, null,
        pg_catalog.jsonb_build_object('score', v_score, 'source', 'manual')
      );
      v_result := pg_catalog.jsonb_build_object(
        'encounterId', v_encounter_id, 'command', p_command,
        'participantId', v_participant_id, 'initiative', v_score
      );
    elsif p_command = 'set_distance' then
      if v_encounter.status <> 'preparation' then
        raise exception 'Initial distances can only be set during preparation.'
          using errcode = '55000';
      end if;
      v_participant_id := nullif(p_payload ->> 'participantAId', '')::uuid;
      v_target_id := nullif(p_payload ->> 'participantBId', '')::uuid;
      v_distance := p_payload ->> 'distance';
      if v_participant_id is null or v_target_id is null or v_participant_id = v_target_id
        or v_distance is null or v_distance not in ('ENGAGED', 'NEAR', 'FAR', 'VERY_FAR') then
        raise exception 'Invalid participant pair or distance.' using errcode = '22023';
      end if;
      if not exists (
        select 1 from public.campaign_combat_participants as cp
        where cp.id = v_participant_id and cp.encounter_id = v_encounter_id
          and cp.campaign_id = p_campaign_id and cp.status = 'active'
      ) or not exists (
        select 1 from public.campaign_combat_participants as cp
        where cp.id = v_target_id and cp.encounter_id = v_encounter_id
          and cp.campaign_id = p_campaign_id and cp.status = 'active'
      ) then
        raise exception 'Both distance endpoints must be active participants in this encounter.'
          using errcode = '23503';
      end if;
      insert into public.campaign_combat_distances (
        encounter_id, campaign_id, participant_low_id, participant_high_id, distance
      )
      values (
        v_encounter_id, p_campaign_id, least(v_participant_id, v_target_id),
        greatest(v_participant_id, v_target_id), v_distance
      )
      on conflict (encounter_id, participant_low_id, participant_high_id)
      do update set distance = excluded.distance, updated_at = pg_catalog.now();
      perform public.record_campaign_combat_event(
        p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
        'participant_state_changed', 'Relação inicial de distância registrada.',
        v_participant_id, v_target_id, null,
        pg_catalog.jsonb_build_object('distance', v_distance)
      );
      v_result := pg_catalog.jsonb_build_object(
        'encounterId', v_encounter_id, 'command', p_command, 'distance', v_distance
      );
    elsif p_command = 'configure_movement' then
      if v_encounter.status <> 'preparation' then
        raise exception 'Movement transitions can only be configured during preparation.'
          using errcode = '55000';
      end if;
      if pg_catalog.jsonb_typeof(p_payload -> 'transitions') is distinct from 'array'
        or pg_catalog.jsonb_array_length(p_payload -> 'transitions') > 12 then
        raise exception 'Movement transitions must be an array of at most 12 entries.'
          using errcode = '22023';
      end if;
      for v_item in select value from pg_catalog.jsonb_array_elements(p_payload -> 'transitions')
      loop
        if pg_catalog.jsonb_typeof(v_item) <> 'object'
          or not (v_item ? 'from') or not (v_item ? 'to')
          or v_item - 'from' - 'to' <> '{}'::jsonb then
          raise exception 'A movement transition must contain only from and to.'
            using errcode = '22023';
        end if;
        v_from_distance := v_item ->> 'from';
        v_to_distance := v_item ->> 'to';
        if v_from_distance is null or v_to_distance is null
          or v_from_distance not in ('ENGAGED', 'NEAR', 'FAR', 'VERY_FAR')
          or v_to_distance not in ('ENGAGED', 'NEAR', 'FAR', 'VERY_FAR')
          or v_from_distance = v_to_distance then
          raise exception 'Movement transition distances are invalid.'
            using errcode = '22023';
        end if;
      end loop;
      if exists (
        select 1
        from pg_catalog.jsonb_array_elements(p_payload -> 'transitions') as transition(value)
        group by transition.value ->> 'from', transition.value ->> 'to'
        having pg_catalog.count(*) > 1
      ) then
        raise exception 'Duplicate movement transitions are not allowed.' using errcode = '22023';
      end if;
      update public.campaign_combat_encounters
      set movement_transitions = p_payload -> 'transitions'
      where id = v_encounter_id and campaign_id = p_campaign_id;
      perform public.record_campaign_combat_event(
        p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
        'participant_state_changed', 'Transições de movimento configuradas.',
        null, null, null,
        pg_catalog.jsonb_build_object('movementTransitions', p_payload -> 'transitions')
      );
      v_result := pg_catalog.jsonb_build_object(
        'encounterId', v_encounter_id, 'command', p_command,
        'movementTransitions', p_payload -> 'transitions'
      );
    elsif p_command = 'set_participant_status' then
      if v_encounter.status <> 'preparation' then
        raise exception 'Participant status can only be configured during preparation.'
          using errcode = '55000';
      end if;
      v_participant_id := nullif(p_payload ->> 'participantId', '')::uuid;
      v_new_status := p_payload ->> 'status';
      if v_new_status is null or v_new_status not in ('active', 'inactive', 'withdrawn') then
        raise exception 'Participant status is invalid.' using errcode = '22023';
      end if;
      update public.campaign_combat_participants
      set status = v_new_status
      where id = v_participant_id and encounter_id = v_encounter_id and campaign_id = p_campaign_id;
      if not found then
        raise exception 'Participant does not belong to this encounter.'
          using errcode = '23503';
      end if;
      perform public.record_campaign_combat_event(
        p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
        'participant_state_changed', 'Estado de participação alterado.',
        v_participant_id, null, null,
        pg_catalog.jsonb_build_object('status', v_new_status)
      );
      v_result := pg_catalog.jsonb_build_object(
        'encounterId', v_encounter_id, 'command', p_command,
        'participantId', v_participant_id, 'status', v_new_status
      );
    elsif p_command = 'configure_reactions' then
      if v_encounter.status <> 'preparation' then
        raise exception 'Reaction triggers can only be configured during preparation.'
          using errcode = '55000';
      end if;
      if pg_catalog.jsonb_typeof(p_payload -> 'triggerTypes') is distinct from 'array'
        or pg_catalog.jsonb_array_length(p_payload -> 'triggerTypes') > 12 then
        raise exception 'Reaction trigger types must be an array of at most 12 entries.'
          using errcode = '22023';
      end if;
      for v_item in select value from pg_catalog.jsonb_array_elements(p_payload -> 'triggerTypes')
      loop
        v_event_type := v_item #>> '{}';
        if pg_catalog.jsonb_typeof(v_item) <> 'string'
          or v_event_type not in (
            'encounter_created', 'participant_added', 'initiative_registered',
            'participant_state_changed', 'encounter_started', 'turn_started',
            'turn_ended', 'round_ended', 'action_used', 'movement',
            'reaction_used', 'encounter_ended'
          ) then
          raise exception 'Reaction trigger event type is invalid.' using errcode = '22023';
        end if;
      end loop;
      if exists (
        select 1
        from pg_catalog.jsonb_array_elements(p_payload -> 'triggerTypes') as trigger_type(value)
        group by trigger_type.value
        having pg_catalog.count(*) > 1
      ) then
        raise exception 'Duplicate reaction trigger types are not allowed.' using errcode = '22023';
      end if;
      update public.campaign_combat_encounters
      set reaction_trigger_types = p_payload -> 'triggerTypes'
      where id = v_encounter_id and campaign_id = p_campaign_id;
      perform public.record_campaign_combat_event(
        p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
        'participant_state_changed', 'Gatilhos de reação configurados.',
        null, null, null,
        pg_catalog.jsonb_build_object('reactionTriggerTypes', p_payload -> 'triggerTypes')
      );
      v_result := pg_catalog.jsonb_build_object(
        'encounterId', v_encounter_id, 'command', p_command,
        'reactionTriggerTypes', p_payload -> 'triggerTypes'
      );
    elsif p_command = 'start_encounter' then
      if v_encounter.status <> 'preparation' then
        raise exception 'Only an encounter in preparation can be started.'
          using errcode = '55000';
      end if;
      if not exists (
        select 1 from public.campaign_combat_participants as cp
        where cp.encounter_id = v_encounter_id and cp.campaign_id = p_campaign_id and cp.status = 'active'
      ) or exists (
        select 1 from public.campaign_combat_participants as cp
        where cp.encounter_id = v_encounter_id and cp.campaign_id = p_campaign_id
          and cp.status = 'active' and cp.initiative_score is null
      ) then
        raise exception 'Every active participant needs an initiative before the encounter starts.'
          using errcode = '22023';
      end if;
      if exists (
        select 1
        from public.campaign_combat_participants as a
        join public.campaign_combat_participants as b
          on b.encounter_id = a.encounter_id and b.campaign_id = a.campaign_id
         and b.id > a.id and b.status = 'active'
        where a.encounter_id = v_encounter_id and a.campaign_id = p_campaign_id and a.status = 'active'
          and not exists (
            select 1 from public.campaign_combat_distances as d
            where d.encounter_id = v_encounter_id and d.campaign_id = p_campaign_id
              and d.participant_low_id = a.id and d.participant_high_id = b.id
          )
      ) then
        raise exception 'Every active participant pair needs a distance relation before start.'
          using errcode = '22023';
      end if;
      perform cc.id
      from public.campaign_combat_participants as cp
      join public.campaign_characters as cc
        on cc.id = cp.entity_id and cc.campaign_id = cp.campaign_id
      where cp.encounter_id = v_encounter_id and cp.campaign_id = p_campaign_id
        and cp.status = 'active' and cp.entity_type = 'character'
      for update of cc;
      if exists (
        select 1
        from public.campaign_combat_participants as cp
        where cp.encounter_id = v_encounter_id and cp.campaign_id = p_campaign_id
          and cp.status = 'active' and cp.entity_type = 'character'
          and not exists (
            select 1 from public.campaign_characters as cc
            where cc.id = cp.entity_id and cc.campaign_id = cp.campaign_id and cc.status = 'active'
          )
      ) then
        raise exception 'Inactive characters cannot enter an active encounter.'
          using errcode = '22023';
      end if;

      with ordered_participants as (
        select cp.id,
          pg_catalog.row_number() over (
            order by cp.initiative_score desc, cp.joined_at asc, cp.id asc
          )::integer as calculated_order
        from public.campaign_combat_participants as cp
        where cp.encounter_id = v_encounter_id and cp.campaign_id = p_campaign_id
          and cp.status = 'active'
      )
      update public.campaign_combat_participants as cp
      set turn_order = ordered_participants.calculated_order
      from ordered_participants
      where cp.id = ordered_participants.id;

      insert into public.campaign_combat_turns (
        encounter_id, campaign_id, participant_id, round_number, turn_order, status, started_at
      )
      select v_encounter_id, p_campaign_id, cp.id, 1, cp.turn_order, 'pending', null
      from public.campaign_combat_participants as cp
      where cp.encounter_id = v_encounter_id and cp.campaign_id = p_campaign_id and cp.status = 'active'
      order by cp.turn_order;
      select cp.id into v_next_participant_id
      from public.campaign_combat_participants as cp
      where cp.encounter_id = v_encounter_id and cp.campaign_id = p_campaign_id
        and cp.status = 'active' and cp.turn_order = 1;
      update public.campaign_combat_turns
      set status = 'active', started_at = pg_catalog.now()
      where encounter_id = v_encounter_id and campaign_id = p_campaign_id
        and round_number = 1 and participant_id = v_next_participant_id
      returning id into v_turn_id;
      update public.campaign_combat_encounters
      set status = 'active', current_round = 1,
        active_participant_id = v_next_participant_id, started_at = pg_catalog.now()
      where id = v_encounter_id and campaign_id = p_campaign_id;
      perform public.record_campaign_combat_event(
        p_campaign_id, v_encounter_id, p_actor_id, 1,
        'encounter_started', 'Encontro iniciado.',
        null, null, null, '{}'::jsonb
      );
      perform public.record_campaign_combat_event(
        p_campaign_id, v_encounter_id, p_actor_id, 1,
        'turn_started', 'Turno iniciado.',
        v_next_participant_id, null, v_turn_id,
        pg_catalog.jsonb_build_object('turnOrder', 1)
      );
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'participantId', cp.id, 'initiative', cp.initiative_score, 'turnOrder', cp.turn_order
        ) order by cp.turn_order
      ) into v_order_json
      from public.campaign_combat_participants as cp
      where cp.encounter_id = v_encounter_id and cp.campaign_id = p_campaign_id and cp.status = 'active';
      v_result := pg_catalog.jsonb_build_object(
        'encounterId', v_encounter_id, 'command', p_command,
        'status', 'active', 'round', 1, 'activeParticipantId', v_next_participant_id,
        'initiativeOrder', v_order_json
      );
    elsif p_command in ('use_action', 'move', 'advance_turn', 'end_round', 'use_reaction') then
      if v_encounter.status <> 'active' then
        raise exception 'Combat commands require an active encounter.' using errcode = '55000';
      end if;

      if p_command in ('use_action', 'move', 'advance_turn', 'end_round') then
        select * into v_turn
        from public.campaign_combat_turns as t
        where t.encounter_id = v_encounter_id and t.campaign_id = p_campaign_id
          and t.round_number = v_encounter.current_round
          and t.participant_id = v_encounter.active_participant_id and t.status = 'active'
        for update;
        if not found then
          raise exception 'Encounter has no active turn.' using errcode = '55000';
        end if;
        select * into v_participant
        from public.campaign_combat_participants as cp
        where cp.id = v_turn.participant_id and cp.encounter_id = v_encounter_id
          and cp.campaign_id = p_campaign_id
        for key share;
        if not found or v_participant.status <> 'active' then
          raise exception 'Inactive participants cannot act.' using errcode = '22023';
        end if;
        if not v_is_owner and v_participant.controller_user_id is distinct from p_actor_id then
          raise exception 'Only the active participant controller can use this turn.'
            using errcode = '42501';
        end if;
        v_inactive_character := false;
        if v_participant.entity_type = 'character' then
          select cc.status into v_character_status
          from public.campaign_characters as cc
          where cc.id = v_participant.entity_id and cc.campaign_id = p_campaign_id
          for update;
          v_inactive_character := not found or v_character_status <> 'active';
        end if;
        if v_inactive_character and p_command in ('use_action', 'move') then
          raise exception 'Inactive characters cannot act.' using errcode = '22023';
        end if;
        if v_inactive_character and p_command in ('advance_turn', 'end_round') and not v_is_owner then
          raise exception 'The campaign owner must skip an inactive character turn.'
            using errcode = '42501';
        end if;
      else
        v_participant_id := nullif(p_payload ->> 'participantId', '')::uuid;
        select * into v_participant
        from public.campaign_combat_participants as cp
        where cp.id = v_participant_id and cp.encounter_id = v_encounter_id
          and cp.campaign_id = p_campaign_id
        for key share;
        if not found or v_participant.status <> 'active' then
          raise exception 'Inactive or missing participant cannot react.' using errcode = '22023';
        end if;
        if not v_is_owner and v_participant.controller_user_id is distinct from p_actor_id then
          raise exception 'Only the participant controller can use its reaction.'
            using errcode = '42501';
        end if;
        if v_participant.entity_type = 'character' then
          select cc.status into v_character_status
          from public.campaign_characters as cc
          where cc.id = v_participant.entity_id and cc.campaign_id = p_campaign_id
          for update;
          if not found or v_character_status <> 'active' then
            raise exception 'Inactive characters cannot react.' using errcode = '22023';
          end if;
        end if;
        select * into v_turn
        from public.campaign_combat_turns as t
        where t.encounter_id = v_encounter_id and t.campaign_id = p_campaign_id
          and t.round_number = v_encounter.current_round and t.participant_id = v_participant_id
        for update;
        if not found then
          raise exception 'Participant has no turn in the current round.' using errcode = '22023';
        end if;
      end if;

      if p_command = 'use_action' then
        v_participant_id := v_participant.id;
        if nullif(p_payload ->> 'participantId', '')::uuid is distinct from v_participant_id then
          raise exception 'Only the active participant can use a main action.'
            using errcode = '42501';
        end if;
        if v_turn.main_action_used then
          raise exception 'The main action was already used this turn.' using errcode = '22023';
        end if;
        if pg_catalog.jsonb_typeof(p_payload -> 'action') is distinct from 'object'
          or p_payload #>> '{action,key}' is null
          or pg_catalog.char_length(pg_catalog.btrim(p_payload #>> '{action,key}')) not between 1 and 80
          or p_payload #>> '{action,key}' !~ '^[a-zA-Z0-9._-]+$'
          or p_payload #>> '{action,description}' is null
          or pg_catalog.char_length(pg_catalog.btrim(p_payload #>> '{action,description}')) not between 1 and 300
          or (p_payload -> 'action') - 'key' - 'description' <> '{}'::jsonb then
          raise exception 'Action description is invalid.' using errcode = '22023';
        end if;
        update public.campaign_combat_turns
        set main_action_used = true
        where id = v_turn.id;
        perform public.record_campaign_combat_event(
          p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
          'action_used', 'Ação principal registrada.',
          v_participant_id, null, v_turn.id,
          p_payload -> 'action'
        );
        v_result := pg_catalog.jsonb_build_object(
          'encounterId', v_encounter_id, 'command', p_command,
          'participantId', v_participant_id, 'mainActionUsed', true
        );
      elsif p_command = 'move' then
        v_participant_id := v_participant.id;
        if nullif(p_payload ->> 'participantId', '')::uuid is distinct from v_participant_id then
          raise exception 'Only the active participant can move.' using errcode = '42501';
        end if;
        if v_turn.movement_used then
          raise exception 'Movement was already used this turn.' using errcode = '22023';
        end if;
        v_target_id := nullif(p_payload ->> 'targetParticipantId', '')::uuid;
        if v_target_id = v_participant_id then
          raise exception 'A participant cannot move relative to itself.' using errcode = '22023';
        end if;
        select * into v_target
        from public.campaign_combat_participants as cp
        where cp.id = v_target_id and cp.encounter_id = v_encounter_id
          and cp.campaign_id = p_campaign_id and cp.status = 'active'
          and (
            cp.entity_type <> 'character'
            or exists (
              select 1 from public.campaign_characters as cc
              where cc.id = cp.entity_id and cc.campaign_id = cp.campaign_id and cc.status = 'active'
            )
          )
        for key share;
        if not found then
          raise exception 'Movement target is not an active participant in this encounter.'
            using errcode = '23503';
        end if;
        if v_target.entity_type = 'character' then
          select cc.status into v_character_status
          from public.campaign_characters as cc
          where cc.id = v_target.entity_id and cc.campaign_id = p_campaign_id
          for update;
          if not found or v_character_status <> 'active' then
            raise exception 'Inactive characters cannot be movement targets.' using errcode = '22023';
          end if;
        end if;
        v_expected_distance := p_payload ->> 'expectedDistance';
        v_distance := p_payload ->> 'distance';
        if v_expected_distance is null or v_distance is null
          or v_expected_distance not in ('ENGAGED', 'NEAR', 'FAR', 'VERY_FAR')
          or v_distance not in ('ENGAGED', 'NEAR', 'FAR', 'VERY_FAR')
          or v_expected_distance = v_distance then
          raise exception 'Movement distance transition is invalid.' using errcode = '22023';
        end if;
        if not exists (
          select 1
          from public.campaign_combat_encounters as e,
            pg_catalog.jsonb_array_elements(e.movement_transitions) as transition(value)
          where e.id = v_encounter_id and e.campaign_id = p_campaign_id
            and transition.value ->> 'from' = v_expected_distance
            and transition.value ->> 'to' = v_distance
        ) then
          raise exception 'This distance transition is not configured for the encounter.'
            using errcode = '22023';
        end if;
        update public.campaign_combat_distances
        set distance = v_distance, updated_at = pg_catalog.now()
        where encounter_id = v_encounter_id and campaign_id = p_campaign_id
          and participant_low_id = least(v_participant_id, v_target_id)
          and participant_high_id = greatest(v_participant_id, v_target_id)
          and distance = v_expected_distance;
        if not found then
          raise exception 'The distance relation changed or is not initialized.'
            using errcode = '55000';
        end if;
        update public.campaign_combat_turns
        set movement_used = true
        where id = v_turn.id;
        perform public.record_campaign_combat_event(
          p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
          'movement', 'Relação de distância alterada.',
          v_participant_id, v_target_id, v_turn.id,
          pg_catalog.jsonb_build_object('from', v_expected_distance, 'to', v_distance)
        );
        v_result := pg_catalog.jsonb_build_object(
          'encounterId', v_encounter_id, 'command', p_command,
          'participantId', v_participant_id, 'targetParticipantId', v_target_id,
          'from', v_expected_distance, 'to', v_distance, 'movementUsed', true
        );
      elsif p_command = 'advance_turn' then
        select t.id into v_next_turn_id
        from public.campaign_combat_turns as t
        where t.encounter_id = v_encounter_id and t.campaign_id = p_campaign_id
          and t.round_number = v_encounter.current_round and t.status = 'pending'
          and t.turn_order > v_turn.turn_order
        order by t.turn_order
        limit 1
        for update;
        if v_next_turn_id is null then
          raise exception 'The round is at its final turn; end the round explicitly.'
            using errcode = '22023';
        end if;
        update public.campaign_combat_turns
        set status = 'completed', ended_at = pg_catalog.now()
        where id = v_turn.id;
        perform public.record_campaign_combat_event(
          p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
          'turn_ended',
          case when v_inactive_character then 'Turno ignorado: personagem inativo.'
            else 'Turno encerrado.' end,
          v_participant.id, null, v_turn.id,
          pg_catalog.jsonb_build_object('skipped', v_inactive_character)
        );
        update public.campaign_combat_turns
        set status = 'active', started_at = pg_catalog.now()
        where id = v_next_turn_id
        returning participant_id into v_next_participant_id;
        update public.campaign_combat_encounters
        set active_participant_id = v_next_participant_id
        where id = v_encounter_id and campaign_id = p_campaign_id;
        perform public.record_campaign_combat_event(
          p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
          'turn_started', 'Turno iniciado.',
          v_next_participant_id, null, v_next_turn_id, '{}'::jsonb
        );
        v_result := pg_catalog.jsonb_build_object(
          'encounterId', v_encounter_id, 'command', p_command,
          'round', v_encounter.current_round, 'activeParticipantId', v_next_participant_id
        );
      elsif p_command = 'end_round' then
        if exists (
          select 1 from public.campaign_combat_turns as t
          where t.encounter_id = v_encounter_id and t.campaign_id = p_campaign_id
            and t.round_number = v_encounter.current_round and t.status = 'pending'
        ) or v_turn.turn_order <> (
          select pg_catalog.max(cp.turn_order)
          from public.campaign_combat_participants as cp
          where cp.encounter_id = v_encounter_id and cp.campaign_id = p_campaign_id and cp.status = 'active'
        ) then
          raise exception 'A round can only end after the final active participant turn.'
            using errcode = '22023';
        end if;
        update public.campaign_combat_turns
        set status = 'completed', ended_at = pg_catalog.now()
        where id = v_turn.id;
        perform public.record_campaign_combat_event(
          p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
          'turn_ended',
          case when v_inactive_character then 'Turno ignorado: personagem inativo.'
            else 'Turno encerrado.' end,
          v_participant.id, null, v_turn.id,
          pg_catalog.jsonb_build_object('skipped', v_inactive_character)
        );
        perform public.record_campaign_combat_event(
          p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
          'round_ended', 'Rodada encerrada.',
          null, null, null, pg_catalog.jsonb_build_object('round', v_encounter.current_round)
        );
        v_round := v_encounter.current_round + 1;
        insert into public.campaign_combat_turns (
          encounter_id, campaign_id, participant_id, round_number, turn_order, status
        )
        select v_encounter_id, p_campaign_id, cp.id, v_round, cp.turn_order, 'pending'
        from public.campaign_combat_participants as cp
        where cp.encounter_id = v_encounter_id and cp.campaign_id = p_campaign_id and cp.status = 'active'
        order by cp.turn_order;
        select cp.id into v_next_participant_id
        from public.campaign_combat_participants as cp
        where cp.encounter_id = v_encounter_id and cp.campaign_id = p_campaign_id
          and cp.status = 'active' and cp.turn_order = 1;
        update public.campaign_combat_turns
        set status = 'active', started_at = pg_catalog.now()
        where encounter_id = v_encounter_id and campaign_id = p_campaign_id
          and round_number = v_round and participant_id = v_next_participant_id
        returning id into v_next_turn_id;
        update public.campaign_combat_encounters
        set current_round = v_round, active_participant_id = v_next_participant_id
        where id = v_encounter_id and campaign_id = p_campaign_id;
        perform public.record_campaign_combat_event(
          p_campaign_id, v_encounter_id, p_actor_id, v_round,
          'turn_started', 'Turno iniciado.',
          v_next_participant_id, null, v_next_turn_id,
          pg_catalog.jsonb_build_object('turnOrder', 1)
        );
        v_result := pg_catalog.jsonb_build_object(
          'encounterId', v_encounter_id, 'command', p_command,
          'round', v_round, 'activeParticipantId', v_next_participant_id
        );
      else
        v_participant_id := v_participant.id;
        if v_turn.reaction_used then
          raise exception 'The reaction was already used this round.' using errcode = '22023';
        end if;
        v_event_id := nullif(p_payload ->> 'triggerEventId', '')::uuid;
        if not exists (
          select 1
          from public.campaign_combat_events as e,
            pg_catalog.jsonb_array_elements_text(v_encounter.reaction_trigger_types) as allowed_type(event_type)
          where e.id = v_event_id and e.encounter_id = v_encounter_id
            and e.campaign_id = p_campaign_id and e.round_number = v_encounter.current_round
            and allowed_type.event_type = e.event_type
        ) then
          raise exception 'Reaction trigger must match an event type configured for this round.'
            using errcode = '22023';
        end if;
        update public.campaign_combat_turns
        set reaction_used = true
        where id = v_turn.id;
        perform public.record_campaign_combat_event(
          p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
          'reaction_used', 'Reação registrada.',
          v_participant_id, null, v_turn.id,
          pg_catalog.jsonb_build_object('triggerEventId', v_event_id)
        );
        v_result := pg_catalog.jsonb_build_object(
          'encounterId', v_encounter_id, 'command', p_command,
          'participantId', v_participant_id, 'reactionUsed', true,
          'triggerEventId', v_event_id
        );
      end if;
    elsif p_command = 'end_encounter' then
      v_new_status := p_payload ->> 'status';
      if v_new_status is null or v_new_status not in ('completed', 'cancelled') then
        raise exception 'Encounter ending status is invalid.' using errcode = '22023';
      end if;
      if not v_is_owner then
        raise exception 'Only the campaign owner can end an encounter.'
          using errcode = '42501';
      end if;
      if (v_new_status = 'completed' and v_encounter.status <> 'active')
        or (v_new_status = 'cancelled' and v_encounter.status not in ('preparation', 'active')) then
        raise exception 'Encounter cannot transition to the requested ending state.'
          using errcode = '55000';
      end if;
      if v_encounter.active_participant_id is not null then
        update public.campaign_combat_turns
        set status = 'completed', ended_at = pg_catalog.now()
        where encounter_id = v_encounter_id and campaign_id = p_campaign_id
          and round_number = v_encounter.current_round
          and participant_id = v_encounter.active_participant_id and status = 'active'
        returning id into v_turn_id;
        if v_turn_id is not null then
          perform public.record_campaign_combat_event(
            p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
            'turn_ended', 'Turno encerrado pelo término do encontro.',
            v_encounter.active_participant_id, null, v_turn_id, '{}'::jsonb
          );
        end if;
      end if;
      update public.campaign_combat_encounters
      set status = v_new_status, active_participant_id = null, ended_at = pg_catalog.now()
      where id = v_encounter_id and campaign_id = p_campaign_id;
      perform public.record_campaign_combat_event(
        p_campaign_id, v_encounter_id, p_actor_id, v_encounter.current_round,
        'encounter_ended', 'Encontro encerrado.',
        null, null, null, pg_catalog.jsonb_build_object('status', v_new_status)
      );
      v_result := pg_catalog.jsonb_build_object(
        'encounterId', v_encounter_id, 'command', p_command, 'status', v_new_status
      );
    else
      raise exception 'Unsupported combat command.' using errcode = '22023';
    end if;
  end if;

  update public.campaign_combat_operations
  set encounter_id = v_encounter_id, result = v_result
  where campaign_id = p_campaign_id and request_id = p_request_id;
  return v_result;
end;
$$;

alter table public.campaign_combat_encounters enable row level security;
alter table public.campaign_combat_participants enable row level security;
alter table public.campaign_combat_turns enable row level security;
alter table public.campaign_combat_distances enable row level security;
alter table public.campaign_combat_events enable row level security;
alter table public.campaign_combat_operations enable row level security;

create policy "Campaign members can read combat encounters"
  on public.campaign_combat_encounters for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_combat_encounters.campaign_id
      and cm.user_id = (select auth.uid())
  ));
create policy "Campaign members can read combat participants"
  on public.campaign_combat_participants for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_combat_participants.campaign_id
      and cm.user_id = (select auth.uid())
  ));
create policy "Campaign members can read combat turns"
  on public.campaign_combat_turns for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_combat_turns.campaign_id
      and cm.user_id = (select auth.uid())
  ));
create policy "Campaign members can read combat distances"
  on public.campaign_combat_distances for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_combat_distances.campaign_id
      and cm.user_id = (select auth.uid())
  ));
create policy "Campaign members can read combat events"
  on public.campaign_combat_events for select
  to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_combat_events.campaign_id
      and cm.user_id = (select auth.uid())
  ));

revoke all on table
  public.campaign_combat_encounters,
  public.campaign_combat_participants,
  public.campaign_combat_turns,
  public.campaign_combat_distances,
  public.campaign_combat_events,
  public.campaign_combat_operations
from public, anon, authenticated, service_role;

grant select on table
  public.campaign_combat_encounters,
  public.campaign_combat_participants,
  public.campaign_combat_turns,
  public.campaign_combat_distances,
  public.campaign_combat_events
to authenticated, service_role;

revoke all on function public.set_campaign_combat_updated_at()
  from public, anon, authenticated, service_role;
revoke all on function public.record_campaign_combat_event(
  uuid, uuid, uuid, integer, text, text, uuid, uuid, uuid, jsonb
) from public, anon, authenticated, service_role;
revoke all on function public.apply_campaign_combat_command(
  uuid, uuid, uuid, text, jsonb
) from public, anon, authenticated, service_role;

grant execute on function public.apply_campaign_combat_command(
  uuid, uuid, uuid, text, jsonb
) to service_role;

commit;
