begin;

select plan(19);

insert into auth.users (id, email)
values
  ('71000000-0000-4000-8000-000000000001', 'npc-owner@example.test'),
  ('71000000-0000-4000-8000-000000000002', 'npc-player@example.test'),
  ('71000000-0000-4000-8000-000000000003', 'npc-other-owner@example.test');

insert into public.game_systems (id, slug, name, is_published)
values ('71000000-0000-4000-8000-000000000004', 'npc-test-system', 'NPC Test System', true);

insert into public.ruleset_versions (id, game_system_id, version_key, status)
values ('71000000-0000-4000-8000-000000000005', '71000000-0000-4000-8000-000000000004', 'npc-v1', 'published');

insert into public.worlds (id, owner_id, name)
values
  ('71000000-0000-4000-8000-000000000006', '71000000-0000-4000-8000-000000000001', 'NPC Test World'),
  ('71000000-0000-4000-8000-000000000009', '71000000-0000-4000-8000-000000000003', 'NPC Other World');

insert into public.campaigns (
  id, world_id, owner_id, name, game_system_id, ruleset_version_id, narrative_style
)
values
  ('71000000-0000-4000-8000-000000000007', '71000000-0000-4000-8000-000000000006',
    '71000000-0000-4000-8000-000000000001', 'NPC Test Campaign',
    '71000000-0000-4000-8000-000000000004', '71000000-0000-4000-8000-000000000005', 'narrativo'),
  ('71000000-0000-4000-8000-000000000008', '71000000-0000-4000-8000-000000000009',
    '71000000-0000-4000-8000-000000000003', 'NPC Other Campaign',
    '71000000-0000-4000-8000-000000000004', '71000000-0000-4000-8000-000000000005', 'narrativo');

insert into public.campaign_members (campaign_id, user_id, member_role)
values
  ('71000000-0000-4000-8000-000000000007', '71000000-0000-4000-8000-000000000002', 'player');

set local role service_role;

select is(
  public.apply_npc_template_command(
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000010',
    'create_template',
    '{"scope":"private","campaignId":null,"draft":{"name":"Saira","category":"merchant","description":"Original version","narrativeTraits":["Observadora"],"mechanics":{"barterStyle":"favors"},"motivations":[]}}'::jsonb
  ) ->> 'version',
  '1',
  'a template begins at version one'
);

select is(
  public.apply_npc_template_command(
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000011',
    'save_template_version',
    pg_catalog.jsonb_build_object(
      'templateId', (select id from public.npc_templates where owner_id = '71000000-0000-4000-8000-000000000001' limit 1),
      'expectedVersion', 1,
      'draft', '{"name":"Saira","category":"merchant","description":"Updated version","narrativeTraits":["Observadora"],"mechanics":{"barterStyle":"favors"},"motivations":[]}'::jsonb
    )
  ) ->> 'version',
  '2',
  'template updates append an immutable version'
);

select throws_ok(
  $$select public.apply_npc_template_command(
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000012',
    'save_template_version',
    pg_catalog.jsonb_build_object(
      'templateId', (select id from public.npc_templates where owner_id = '71000000-0000-4000-8000-000000000001' limit 1),
      'expectedVersion', 1,
      'draft', '{"name":"Saira","category":"merchant","description":"Stale","narrativeTraits":[],"mechanics":{},"motivations":[]}'::jsonb
    )
  )$$,
  '40001',
  null,
  'stale template versions are rejected'
);

select ok(
  (public.apply_campaign_npc_command(
    '71000000-0000-4000-8000-000000000007',
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000013',
    'create_npc',
    pg_catalog.jsonb_build_object(
      'sourceTemplateId', (select id from public.npc_templates where owner_id = '71000000-0000-4000-8000-000000000001' limit 1),
      'sourceVersion', 1,
      'status', 'active',
      'visibility', 'campaign',
      'location', '{}'::jsonb
    )
  ) ->> 'npcId') is not null,
  'an instance can retain an earlier template version'
);

