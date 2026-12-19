begin;

select plan(33);

insert into auth.users (id, email)
values
  ('61000000-0000-4000-8000-000000000003', 'combat-player@example.test'),
  ('61000000-0000-4000-8000-000000000007', 'combat-owner@example.test'),
  ('61000000-0000-4000-8000-000000000018', 'combat-outsider@example.test');

insert into public.game_systems (id, slug, name, is_published)
values (
  '61000000-0000-4000-8000-000000000008',
  'combat-core-test',
  'Combat Core Test',
  true
);

insert into public.ruleset_versions (id, game_system_id, version_key, status)
values (
  '61000000-0000-4000-8000-000000000009',
  '61000000-0000-4000-8000-000000000008',
  'test-v1',
  'published'
);

insert into public.worlds (id, owner_id, name)
values (
  '61000000-0000-4000-8000-000000000010',
  '61000000-0000-4000-8000-000000000007',
  'Combat Test World'
);

insert into public.campaigns (
  id, world_id, owner_id, name, game_system_id, ruleset_version_id, narrative_style
)
values
  (
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000010',
    '61000000-0000-4000-8000-000000000007',
    'Combat Test Campaign',
    '61000000-0000-4000-8000-000000000008',
    '61000000-0000-4000-8000-000000000009',
    'narrativo'
  ),
  (
    '61000000-0000-4000-8000-000000000015',
    '61000000-0000-4000-8000-000000000010',
    '61000000-0000-4000-8000-000000000007',
    'Combat Other Campaign',
    '61000000-0000-4000-8000-000000000008',
    '61000000-0000-4000-8000-000000000009',
    'narrativo'
  );

insert into public.campaign_members (campaign_id, user_id, member_role)
values
  ('61000000-0000-4000-8000-000000000001', '61000000-0000-4000-8000-000000000003', 'player'),
  ('61000000-0000-4000-8000-000000000015', '61000000-0000-4000-8000-000000000003', 'player');

insert into public.campaign_characters (id, campaign_id, owner_id, name, status)
values
  (
    '61000000-0000-4000-8000-000000000002',
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000003',
    'Combat Hero',
    'active'
  ),
  (
    '61000000-0000-4000-8000-000000000004',
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    'Combat Rival',
    'active'
  ),
  (
    '61000000-0000-4000-8000-000000000005',
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000003',
    'Inactive Combat Character',
    'inactive'
  ),
  (
    '61000000-0000-4000-8000-000000000016',
    '61000000-0000-4000-8000-000000000015',
    '61000000-0000-4000-8000-000000000003',
    'Other Campaign Character',
    'active'
  );

select pg_catalog.set_config('request.jwt.claim.sub', '61000000-0000-4000-8000-000000000003', true);
select pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000003',
    '61000000-0000-4000-8000-000000000099',
    'create_encounter',
    '{"regionId":null,"zoneId":null,"placeId":null}'::jsonb
  )$$,
  '42501',
  null,
  'Authenticated clients cannot execute the combat persistence RPC'
);

reset role;
set local role service_role;

select is(
  public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000001',
    'create_encounter',
    '{"regionId":null,"zoneId":null,"placeId":null}'::jsonb
  ) ->> 'status',
  'preparation',
  'Campaign owner can create an encounter in preparation'
);

select is(
  public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000001',
    'create_encounter',
    '{"regionId":null,"zoneId":null,"placeId":null}'::jsonb
  ) ->> 'status',
  'preparation',
  'Retrying the same request returns its stored result'
);

select throws_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000001',
    'create_encounter',
    '{"regionId":null,"zoneId":null,"placeId":"61000000-0000-4000-8000-000000000088"}'::jsonb
  )$$,
  '23505',
  null,
  'An idempotency key cannot be reused with a different payload'
);

select is(
  (select count(*)::integer from public.campaign_combat_encounters
    where campaign_id = '61000000-0000-4000-8000-000000000001'),
  1,
  'Retrying the create request with the same idempotency key does not duplicate the encounter'
);

select throws_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000002',
    'add_participant',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'characterId', '61000000-0000-4000-8000-000000000016'
    )
  )$$,
  '23503',
  null,
  'A character from another campaign cannot be added'
);

select throws_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000003',
    'add_participant',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'characterId', '61000000-0000-4000-8000-000000000005'
    )
  )$$,
  '22023',
  null,
  'An inactive character cannot join an encounter'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000004',
    'add_participant',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'characterId', '61000000-0000-4000-8000-000000000002'
    )
  )$$,
  'Owner can add a character belonging to the campaign'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000005',
    'add_participant',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'characterId', '61000000-0000-4000-8000-000000000004'
    )
  )$$,
  'Owner can add another active campaign character'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000006',
    'register_initiative',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'participantId', (select id from public.campaign_combat_participants where entity_id = '61000000-0000-4000-8000-000000000002'),
      'score', 12
    )
  )$$,
  'Initiative can be registered as a manual score without imposing a formula'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000007',
    'register_initiative',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'participantId', (select id from public.campaign_combat_participants where entity_id = '61000000-0000-4000-8000-000000000004'),
      'score', 12
    )
  )$$,
  'Initiative can be registered for every participant'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000008',
    'set_distance',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'participantAId', (select id from public.campaign_combat_participants where entity_id = '61000000-0000-4000-8000-000000000002'),
      'participantBId', (select id from public.campaign_combat_participants where entity_id = '61000000-0000-4000-8000-000000000004'),
      'distance', 'NEAR'
    )
  )$$,
  'An initial abstract distance relation can be set'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000009',
    'configure_movement',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'transitions', '[{"from":"NEAR","to":"FAR"}]'::jsonb
    )
  )$$,
  'Allowed movement transitions are configured explicitly by the campaign owner'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000024',
    'configure_reactions',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'triggerTypes', '["action_used"]'::jsonb
    )
  )$$,
  'Reaction trigger events are explicitly selected by the campaign owner'
);

