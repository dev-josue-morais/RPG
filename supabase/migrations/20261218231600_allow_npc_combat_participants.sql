begin;

create or replace function public.add_campaign_npc_combat_participant(
  p_campaign_id uuid,
  p_encounter_id uuid,
  p_actor_id uuid,
  p_request_id uuid,
  p_npc_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_encounter public.campaign_combat_encounters%rowtype;
  v_npc public.campaign_npcs%rowtype;
  v_operation public.campaign_combat_operations%rowtype;
  v_hash text;
  v_participant_id uuid;
  v_result jsonb;
begin
  select cm.member_role into v_role
  from public.campaign_members as cm
  where cm.campaign_id = p_campaign_id and cm.user_id = p_actor_id
  for key share;
  if not found or v_role <> 'owner' then
    raise exception 'Only the campaign owner can add a combat NPC.'
      using errcode = '42501';
  end if;

  v_hash := pg_catalog.md5('add_npc_participant:' || p_encounter_id::text || ':' || p_npc_id::text);
  insert into public.campaign_combat_operations (
    campaign_id, request_id, actor_id, encounter_id, command, request_hash
  )
  values (
    p_campaign_id, p_request_id, p_actor_id, p_encounter_id,
    'add_npc_participant', v_hash
  )
  on conflict (campaign_id, request_id) do nothing;
  select * into v_operation
  from public.campaign_combat_operations
  where campaign_id = p_campaign_id and request_id = p_request_id
  for update;
  if v_operation.actor_id <> p_actor_id
    or v_operation.command <> 'add_npc_participant'
    or v_operation.request_hash <> v_hash then
    raise exception 'Combat idempotency key was reused.' using errcode = '23505';
  end if;
  if v_operation.result is not null then
    return v_operation.result;
  end if;

  select * into v_encounter
  from public.campaign_combat_encounters
  where id = p_encounter_id and campaign_id = p_campaign_id
  for update;
  if not found then
    raise exception 'Encounter does not belong to this campaign.' using errcode = '23503';
  end if;
  if v_encounter.status <> 'preparation' then
    raise exception 'NPCs can only be added during encounter preparation.'
      using errcode = '55000';
  end if;
  select * into v_npc
  from public.campaign_npcs
  where id = p_npc_id and campaign_id = p_campaign_id
  for key share;
  if not found then
    raise exception 'NPC does not belong to this campaign.' using errcode = '23503';
  end if;
  if v_npc.status <> 'active' then
    raise exception 'Only active NPCs can join an encounter.' using errcode = '22023';
  end if;

  insert into public.campaign_combat_participants (
    encounter_id, campaign_id, entity_type, entity_id, display_name, status
  )
  values (
    p_encounter_id, p_campaign_id, 'npc', p_npc_id, v_npc.name, 'active'
  )
  returning id into v_participant_id;
  perform public.record_campaign_combat_event(
    p_campaign_id, p_encounter_id, p_actor_id, v_encounter.current_round,
    'participant_added', 'NPC incluído no encontro.',
    v_participant_id, null, null,
    pg_catalog.jsonb_build_object('entityType', 'npc', 'entityId', p_npc_id, 'name', v_npc.name)
  );
  v_result := pg_catalog.jsonb_build_object(
    'encounterId', p_encounter_id,
    'command', 'add_npc_participant',
    'participantId', v_participant_id
  );
  update public.campaign_combat_operations
  set result = v_result
  where campaign_id = p_campaign_id and request_id = p_request_id;
  return v_result;
end;
$$;

revoke all on function public.add_campaign_npc_combat_participant(uuid, uuid, uuid, uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.add_campaign_npc_combat_participant(uuid, uuid, uuid, uuid, uuid)
  to service_role;

commit;
