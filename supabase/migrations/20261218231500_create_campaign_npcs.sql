begin;

create table public.npc_templates (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete restrict,
  campaign_id uuid references public.campaigns (id) on delete cascade,
  scope text not null check (scope in ('private', 'campaign', 'public')),
  current_version integer not null default 1 check (current_version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint npc_templates_campaign_scope_check
    check ((scope = 'campaign') = (campaign_id is not null)),
  constraint npc_templates_id_campaign_key unique (id, campaign_id)
);

create table public.npc_template_versions (
  template_id uuid not null references public.npc_templates (id) on delete cascade,
  version integer not null check (version > 0),
  version_data jsonb not null check (jsonb_typeof(version_data) = 'object'),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (template_id, version)
);

create table public.npc_template_operations (
  actor_id uuid not null references public.profiles (id) on delete cascade,
  request_id uuid not null,
  command text not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{32}$'),
  result jsonb,
  created_at timestamptz not null default now(),
  primary key (actor_id, request_id)
);

create table public.campaign_npcs (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  source_template_id uuid,
  source_version integer,
  created_by uuid references public.profiles (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  normalized_name text generated always as (lower(btrim(name))) stored,
  category text not null check (char_length(btrim(category)) between 1 and 60),
  description text not null default '' check (char_length(description) <= 3000),
  narrative_traits jsonb not null default '[]'::jsonb
    check (jsonb_typeof(narrative_traits) = 'array'),
  status text not null default 'active' check (char_length(btrim(status)) between 1 and 80),
  visibility text not null default 'gm_only' check (visibility in ('gm_only', 'campaign')),
  ai_context_policy text not null default 'at_scene'
    check (ai_context_policy in ('never', 'at_scene')),
  region_id uuid,
  zone_id uuid,
  place_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaign_npcs_source_pair_check
    check ((source_template_id is null) = (source_version is null)),
  constraint campaign_npcs_source_version_fkey
    foreign key (source_template_id, source_version)
    references public.npc_template_versions (template_id, version)
    on delete set null (source_template_id, source_version),
  constraint campaign_npcs_region_campaign_fkey
    foreign key (region_id, campaign_id)
    references public.campaign_exploration_regions (id, campaign_id)
    on delete set null (region_id),
  constraint campaign_npcs_zone_campaign_fkey
    foreign key (zone_id, campaign_id)
    references public.campaign_exploration_zones (id, campaign_id)
    on delete set null (zone_id),
  constraint campaign_npcs_place_campaign_zone_fkey
    foreign key (place_id, campaign_id, zone_id)
    references public.campaign_exploration_places (id, campaign_id, zone_id)
    on delete set null (place_id),
  constraint campaign_npcs_place_requires_zone_check
    check (place_id is null or zone_id is not null),
  constraint campaign_npcs_campaign_name_key unique (campaign_id, normalized_name),
  constraint campaign_npcs_id_campaign_key unique (id, campaign_id)
);

create table public.campaign_npc_mechanics (
  campaign_id uuid not null,
  npc_id uuid not null,
  mechanical_data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(mechanical_data) = 'object'),
  current_state jsonb not null default '{}'::jsonb
    check (jsonb_typeof(current_state) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (campaign_id, npc_id),
  constraint campaign_npc_mechanics_npc_fkey
    foreign key (npc_id, campaign_id)
    references public.campaign_npcs (id, campaign_id) on delete cascade
);

create table public.campaign_npc_secrets (
  campaign_id uuid not null,
  npc_id uuid not null,
  secret_content text not null default '' check (char_length(secret_content) <= 10000),
  ai_policy text not null default 'never' check (ai_policy in ('never', 'at_scene')),
  disclosure_guidance text check (disclosure_guidance is null or char_length(disclosure_guidance) <= 2000),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (campaign_id, npc_id),
  constraint campaign_npc_secrets_npc_fkey
    foreign key (npc_id, campaign_id)
    references public.campaign_npcs (id, campaign_id) on delete cascade
);

create table public.campaign_npc_memories (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null,
  npc_id uuid not null,
  content text not null check (char_length(btrim(content)) between 1 and 3000),
  audience text not null default 'gm_only' check (audience in ('gm_only', 'players')),
  zone_id uuid,
  occurred_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  constraint campaign_npc_memories_npc_fkey
    foreign key (npc_id, campaign_id)
    references public.campaign_npcs (id, campaign_id) on delete cascade,
  constraint campaign_npc_memories_zone_campaign_fkey
    foreign key (zone_id, campaign_id)
    references public.campaign_exploration_zones (id, campaign_id) on delete set null (zone_id)
);

create table public.campaign_npc_events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null,
  npc_id uuid not null,
  actor_id uuid references public.profiles (id) on delete set null,
  event_type text not null check (char_length(btrim(event_type)) between 1 and 60),
  summary text not null check (char_length(btrim(summary)) between 1 and 2000),
  audience text not null default 'gm_only' check (audience in ('gm_only', 'players')),
  zone_id uuid,
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  occurred_at timestamptz not null default now(),
  constraint campaign_npc_events_npc_fkey
    foreign key (npc_id, campaign_id)
    references public.campaign_npcs (id, campaign_id) on delete cascade,
  constraint campaign_npc_events_zone_campaign_fkey
    foreign key (zone_id, campaign_id)
    references public.campaign_exploration_zones (id, campaign_id) on delete set null (zone_id)
);

create table public.campaign_npc_relations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null,
  npc_id uuid not null,
  target_type text not null check (target_type in ('character', 'npc')),
  target_character_id uuid,
  target_npc_id uuid,
  label text not null check (char_length(btrim(label)) between 1 and 120),
  notes text not null default '' check (char_length(notes) <= 2000),
  audience text not null default 'gm_only' check (audience in ('gm_only', 'players')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaign_npc_relations_target_check check (
    (target_type = 'character' and target_character_id is not null and target_npc_id is null)
    or (target_type = 'npc' and target_npc_id is not null and target_character_id is null)
  ),
  constraint campaign_npc_relations_source_fkey
    foreign key (npc_id, campaign_id)
    references public.campaign_npcs (id, campaign_id) on delete cascade,
  constraint campaign_npc_relations_character_fkey
    foreign key (campaign_id, target_character_id)
    references public.campaign_characters (campaign_id, id) on delete cascade,
  constraint campaign_npc_relations_target_npc_fkey
    foreign key (target_npc_id, campaign_id)
    references public.campaign_npcs (id, campaign_id) on delete cascade,
  constraint campaign_npc_relations_unique_target unique nulls not distinct
    (campaign_id, npc_id, target_type, target_character_id, target_npc_id)
);

create table public.campaign_npc_motivations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null,
  npc_id uuid not null,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  status text not null default 'active' check (status in ('active', 'fulfilled', 'abandoned')),
  audience text not null default 'gm_only' check (audience in ('gm_only', 'players')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint campaign_npc_motivations_npc_fkey
    foreign key (npc_id, campaign_id)
    references public.campaign_npcs (id, campaign_id) on delete cascade,
  constraint campaign_npc_motivations_unique_title unique (campaign_id, npc_id, title)
);

create table public.campaign_npc_proposals (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  requested_by uuid references public.profiles (id) on delete set null,
  draft jsonb not null check (
    jsonb_typeof(draft) = 'object'
    and jsonb_typeof(draft -> 'name') = 'string'
  ),
  normalized_name text generated always as (lower(btrim(draft ->> 'name'))) stored,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  npc_id uuid,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  constraint campaign_npc_proposals_npc_fkey
    foreign key (npc_id, campaign_id)
    references public.campaign_npcs (id, campaign_id) on delete set null (npc_id)
);

create table public.campaign_npc_operations (
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  request_id uuid not null,
  actor_id uuid not null references public.profiles (id) on delete restrict,
  command text not null,
  request_hash text not null check (request_hash ~ '^[0-9a-f]{32}$'),
  result jsonb,
  created_at timestamptz not null default now(),
  primary key (campaign_id, request_id)
);

create index npc_templates_owner_updated_idx
  on public.npc_templates (owner_id, updated_at desc);
create index npc_templates_campaign_updated_idx
  on public.npc_templates (campaign_id, updated_at desc) where campaign_id is not null;
create index campaign_npcs_campaign_zone_idx
  on public.campaign_npcs (campaign_id, zone_id, name);
create index campaign_npc_memories_scene_idx
  on public.campaign_npc_memories (campaign_id, npc_id, zone_id, occurred_at desc);
create index campaign_npc_events_history_idx
  on public.campaign_npc_events (campaign_id, npc_id, occurred_at desc);
create index campaign_npc_relations_character_idx
  on public.campaign_npc_relations (campaign_id, target_character_id)
  where target_character_id is not null;
create index campaign_npc_proposals_pending_idx
  on public.campaign_npc_proposals (campaign_id, created_at desc)
  where status = 'pending';
create unique index campaign_npc_proposals_pending_name_key
  on public.campaign_npc_proposals (campaign_id, normalized_name)
  where status = 'pending';

create or replace function public.set_campaign_npc_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger npc_templates_set_updated_at
  before update on public.npc_templates
  for each row execute function public.set_campaign_npc_updated_at();
create trigger campaign_npcs_set_updated_at
  before update on public.campaign_npcs
  for each row execute function public.set_campaign_npc_updated_at();
create trigger campaign_npc_mechanics_set_updated_at
  before update on public.campaign_npc_mechanics
  for each row execute function public.set_campaign_npc_updated_at();
create trigger campaign_npc_secrets_set_updated_at
  before update on public.campaign_npc_secrets
  for each row execute function public.set_campaign_npc_updated_at();
create trigger campaign_npc_relations_set_updated_at
  before update on public.campaign_npc_relations
  for each row execute function public.set_campaign_npc_updated_at();
create trigger campaign_npc_motivations_set_updated_at
  before update on public.campaign_npc_motivations
  for each row execute function public.set_campaign_npc_updated_at();

create or replace function public.apply_npc_template_command(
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
  v_operation public.npc_template_operations%rowtype;
  v_template public.npc_templates%rowtype;
  v_template_id uuid;
  v_campaign_id uuid;
  v_scope text;
  v_version integer;
  v_expected_version integer;
  v_data jsonb;
  v_hash text;
  v_result jsonb;
begin
  if p_payload is null or pg_catalog.jsonb_typeof(p_payload) <> 'object' then
    raise exception 'NPC template payload must be an object.' using errcode = '22023';
  end if;

  v_hash := pg_catalog.md5(p_command || ':' || p_payload::text);
  insert into public.npc_template_operations (actor_id, request_id, command, request_hash)
  values (p_actor_id, p_request_id, p_command, v_hash)
  on conflict (actor_id, request_id) do nothing;
  select * into v_operation
  from public.npc_template_operations
  where actor_id = p_actor_id and request_id = p_request_id
  for update;
  if v_operation.command <> p_command or v_operation.request_hash <> v_hash then
    raise exception 'NPC template idempotency key was reused.' using errcode = '23505';
  end if;
  if v_operation.result is not null then
    return v_operation.result;
  end if;

  if p_command = 'create_template' then
    v_scope := p_payload ->> 'scope';
    v_campaign_id := nullif(p_payload ->> 'campaignId', '')::uuid;
    v_data := p_payload -> 'draft';
    if v_scope not in ('private', 'campaign', 'public')
      or ((v_scope = 'campaign') <> (v_campaign_id is not null))
      or pg_catalog.jsonb_typeof(v_data) <> 'object' then
      raise exception 'Invalid NPC template input.' using errcode = '22023';
    end if;
    if v_scope = 'campaign' and not exists (
      select 1 from public.campaign_members as cm
      where cm.campaign_id = v_campaign_id and cm.user_id = p_actor_id
        and cm.member_role = 'owner'
    ) then
      raise exception 'Only the campaign owner can create a campaign template.'
        using errcode = '42501';
    end if;
    insert into public.npc_templates (owner_id, campaign_id, scope)
    values (p_actor_id, v_campaign_id, v_scope)
    returning id into v_template_id;
    insert into public.npc_template_versions (template_id, version, version_data, created_by)
    values (v_template_id, 1, v_data, p_actor_id);
    v_result := pg_catalog.jsonb_build_object(
      'templateId', v_template_id, 'version', 1, 'draft', v_data
    );
  elsif p_command = 'save_template_version' then
    v_template_id := (p_payload ->> 'templateId')::uuid;
    v_expected_version := (p_payload ->> 'expectedVersion')::integer;
    v_data := p_payload -> 'draft';
    select * into v_template
    from public.npc_templates
    where id = v_template_id
    for update;
    if not found or v_template.owner_id <> p_actor_id then
      raise exception 'NPC template not found or access denied.' using errcode = '42501';
    end if;
    if v_template.scope = 'campaign' and not exists (
      select 1 from public.campaign_members as cm
      where cm.campaign_id = v_template.campaign_id and cm.user_id = p_actor_id
        and cm.member_role = 'owner'
    ) then
      raise exception 'Only the campaign owner can update this template.'
        using errcode = '42501';
    end if;
    if v_template.current_version <> v_expected_version then
      raise exception 'NPC template version conflict.' using errcode = '40001';
    end if;
    if pg_catalog.jsonb_typeof(v_data) <> 'object' then
      raise exception 'NPC template version data must be an object.' using errcode = '22023';
    end if;
    v_version := v_template.current_version + 1;
    insert into public.npc_template_versions (template_id, version, version_data, created_by)
    values (v_template_id, v_version, v_data, p_actor_id);
    update public.npc_templates set current_version = v_version where id = v_template_id;
    v_result := pg_catalog.jsonb_build_object(
      'templateId', v_template_id, 'version', v_version, 'draft', v_data
    );
  else
    raise exception 'Unsupported NPC template command.' using errcode = '22023';
  end if;

  update public.npc_template_operations
  set result = v_result
  where actor_id = p_actor_id and request_id = p_request_id;
  return v_result;
end;
$$;

create or replace function public.apply_campaign_npc_command(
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
  v_operation public.campaign_npc_operations%rowtype;
  v_proposal public.campaign_npc_proposals%rowtype;
  v_template public.npc_templates%rowtype;
  v_npc public.campaign_npcs%rowtype;
  v_member_role text;
  v_is_owner boolean;
  v_hash text;
  v_result jsonb;
  v_draft jsonb;
  v_location jsonb;
  v_region_id uuid;
  v_zone_id uuid;
  v_place_id uuid;
  v_region_name text;
  v_zone_name text;
  v_place_name text;
  v_npc_id uuid;
  v_proposal_id uuid;
  v_template_id uuid;
  v_template_version integer;
  v_audience text;
  v_actor_name text;
  v_relation_type text;
  v_target_character_id uuid;
  v_target_npc_id uuid;
  v_item jsonb;
begin
  if p_payload is null or pg_catalog.jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Campaign NPC payload must be an object.' using errcode = '22023';
  end if;
  select cm.member_role into v_member_role
  from public.campaign_members as cm
  where cm.campaign_id = p_campaign_id and cm.user_id = p_actor_id
  for key share;
  if not found then
    raise exception 'Actor is not a campaign member.' using errcode = '42501';
  end if;
  v_is_owner := v_member_role = 'owner';
  if not v_is_owner then
    raise exception 'Only the campaign owner can write NPC campaign data.'
      using errcode = '42501';
  end if;

  v_hash := pg_catalog.md5(p_command || ':' || p_payload::text);
  insert into public.campaign_npc_operations (
    campaign_id, request_id, actor_id, command, request_hash
  )
  values (p_campaign_id, p_request_id, p_actor_id, p_command, v_hash)
  on conflict (campaign_id, request_id) do nothing;
  select * into v_operation
  from public.campaign_npc_operations
  where campaign_id = p_campaign_id and request_id = p_request_id
  for update;
  if v_operation.actor_id <> p_actor_id or v_operation.command <> p_command
    or v_operation.request_hash <> v_hash then
    raise exception 'NPC idempotency key was reused.' using errcode = '23505';
  end if;
  if v_operation.result is not null then
    return v_operation.result;
  end if;

  if p_command = 'create_npc' or p_command = 'approve_proposal' then
    if p_command = 'create_npc' then
      v_draft := p_payload -> 'draft';
    else
      v_proposal_id := (p_payload ->> 'proposalId')::uuid;
      select * into v_proposal
      from public.campaign_npc_proposals
      where id = v_proposal_id and campaign_id = p_campaign_id
      for update;
      if not found or v_proposal.status <> 'pending' then
        raise exception 'NPC proposal is unavailable.' using errcode = '40001';
      end if;
      v_draft := coalesce(p_payload -> 'draft', v_proposal.draft);
    end if;
    if pg_catalog.jsonb_typeof(v_draft) <> 'object'
      or pg_catalog.jsonb_typeof(v_draft -> 'narrativeTraits') <> 'array'
      or pg_catalog.jsonb_typeof(v_draft -> 'mechanics') <> 'object'
      or pg_catalog.jsonb_typeof(v_draft -> 'motivations') <> 'array' then
      raise exception 'Invalid NPC draft.' using errcode = '22023';
    end if;

    v_template_id := nullif(coalesce(p_payload ->> 'sourceTemplateId', ''), '')::uuid;
    v_template_version := nullif(coalesce(p_payload ->> 'sourceVersion', ''), '')::integer;
    if v_template_id is not null then
      if v_template_version is null then
        raise exception 'A template version is required.' using errcode = '22023';
      end if;
      select * into v_template
      from public.npc_templates
      where id = v_template_id
      for key share;
      if not found
        or (v_template.scope = 'private' and v_template.owner_id <> p_actor_id)
        or (v_template.scope = 'campaign' and v_template.campaign_id <> p_campaign_id)
        or (v_template.scope = 'campaign' and not exists (
          select 1 from public.campaign_members as cm
          where cm.campaign_id = p_campaign_id and cm.user_id = p_actor_id
        )) then
        raise exception 'NPC template is unavailable.' using errcode = '42501';
      end if;
      select version_data into v_draft
      from public.npc_template_versions
      where template_id = v_template_id and version = v_template_version;
      if not found then
        raise exception 'NPC template version does not exist.' using errcode = '22023';
      end if;
      if nullif(p_payload ->> 'name', '') is not null then
        v_draft := pg_catalog.jsonb_set(v_draft, '{name}', pg_catalog.to_jsonb(p_payload ->> 'name'), true);
      end if;
    end if;

    v_location := coalesce(p_payload -> 'location', '{}'::jsonb);
    v_zone_id := nullif(v_location ->> 'zoneId', '')::uuid;
    v_place_id := nullif(v_location ->> 'placeId', '')::uuid;
    if v_place_id is not null and v_zone_id is null then
      raise exception 'A place requires a zone.' using errcode = '22023';
    end if;
    v_region_id := nullif(v_location ->> 'regionId', '')::uuid;
    v_region_name := null;
    v_zone_name := null;
    v_place_name := null;
    if v_zone_id is not null then
      select z.region_id, r.name, z.name into v_region_id, v_region_name, v_zone_name
      from public.campaign_exploration_zones as z
      join public.campaign_exploration_regions as r
        on r.id = z.region_id and r.campaign_id = z.campaign_id
      where z.id = v_zone_id and z.campaign_id = p_campaign_id;
      if not found then
        raise exception 'NPC zone is outside this campaign.' using errcode = '22023';
      end if;
      if nullif(v_location ->> 'regionId', '') is not null
        and (v_location ->> 'regionId')::uuid <> v_region_id then
        raise exception 'NPC region does not match its zone.' using errcode = '22023';
      end if;
    elsif v_region_id is not null then
      select r.name into v_region_name
      from public.campaign_exploration_regions as r
      where r.id = v_region_id and r.campaign_id = p_campaign_id;
      if not found then
        raise exception 'NPC region is outside this campaign.' using errcode = '22023';
      end if;
    end if;
    if v_place_id is not null then
      select p.name into v_place_name
      from public.campaign_exploration_places as p
      where p.id = v_place_id and p.campaign_id = p_campaign_id and p.zone_id = v_zone_id;
      if not found then
        raise exception 'NPC place does not belong to its zone.' using errcode = '22023';
      end if;
    end if;

    insert into public.campaign_npcs (
      campaign_id, source_template_id, source_version, created_by, name, category,
      description, narrative_traits, status, visibility, ai_context_policy,
      region_id, zone_id, place_id
    )
    values (
      p_campaign_id, v_template_id, v_template_version, p_actor_id,
      coalesce(nullif(p_payload ->> 'name', ''), nullif(v_draft ->> 'name', ''), 'NPC'),
      v_draft ->> 'category', coalesce(v_draft ->> 'description', ''),
      v_draft -> 'narrativeTraits',
      coalesce(nullif(p_payload ->> 'status', ''), 'active'),
      coalesce(nullif(p_payload ->> 'visibility', ''), 'gm_only'),
      coalesce(nullif(p_payload ->> 'aiContextPolicy', ''), 'at_scene'),
      v_region_id, v_zone_id, v_place_id
    )
    returning * into v_npc;
    insert into public.campaign_npc_mechanics (campaign_id, npc_id, mechanical_data, current_state)
    values (
      p_campaign_id,
      v_npc.id,
      v_draft -> 'mechanics',
      coalesce(p_payload -> 'currentState', '{}'::jsonb)
    );

    for v_item in select value from pg_catalog.jsonb_array_elements(v_draft -> 'motivations')
    loop
      insert into public.campaign_npc_motivations (
        campaign_id, npc_id, title, description, created_by
      )
      values (
        p_campaign_id, v_npc.id, v_item ->> 'title',
        v_item ->> 'description', p_actor_id
      );
    end loop;

    insert into public.campaign_npc_events (
      campaign_id, npc_id, actor_id, event_type, summary, audience, zone_id, details
    )
    values (
      p_campaign_id, v_npc.id, p_actor_id, 'created',
      'NPC criado e associado à campanha.',
      case when v_npc.visibility = 'campaign' then 'players' else 'gm_only' end,
      v_zone_id,
      pg_catalog.jsonb_build_object(
        'sourceTemplateId', v_template_id,
        'sourceVersion', v_template_version,
        'status', v_npc.status
      )
    );
    if p_command = 'approve_proposal' then
      update public.campaign_npc_proposals
      set status = 'approved', npc_id = v_npc.id, reviewed_at = pg_catalog.now()
      where id = v_proposal_id;
    end if;
    v_result := pg_catalog.jsonb_build_object(
      'npcId', v_npc.id, 'campaignId', p_campaign_id,
      'sourceTemplateId', v_template_id, 'sourceVersion', v_template_version
    );
  elsif p_command = 'create_proposal' then
    v_draft := p_payload -> 'draft';
    if pg_catalog.jsonb_typeof(v_draft) <> 'object' then
      raise exception 'Invalid NPC proposal draft.' using errcode = '22023';
    end if;
    insert into public.campaign_npc_proposals (campaign_id, requested_by, draft)
    values (p_campaign_id, p_actor_id, v_draft)
    returning id into v_proposal_id;
    v_result := pg_catalog.jsonb_build_object('proposalId', v_proposal_id, 'status', 'pending');
  elsif p_command = 'reject_proposal' then
    v_proposal_id := (p_payload ->> 'proposalId')::uuid;
    update public.campaign_npc_proposals
    set status = 'rejected', reviewed_at = pg_catalog.now()
    where id = v_proposal_id and campaign_id = p_campaign_id and status = 'pending';
    if not found then
      raise exception 'NPC proposal is unavailable.' using errcode = '40001';
    end if;
    v_result := pg_catalog.jsonb_build_object('proposalId', v_proposal_id, 'status', 'rejected');
  elsif p_command = 'update_npc' then
    v_npc_id := (p_payload ->> 'npcId')::uuid;
    select * into v_npc from public.campaign_npcs
    where id = v_npc_id and campaign_id = p_campaign_id for update;
    if not found then
      raise exception 'NPC not found.' using errcode = 'P0002';
    end if;
    v_location := coalesce(p_payload -> 'location', '{}'::jsonb);
    v_zone_id := nullif(v_location ->> 'zoneId', '')::uuid;
    v_place_id := nullif(v_location ->> 'placeId', '')::uuid;
    v_region_id := nullif(v_location ->> 'regionId', '')::uuid;
    if v_place_id is not null and v_zone_id is null then
      raise exception 'A place requires a zone.' using errcode = '22023';
    end if;
    v_region_name := null;
    v_zone_name := null;
    v_place_name := null;
    if v_zone_id is not null then
      select z.region_id, r.name, z.name into v_region_id, v_region_name, v_zone_name
      from public.campaign_exploration_zones as z
      join public.campaign_exploration_regions as r
        on r.id = z.region_id and r.campaign_id = z.campaign_id
      where z.id = v_zone_id and z.campaign_id = p_campaign_id;
      if not found then
        raise exception 'NPC zone is outside this campaign.' using errcode = '22023';
      end if;
    elsif v_region_id is not null then
      select r.name into v_region_name
      from public.campaign_exploration_regions as r
      where r.id = v_region_id and r.campaign_id = p_campaign_id;
      if not found then raise exception 'NPC region is outside this campaign.' using errcode = '22023'; end if;
    end if;
    if v_place_id is not null then
      select p.name into v_place_name from public.campaign_exploration_places as p
      where p.id = v_place_id and p.campaign_id = p_campaign_id and p.zone_id = v_zone_id;
      if not found then raise exception 'NPC place does not belong to its zone.' using errcode = '22023'; end if;
    end if;
    update public.campaign_npcs set
      name = coalesce(p_payload ->> 'name', name),
      category = coalesce(p_payload ->> 'category', category),
      description = coalesce(p_payload ->> 'description', description),
      narrative_traits = coalesce(p_payload -> 'narrativeTraits', narrative_traits),
      status = coalesce(p_payload ->> 'status', status),
      visibility = coalesce(p_payload ->> 'visibility', visibility),
      ai_context_policy = coalesce(p_payload ->> 'aiContextPolicy', ai_context_policy),
      region_id = v_region_id, zone_id = v_zone_id, place_id = v_place_id
    where id = v_npc_id and campaign_id = p_campaign_id;
    if p_payload ? 'mechanics' then
      update public.campaign_npc_mechanics
      set mechanical_data = p_payload -> 'mechanics'
      where npc_id = v_npc_id and campaign_id = p_campaign_id;
    end if;
    if p_payload ? 'currentState' then
      update public.campaign_npc_mechanics
      set current_state = p_payload -> 'currentState'
      where npc_id = v_npc_id and campaign_id = p_campaign_id;
    end if;
    if p_payload ? 'motivations' then
      delete from public.campaign_npc_motivations
      where campaign_id = p_campaign_id and npc_id = v_npc_id;
      for v_item in select value from pg_catalog.jsonb_array_elements(p_payload -> 'motivations')
      loop
        insert into public.campaign_npc_motivations (
          campaign_id, npc_id, title, description, created_by
        )
        values (
          p_campaign_id, v_npc_id, v_item ->> 'title',
          v_item ->> 'description', p_actor_id
        );
      end loop;
    end if;
    insert into public.campaign_npc_events (
      campaign_id, npc_id, actor_id, event_type, summary, audience, zone_id, details
    )
    values (
      p_campaign_id, v_npc_id, p_actor_id,
      case when v_npc.zone_id is distinct from v_zone_id then 'moved' else 'updated' end,
      case when v_npc.zone_id is distinct from v_zone_id
        then 'NPC teve sua localização atualizada.' else 'Dados do NPC foram atualizados.' end,
      case when coalesce(p_payload ->> 'visibility', v_npc.visibility) = 'campaign'
        then 'players' else 'gm_only' end,
      v_zone_id,
      pg_catalog.jsonb_build_object(
        'previousStatus', v_npc.status,
        'status', coalesce(p_payload ->> 'status', v_npc.status),
        'previousRegionId', v_npc.region_id,
        'previousZoneId', v_npc.zone_id,
        'previousPlaceId', v_npc.place_id,
        'regionId', v_region_id,
        'zoneId', v_zone_id,
        'placeId', v_place_id
      )
    );
    v_result := pg_catalog.jsonb_build_object('npcId', v_npc_id);
  elsif p_command = 'set_secret' then
    v_npc_id := (p_payload ->> 'npcId')::uuid;
    if not exists (
      select 1 from public.campaign_npcs
      where id = v_npc_id and campaign_id = p_campaign_id
    ) then raise exception 'NPC not found.' using errcode = 'P0002'; end if;
    insert into public.campaign_npc_secrets (
      campaign_id, npc_id, secret_content, ai_policy, disclosure_guidance, updated_by
    )
    values (
      p_campaign_id, v_npc_id, coalesce(p_payload ->> 'content', ''),
      coalesce(p_payload ->> 'aiPolicy', 'never'),
      nullif(p_payload ->> 'disclosureGuidance', ''), p_actor_id
    )
    on conflict (campaign_id, npc_id) do update set
      secret_content = excluded.secret_content,
      ai_policy = excluded.ai_policy,
      disclosure_guidance = excluded.disclosure_guidance,
      updated_by = excluded.updated_by;
    insert into public.campaign_npc_events (
      campaign_id, npc_id, actor_id, event_type, summary, audience
    ) values (
      p_campaign_id, v_npc_id, p_actor_id, 'secret_updated',
      'Informação privada do NPC foi atualizada.', 'gm_only'
    );
    v_result := pg_catalog.jsonb_build_object('npcId', v_npc_id);
  elsif p_command = 'add_memory' then
    v_npc_id := (p_payload ->> 'npcId')::uuid;
    v_audience := coalesce(p_payload ->> 'audience', 'gm_only');
    v_zone_id := nullif(p_payload ->> 'zoneId', '')::uuid;
    insert into public.campaign_npc_memories (
      campaign_id, npc_id, content, audience, zone_id, created_by
    ) values (
      p_campaign_id, v_npc_id, p_payload ->> 'content', v_audience, v_zone_id, p_actor_id
    ) returning id into v_proposal_id;
    insert into public.campaign_npc_events (
      campaign_id, npc_id, actor_id, event_type, summary, audience, zone_id
    ) values (
      p_campaign_id, v_npc_id, p_actor_id, 'memory_added',
      'Uma memória foi registrada.', v_audience, v_zone_id
    );
    v_result := pg_catalog.jsonb_build_object('memoryId', v_proposal_id);
  elsif p_command = 'set_relation' then
    v_npc_id := (p_payload ->> 'npcId')::uuid;
    v_relation_type := p_payload ->> 'targetType';
    v_target_character_id := nullif(p_payload ->> 'targetCharacterId', '')::uuid;
    v_target_npc_id := nullif(p_payload ->> 'targetNpcId', '')::uuid;
    insert into public.campaign_npc_relations (
      campaign_id, npc_id, target_type, target_character_id, target_npc_id,
      label, notes, audience
    ) values (
      p_campaign_id, v_npc_id, v_relation_type, v_target_character_id, v_target_npc_id,
      p_payload ->> 'label', coalesce(p_payload ->> 'notes', ''),
      coalesce(p_payload ->> 'audience', 'gm_only')
    )
    on conflict (campaign_id, npc_id, target_type, target_character_id, target_npc_id)
    do update set label = excluded.label, notes = excluded.notes, audience = excluded.audience
    returning id into v_proposal_id;
    insert into public.campaign_npc_events (
      campaign_id, npc_id, actor_id, event_type, summary, audience
    ) values (
      p_campaign_id, v_npc_id, p_actor_id, 'relationship_changed',
      'Uma relação foi atualizada.', coalesce(p_payload ->> 'audience', 'gm_only')
    );
    v_result := pg_catalog.jsonb_build_object('relationId', v_proposal_id);
  elsif p_command = 'add_motivation' then
    v_npc_id := (p_payload ->> 'npcId')::uuid;
    v_audience := coalesce(p_payload ->> 'audience', 'gm_only');
    insert into public.campaign_npc_motivations (
      campaign_id, npc_id, title, description, status, audience, created_by
    ) values (
      p_campaign_id, v_npc_id, p_payload ->> 'title', p_payload ->> 'description',
      coalesce(p_payload ->> 'status', 'active'), v_audience, p_actor_id
    ) returning id into v_proposal_id;
    insert into public.campaign_npc_events (
      campaign_id, npc_id, actor_id, event_type, summary, audience
    ) values (
      p_campaign_id, v_npc_id, p_actor_id, 'motivation_changed',
      'Uma motivação foi registrada.', v_audience
    );
    v_result := pg_catalog.jsonb_build_object('motivationId', v_proposal_id);
  else
    raise exception 'Unsupported campaign NPC command.' using errcode = '22023';
  end if;

  update public.campaign_npc_operations
  set result = v_result
  where campaign_id = p_campaign_id and request_id = p_request_id;
  return v_result;
end;
$$;

alter table public.npc_templates enable row level security;
alter table public.npc_template_versions enable row level security;
alter table public.npc_template_operations enable row level security;
alter table public.campaign_npcs enable row level security;
alter table public.campaign_npc_mechanics enable row level security;
alter table public.campaign_npc_secrets enable row level security;
alter table public.campaign_npc_memories enable row level security;
alter table public.campaign_npc_events enable row level security;
alter table public.campaign_npc_relations enable row level security;
alter table public.campaign_npc_motivations enable row level security;
alter table public.campaign_npc_proposals enable row level security;
alter table public.campaign_npc_operations enable row level security;

create policy "Users can read available NPC templates"
  on public.npc_templates for select to authenticated
  using (
    scope = 'public'
    or owner_id = (select auth.uid())
    or (scope = 'campaign' and exists (
      select 1 from public.campaign_members as cm
      where cm.campaign_id = npc_templates.campaign_id
        and cm.user_id = (select auth.uid())
    ))
  );
create policy "Users can read available NPC template versions"
  on public.npc_template_versions for select to authenticated
  using (exists (
    select 1 from public.npc_templates as nt
    where nt.id = npc_template_versions.template_id
      and (
        nt.scope = 'public'
        or nt.owner_id = (select auth.uid())
        or (nt.scope = 'campaign' and exists (
          select 1 from public.campaign_members as cm
          where cm.campaign_id = nt.campaign_id and cm.user_id = (select auth.uid())
        ))
      )
  ));
create policy "Campaign members can read visible NPCs"
  on public.campaign_npcs for select to authenticated
  using (
    visibility = 'campaign' and exists (
      select 1 from public.campaign_members as cm
      where cm.campaign_id = campaign_npcs.campaign_id
        and cm.user_id = (select auth.uid())
    )
    or exists (
      select 1 from public.campaign_members as cm
      where cm.campaign_id = campaign_npcs.campaign_id
        and cm.user_id = (select auth.uid()) and cm.member_role = 'owner'
    )
  );
create policy "Campaign owners can read NPC mechanics"
  on public.campaign_npc_mechanics for select to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_npc_mechanics.campaign_id
      and cm.user_id = (select auth.uid()) and cm.member_role = 'owner'
  ));
create policy "Campaign owners can read NPC secrets"
  on public.campaign_npc_secrets for select to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_npc_secrets.campaign_id
      and cm.user_id = (select auth.uid()) and cm.member_role = 'owner'
  ));