reset role;
update public.campaign_combat_participants
set joined_at = '2026-01-01 00:00:00+00'
where encounter_id = (
  select id from public.campaign_combat_encounters
  where campaign_id = '61000000-0000-4000-8000-000000000001'
);
set local role service_role;

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000010',
    'start_encounter',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')
    )
  )$$,
  'Encounter starts after initiative and pairwise distances are complete'
);

select is(
  (select pg_catalog.array_agg(cp.entity_id::text order by cp.turn_order)
    from public.campaign_combat_participants as cp
    where cp.encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')
      and cp.status = 'active'),
  (select pg_catalog.array_agg(cp.entity_id::text order by cp.id)
    from public.campaign_combat_participants as cp
    where cp.encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')
      and cp.status = 'active'),
  'Equal initiative and join timestamps are ordered deterministically by participant ID'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000011',
    'use_action',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'participantId', (select active_participant_id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'action', '{"key":"observe","description":"Observar o campo de batalha"}'::jsonb
    )
  )$$,
  'The active participant can spend one main action'
);

select throws_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000012',
    'use_action',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'participantId', (select active_participant_id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'action', '{"key":"observe","description":"Tentar uma segunda ação"}'::jsonb
    )
  )$$,
  '22023',
  null,
  'A second main action in the same turn is rejected'
);

select throws_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000013',
    'use_action',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'participantId', (select id from public.campaign_combat_participants where entity_id <> '61000000-0000-4000-8000-000000000002' and encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')),
      'action', '{"key":"observe","description":"Agir fora do turno"}'::jsonb
    )
  )$$,
  '42501',
  null,
  'A participant cannot use a main action outside the active turn'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000014',
    'move',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'participantId', (select active_participant_id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'targetParticipantId', (select id from public.campaign_combat_participants where entity_id <> (select entity_id from public.campaign_combat_participants where id = (select active_participant_id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')) and encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')),
      'expectedDistance', 'NEAR',
      'distance', 'FAR'
    )
  )$$,
  'Configured movement transition is applied atomically'
);

select is(
  (select distance from public.campaign_combat_distances
    where encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')),
  'FAR',
  'Movement updates the pairwise distance relation'
);

select throws_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000015',
    'move',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'participantId', (select active_participant_id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'targetParticipantId', (select id from public.campaign_combat_participants where entity_id <> (select entity_id from public.campaign_combat_participants where id = (select active_participant_id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')) and encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')),
      'expectedDistance', 'FAR',
      'distance', 'NEAR'
    )
  )$$,
  '22023',
  null,
  'Movement cannot use an unconfigured transition or repeat its turn resource'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000016',
    'use_reaction',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'participantId', (select id from public.campaign_combat_participants where id <> (select active_participant_id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001') and encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')),
      'triggerEventId', (select id from public.campaign_combat_events where event_type = 'action_used' and encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'))
    )
  )$$,
  'One reaction can be recorded per participant per round against a recorded event'
);

select throws_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000017',
    'use_reaction',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'participantId', (select id from public.campaign_combat_participants where id <> (select active_participant_id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001') and encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')),
      'triggerEventId', (select id from public.campaign_combat_events where event_type = 'action_used' and encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'))
    )
  )$$,
  '22023',
  null,
  'A participant cannot spend a second reaction in the same round'
);

select throws_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000018',
    'end_round',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')
    )
  )$$,
  '22023',
  null,
  'The round cannot end while a later participant turn is pending'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000019',
    'advance_turn',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')
    )
  )$$,
  'The active turn advances to the next initiative participant'
);

select lives_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000020',
    'end_round',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')
    )
  )$$,
  'The last turn explicitly ends the round and opens the next one'
);

select is(
  (select count(*)::integer from public.campaign_combat_turns
    where encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')
      and round_number = 2),
  2,
  'The next round receives a fresh turn and action budget per active participant'
);

select is(
  (select count(*)::integer from public.campaign_combat_events
    where encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')
      and event_type in ('encounter_started', 'turn_started', 'turn_ended', 'round_ended', 'action_used', 'movement', 'reaction_used')),
  11,
  'Combat transitions and resource uses are preserved in the event history'
);

select is(
  public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000007',
    '61000000-0000-4000-8000-000000000021',
    'end_encounter',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'status', 'completed'
    )
  ) ->> 'status',
  'completed',
  'Campaign owner can complete the active encounter'
);

select is(
  (select count(*)::integer from public.campaign_combat_events
    where encounter_id = (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001')),
  20,
  'The encounter retains its full audit history after completion'
);

select throws_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000001',
    '61000000-0000-4000-8000-000000000018',
    '61000000-0000-4000-8000-000000000022',
    'create_encounter',
    '{"regionId":null,"zoneId":null,"placeId":null}'::jsonb
  )$$,
  '42501',
  null,
  'A nonmember cannot create an encounter in the campaign'
);

select throws_ok(
  $$select public.apply_campaign_combat_command(
    '61000000-0000-4000-8000-000000000015',
    '61000000-0000-4000-8000-000000000003',
    '61000000-0000-4000-8000-000000000023',
    'end_encounter',
    pg_catalog.jsonb_build_object(
      'encounterId', (select id from public.campaign_combat_encounters where campaign_id = '61000000-0000-4000-8000-000000000001'),
      'status', 'completed'
    )
  )$$,
  '23503',
  null,
  'A campaign member cannot mutate an encounter from another campaign'
);

reset role;
select * from finish();
rollback;