select is(
  (select source_version from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007' and name = 'Saira'),
  1,
  'the instance keeps the version used when created'
);

select is(
  (select description from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007' and name = 'Saira'),
  'Original version',
  'later template changes do not alter an existing instance snapshot'
);

select ok(
  (public.apply_campaign_npc_command(
    '71000000-0000-4000-8000-000000000007',
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000014',
    'create_proposal',
    '{"draft":{"name":"Keeper","category":"guardian","description":"Watches the old road.","narrativeTraits":[],"mechanics":{},"motivations":[]}}'::jsonb
  ) ->> 'proposalId') is not null,
  'AI proposals are stored pending approval without creating NPCs'
);

select ok(
  (public.apply_campaign_npc_command(
    '71000000-0000-4000-8000-000000000007',
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000015',
    'approve_proposal',
    pg_catalog.jsonb_build_object(
      'proposalId', (select id from public.campaign_npc_proposals where campaign_id = '71000000-0000-4000-8000-000000000007' limit 1),
      'status', 'active',
      'visibility', 'gm_only',
      'location', '{}'::jsonb
    )
  ) ->> 'npcId') is not null,
  'the owner can atomically approve a proposal into an NPC instance'
);

select is(
  public.apply_campaign_npc_command(
    '71000000-0000-4000-8000-000000000007',
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000016',
    'set_secret',
    pg_catalog.jsonb_build_object(
      'npcId', (select id from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007' and name = 'Saira'),
      'content', 'Protege a passagem da colina.',
      'aiPolicy', 'at_scene',
      'disclosureGuidance', 'Revele após uma conversa privada.'
    )
  ) ->> 'npcId',
  (select id::text from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007' and name = 'Saira'),
  'the secret is stored separately from the public instance'
);

select is(
  (public.apply_campaign_npc_command(
    '71000000-0000-4000-8000-000000000007',
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000013',
    'create_npc',
    pg_catalog.jsonb_build_object(
      'sourceTemplateId', (select id from public.npc_templates where owner_id = '71000000-0000-4000-8000-000000000001' limit 1),
      'sourceVersion', 1,
      'status', 'active',
      'visibility', 'campaign',
      'location', '{}'::jsonb
    )
  ) ->> 'npcId'),
  (select id::text from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007' and name = 'Saira'),
  'repeating an NPC creation request returns its original result'
);

select ok(
  (public.apply_campaign_npc_command(
    '71000000-0000-4000-8000-000000000007',
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000021',
    'add_memory',
    pg_catalog.jsonb_build_object(
      'npcId', (select id from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007' and name = 'Saira'),
      'content', 'A caravana partiu antes do amanhecer.',
      'audience', 'players',
      'zoneId', null
    )
  ) ->> 'memoryId') is not null,
  'memories are persisted as separate audience-controlled records'
);

select ok(
  (public.apply_campaign_npc_command(
    '71000000-0000-4000-8000-000000000007',
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000022',
    'set_relation',
    pg_catalog.jsonb_build_object(
      'npcId', (select id from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007' and name = 'Saira'),
      'targetType', 'npc',
      'targetNpcId', (select id from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007' and name = 'Keeper'),
      'label', 'parceira comercial',
      'notes', 'A relação é descritiva e não usa escala numérica.',
      'audience', 'players'
    )
  ) ->> 'relationId') is not null,
  'relationships are stored with text labels rather than mandatory numeric scores'
);

select ok(
  (public.apply_campaign_npc_command(
    '71000000-0000-4000-8000-000000000007',
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000023',
    'add_motivation',
    pg_catalog.jsonb_build_object(
      'npcId', (select id from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007' and name = 'Saira'),
      'title', 'Encontrar a caravana',
      'description', 'Descobrir o destino dos mercadores desaparecidos.',
      'audience', 'gm_only'
    )
  ) ->> 'motivationId') is not null,
  'motivations are stored independently from scene dialogue'
);

select ok(
  (select count(*) from public.campaign_npc_events
   where campaign_id = '71000000-0000-4000-8000-000000000007') >= 5,
  'NPC changes and important memories are recorded in event history'
);

with encounter as (
  select (public.apply_campaign_combat_command(
    '71000000-0000-4000-8000-000000000007',
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000019',
    'create_encounter',
    '{"regionId":null,"zoneId":null,"placeId":null}'::jsonb
  ) ->> 'encounterId')::uuid as id
)
select is(
  (select public.add_campaign_npc_combat_participant(
    '71000000-0000-4000-8000-000000000007',
    encounter.id,
    '71000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000020',
    (select id from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007' and name = 'Saira')
  ) ->> 'command' from encounter),
  'add_npc_participant',
  'an active NPC can join a preparation encounter'
);

reset role;
select pg_catalog.set_config('request.jwt.claim.sub', '71000000-0000-4000-8000-000000000002', true);
select pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select is(
  (select count(*)::integer from public.campaign_npc_secrets),
  0,
  'campaign players cannot read NPC secrets through Supabase'
);

select is(
  (select count(*)::integer from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007'),
  1,
  'players see campaign-visible entities but not GM-only entities'
);

select throws_ok(
  $$select public.apply_campaign_npc_command(
    '71000000-0000-4000-8000-000000000007',
    '71000000-0000-4000-8000-000000000002',
    '71000000-0000-4000-8000-000000000017',
    'set_secret',
    '{"npcId":"71000000-0000-4000-8000-000000000099","content":"No","aiPolicy":"never"}'::jsonb
  )$$,
  '42501',
  null,
  'authenticated clients cannot execute NPC write RPCs'
);

reset role;
set local role service_role;

select throws_ok(
  $$select public.apply_campaign_npc_command(
    '71000000-0000-4000-8000-000000000008',
    '71000000-0000-4000-8000-000000000003',
    '71000000-0000-4000-8000-000000000018',
    'set_secret',
    pg_catalog.jsonb_build_object(
      'npcId', (select id from public.campaign_npcs where campaign_id = '71000000-0000-4000-8000-000000000007' and name = 'Saira'),
      'content', 'Cross-campaign attempt',
      'aiPolicy', 'never'
    )
  )$$,
  'P0002',
  null,
  'campaign NPC commands reject entities from another campaign'
);

select * from finish();
rollback;