create policy "Campaign members can read NPC memories by audience"
  on public.campaign_npc_memories for select to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_npc_memories.campaign_id
      and cm.user_id = (select auth.uid())
      and (cm.member_role = 'owner' or campaign_npc_memories.audience = 'players')
  ));
create policy "Campaign members can read NPC events by audience"
  on public.campaign_npc_events for select to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_npc_events.campaign_id
      and cm.user_id = (select auth.uid())
      and (cm.member_role = 'owner' or campaign_npc_events.audience = 'players')
  ));
create policy "Campaign members can read NPC relations by audience"
  on public.campaign_npc_relations for select to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_npc_relations.campaign_id
      and cm.user_id = (select auth.uid())
      and (cm.member_role = 'owner' or campaign_npc_relations.audience = 'players')
  ));
create policy "Campaign members can read NPC motivations by audience"
  on public.campaign_npc_motivations for select to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_npc_motivations.campaign_id
      and cm.user_id = (select auth.uid())
      and (cm.member_role = 'owner' or campaign_npc_motivations.audience = 'players')
  ));
create policy "Campaign owners can read NPC proposals"
  on public.campaign_npc_proposals for select to authenticated
  using (exists (
    select 1 from public.campaign_members as cm
    where cm.campaign_id = campaign_npc_proposals.campaign_id
      and cm.user_id = (select auth.uid()) and cm.member_role = 'owner'
  ));

revoke all on table
  public.npc_templates, public.npc_template_versions, public.npc_template_operations,
  public.campaign_npcs, public.campaign_npc_mechanics, public.campaign_npc_secrets,
  public.campaign_npc_memories, public.campaign_npc_events, public.campaign_npc_relations,
  public.campaign_npc_motivations, public.campaign_npc_proposals, public.campaign_npc_operations
from public, anon, authenticated, service_role;

grant select on table
  public.npc_templates, public.npc_template_versions, public.campaign_npcs,
  public.campaign_npc_mechanics, public.campaign_npc_secrets, public.campaign_npc_memories,
  public.campaign_npc_events, public.campaign_npc_relations, public.campaign_npc_motivations,
  public.campaign_npc_proposals
to authenticated, service_role;

revoke all on function public.set_campaign_npc_updated_at()
  from public, anon, authenticated, service_role;
revoke all on function public.apply_npc_template_command(uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.apply_campaign_npc_command(uuid, uuid, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.apply_npc_template_command(uuid, uuid, text, jsonb)
  to service_role;
grant execute on function public.apply_campaign_npc_command(uuid, uuid, uuid, text, jsonb)
  to service_role;

commit;
