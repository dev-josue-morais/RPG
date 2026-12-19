begin;

select plan(40);

insert into auth.users (id, email)
values
  ('52000000-0000-4000-8000-000000000003', 'exploration-player@example.test'),
  ('52000000-0000-4000-8000-000000000007', 'exploration-owner@example.test'),
  ('52000000-0000-4000-8000-000000000018', 'exploration-outsider@example.test');

insert into public.game_systems (id, slug, name, is_published)
values (
  '52000000-0000-4000-8000-000000000008',
  'campaign-exploration-test',
  'Campaign Exploration Test',
  true
);

insert into public.ruleset_versions (id, game_system_id, version_key, status)
values (
  '52000000-0000-4000-8000-000000000009',
  '52000000-0000-4000-8000-000000000008',
  'exploration-v1',
  'published'
);

insert into public.worlds (id, owner_id, name)
values (
  '52000000-0000-4000-8000-000000000010',
  '52000000-0000-4000-8000-000000000007',
  'Exploration Test World'
);

insert into public.campaigns (
  id, world_id, owner_id, name, game_system_id, ruleset_version_id, narrative_style
)
values
  (
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000010',
    '52000000-0000-4000-8000-000000000007',
    'Exploration Test Campaign',
    '52000000-0000-4000-8000-000000000008',
    '52000000-0000-4000-8000-000000000009',
    'narrativo'
  ),
  (
    '52000000-0000-4000-8000-000000000015',
    '52000000-0000-4000-8000-000000000010',
    '52000000-0000-4000-8000-000000000007',
    'Exploration Other Campaign',
    '52000000-0000-4000-8000-000000000008',
    '52000000-0000-4000-8000-000000000009',
    'narrativo'
  );

insert into public.campaign_members (campaign_id, user_id, member_role)
values ('52000000-0000-4000-8000-000000000001', '52000000-0000-4000-8000-000000000003', 'player');

insert into public.campaign_characters (id, campaign_id, owner_id, name)
values
  (
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    'Exploration Test Character'
  ),
  (
    '52000000-0000-4000-8000-000000000016',
    '52000000-0000-4000-8000-000000000015',
    '52000000-0000-4000-8000-000000000007',
    'Other Campaign Character'
  ),
  (
    '52000000-0000-4000-8000-000000000017',
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000007',
    'Second Exploration Character'
  );

do $$
begin
  perform pg_catalog.set_config('request.jwt.claim.sub', '52000000-0000-4000-8000-000000000003', true);
  perform pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;
set local role authenticated;

select is(
  (select count(*) from public.campaign_exploration_regions
    where campaign_id = '52000000-0000-4000-8000-000000000001'),
  0::bigint,
  'A campaign member can read an empty exploration state'
);

select throws_ok(
  $$insert into public.campaign_exploration_regions (campaign_id, name, description)
    values ('52000000-0000-4000-8000-000000000001', 'Forged region', 'Direct client write')$$,
  '42501',
  null,
  'Authenticated players cannot write exploration rows directly'
);

select throws_ok(
  $$select public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000101',
    '{"status":"proposal","discovery":{"kind":"region","name":"Denied","description":"No direct call"}}'::jsonb
  )$$,
  '42501',
  null,
  'Authenticated players cannot execute the persistence RPC'
);

reset role;
do $$
begin
  perform pg_catalog.set_config('request.jwt.claim.role', 'service_role', true);
end;
$$;
set local role service_role;

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000102',
    '{"status":"proposal","discovery":{"kind":"region","name":"Reino de Valdoria","description":"Um reino entre montanhas e rios."}}'::jsonb
  ) ->> 'created')::boolean,
  true,
  'The backend can create a campaign region'
);

select is(
  public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000102',
    '{"status":"proposal","discovery":{"kind":"region","name":"Reino de Valdoria","description":"Um reino entre montanhas e rios."}}'::jsonb
  ) ->> 'regionId',
  (select id::text from public.campaign_exploration_regions
    where campaign_id = '52000000-0000-4000-8000-000000000001'),
  'A retry with the same request ID returns the persisted region'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000103',
    '{"status":"proposal","discovery":{"kind":"region","name":" reino de valdoria ","description":"Uma descrição diferente não sobrescreve os fatos existentes."}}'::jsonb
  ) ->> 'created')::boolean,
  false,
  'Equivalent regions are reused without overwriting established content'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000015',
    '52000000-0000-4000-8000-000000000007',
    '52000000-0000-4000-8000-000000000016',
    '52000000-0000-4000-8000-000000000115',
    '{"status":"proposal","discovery":{"kind":"region","name":"Reino Distante","description":"Uma região de outra campanha."}}'::jsonb
  ) ->> 'created')::boolean,
  true,
  'A separate campaign can create its own region'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000015',
    '52000000-0000-4000-8000-000000000007',
    '52000000-0000-4000-8000-000000000016',
    '52000000-0000-4000-8000-000000000116',
    '{"status":"proposal","discovery":{"kind":"zone","region":{"kind":"known","name":"Reino Distante"},"name":"Zona de Outra Campanha","description":"Uma zona separada.","zoneType":"planície","pointsOfInterest":[]}}'::jsonb
  ) ->> 'created')::boolean,
  true,
  'A separate campaign can create its own zone'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000104',
    '{"status":"proposal","discovery":{"kind":"zone","region":{"kind":"known","name":"Reino de Valdoria"},"name":"Vila do Vale","description":"Uma vila nas margens do rio.","zoneType":"vila","pointsOfInterest":[]}}'::jsonb
  ) ->> 'created')::boolean,
  true,
  'A zone is created within its campaign region'
);

select is(
  (select zone_id::text from public.campaign_exploration_positions
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and character_id = '52000000-0000-4000-8000-000000000002'),
  (select id::text from public.campaign_exploration_zones
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and name = 'Vila do Vale'),
  'The first discovered zone becomes the character starting position'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000007',
    '52000000-0000-4000-8000-000000000017',
    '52000000-0000-4000-8000-000000000122',
    '{"status":"proposal","discovery":{"kind":"zone","region":{"kind":"known","name":"Reino de Valdoria"},"name":"Vila do Vale","description":"Uma vila nas margens do rio.","zoneType":"vila","pointsOfInterest":[]}}'::jsonb
  ) ->> 'created')::boolean,
  false,
  'An additional campaign character reuses a discovered starting zone'
);

select is(
  (select zone_id::text from public.campaign_exploration_positions
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and character_id = '52000000-0000-4000-8000-000000000017'),
  (select id::text from public.campaign_exploration_zones
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and name = 'Vila do Vale'),
  'A character without a position initializes at the reused known zone'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000105',
    '{"status":"proposal","discovery":{"kind":"zone","region":{"kind":"known","name":"Reino de Valdoria"},"name":"Floresta Sombria","description":"Uma floresta densa atravessada pelo rio.","zoneType":"floresta","pointsOfInterest":[{"name":"Clareira do Riacho","description":"Uma clareira junto à água."}],"path":{"fromZoneName":"Vila do Vale","name":"Trilha do Rio","connectionType":"trilha","travelNotes":"A trilha acompanha a margem."}}}'::jsonb
  ) ->> 'created')::boolean,
  true,
  'A new zone and its discovered path are created together'
);

select is(
  (select count(*) from public.campaign_exploration_connections
    where campaign_id = '52000000-0000-4000-8000-000000000001'),
  1::bigint,
  'The new zone connection is persisted once'
);

select is(
  (select count(*) from public.campaign_exploration_places
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and name = 'Clareira do Riacho'),
  1::bigint,
  'Initial points of interest are persisted as places'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000120',
    '{"status":"proposal","discovery":{"kind":"place","zoneName":"Floresta Sombria","name":"Entrada da Caverna","description":"Uma abertura estreita entre as raízes."}}'::jsonb
  ) ->> 'created')::boolean,
  true,
  'A new place is created in the character current zone'
);

select is(
  (select place_id::text from public.campaign_exploration_positions
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and character_id = '52000000-0000-4000-8000-000000000002'),
  (select id::text from public.campaign_exploration_places
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and name = 'Entrada da Caverna'),
  'Discovering a place updates the current place position'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000121',
    '{"status":"proposal","discovery":{"kind":"place","zoneName":"Floresta Sombria","name":"Entrada da Caverna","description":"Uma descrição diferente não sobrescreve o local."}}'::jsonb
  ) ->> 'created')::boolean,
  false,
  'An equivalent place is recovered without overwriting established content'
);

select is(
  (select count(*) from public.campaign_exploration_places
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and zone_id = (select id from public.campaign_exploration_zones
        where campaign_id = '52000000-0000-4000-8000-000000000001'
          and name = 'Floresta Sombria')),
  2::bigint,
  'Returning to a zone does not duplicate its places'
);

select is(
  (select zone_id::text from public.campaign_exploration_positions
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and character_id = '52000000-0000-4000-8000-000000000002'),
  (select id::text from public.campaign_exploration_zones
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and name = 'Floresta Sombria'),
  'Discovering a zone from the current origin updates position atomically'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000105',
    '{"status":"proposal","discovery":{"kind":"zone","region":{"kind":"known","name":"Reino de Valdoria"},"name":"Floresta Sombria","description":"Uma floresta densa atravessada pelo rio.","zoneType":"floresta","pointsOfInterest":[{"name":"Clareira do Riacho","description":"Uma clareira junto à água."}],"path":{"fromZoneName":"Vila do Vale","name":"Trilha do Rio","connectionType":"trilha","travelNotes":"A trilha acompanha a margem."}}}'::jsonb
  ) ->> 'zoneId',
  (select id::text from public.campaign_exploration_zones
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and name = 'Floresta Sombria'),
  'Repeating an operation returns its original zone'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000106',
    '{"status":"proposal","discovery":{"kind":"zone","region":{"kind":"known","name":"Reino de Valdoria"},"name":"Floresta Sombria","description":"Uma versão conflitante não deve substituir a zona existente.","zoneType":"floresta","pointsOfInterest":[{"name":"Outra clareira","description":"Não deve ser adicionada em uma zona recuperada."}],"path":{"fromZoneName":"Vila do Vale","name":"Trilha do Rio","connectionType":"trilha","travelNotes":"Uma descrição conflitante."}}}'::jsonb
  ) ->> 'created')::boolean,
  false,
  'An already discovered zone is recovered rather than regenerated'
);

select is(
  (select count(*) from public.campaign_exploration_zones
    where campaign_id = '52000000-0000-4000-8000-000000000001'),
  2::bigint,
  'Equivalent zone proposals do not create duplicates'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000107',
    '{"status":"proposal","discovery":{"kind":"connection","fromZoneName":"Vila do Vale","toZoneName":"Floresta Sombria","name":"Passagem da Colina","connectionType":"trilha","travelNotes":"Um caminho alternativo pela colina."}}'::jsonb
  ) ->> 'created')::boolean,
  true,
  'An alternative named path between the same zones is allowed'
);

select is(
  (select count(*) from public.campaign_exploration_connections
    where campaign_id = '52000000-0000-4000-8000-000000000001'),
  2::bigint,
  'Distinct paths between the same zones remain separately addressable'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000117',
    '{"status":"proposal","discovery":{"kind":"connection","fromZoneName":"Floresta Sombria","toZoneName":"Vila do Vale","name":"Trilha do Rio","connectionType":"passagem","travelNotes":"Informação divergente não altera o caminho existente."}}'::jsonb
  ) ->> 'created')::boolean,
  false,
  'An equivalent connection is reused without replacing its known details'
);

select throws_ok(
  $$select public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000118',
    '{"status":"proposal","discovery":{"kind":"zone","region":{"kind":"known","name":"Reino de Valdoria"},"name":"Zona Isolada","description":"Uma zona sem conexão conhecida.","zoneType":"vale","pointsOfInterest":[]}}'::jsonb
  )$$,
  '22023',
  null,
  'A new zone cannot be created disconnected from an existing position'
);

select throws_ok(
  $$select public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000119',
    '{"status":"proposal","discovery":{"kind":"place","zoneName":"Vila do Vale","name":"Local remoto","description":"Não pertence à zona atual."}}'::jsonb
  )$$,
  '22023',
  null,
  'A place cannot be discovered in a zone the character has not reached'
);

select throws_ok(
  $$select public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000108',
    '{"status":"proposal","discovery":{"kind":"connection","fromZoneName":"Vila do Vale","toZoneName":"Zona de Outra Campanha","name":"Caminho indevido","connectionType":"trilha","travelNotes":null}}'::jsonb
  )$$,
  '22023',
  null,
  'Connections cannot reference zones from another campaign'
);

select throws_ok(
  $$select public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000018',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000109',
    '{"status":"proposal","discovery":{"kind":"region","name":"Outsider","description":"Sem autorização."}}'::jsonb
  )$$,
  '42501',
  null,
  'Users outside the campaign cannot create discoveries'
);

select throws_ok(
  $$select public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000016',
    '52000000-0000-4000-8000-000000000110',
    '{"status":"proposal","discovery":{"kind":"region","name":"Forged owner","description":"Sem autorização."}}'::jsonb
  )$$,
  '42501',
  null,
  'A campaign member cannot mutate exploration through another campaign character'
);

select throws_ok(
  $$select public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000111',
    '{"status":"proposal","discovery":{"kind":"travel","fromZoneName":"Floresta Sombria","toZoneName":"Vila do Vale","connectionName":"Caminho não descoberto"}}'::jsonb
  )$$,
  '22023',
  null,
  'Travel through an unknown path is rejected'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000112',
    '{"status":"proposal","discovery":{"kind":"travel","fromZoneName":"Floresta Sombria","toZoneName":"Vila do Vale","connectionName":"Trilha do Rio"}}'::jsonb
  ) ->> 'positionChanged')::boolean,
  true,
  'Travel updates the character position through a known connection'
);

select is(
  (select zone_id::text from public.campaign_exploration_positions
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and character_id = '52000000-0000-4000-8000-000000000002'),
  (select id::text from public.campaign_exploration_zones
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and name = 'Vila do Vale'),
  'Travel records the destination as the current zone'
);

select is(
  (select count(*) from public.campaign_exploration_events
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and event_type = 'connection_traversed'),
  1::bigint,
  'Traversing a connection is recorded in exploration history'
);

select is(
  (public.apply_campaign_exploration_proposal(
    '52000000-0000-4000-8000-000000000001',
    '52000000-0000-4000-8000-000000000003',
    '52000000-0000-4000-8000-000000000002',
    '52000000-0000-4000-8000-000000000113',
    '{"status":"proposal","discovery":{"kind":"travel","fromZoneName":"Vila do Vale","toZoneName":"Floresta Sombria","connectionName":"Trilha do Rio"}}'::jsonb
  ) ->> 'positionChanged')::boolean,
  true,
  'Returning to a previously discovered zone uses its existing path'
);

select is(
  (select count(*) from public.campaign_exploration_events
    where campaign_id = '52000000-0000-4000-8000-000000000001'),
  (select revision::bigint from public.campaign_exploration_memories
    where campaign_id = '52000000-0000-4000-8000-000000000001'),
  'The durable memory revision advances with the event history'
);

select is(
  (select count(*) > 0 from public.campaign_exploration_memories
    where campaign_id = '52000000-0000-4000-8000-000000000001'
      and summary like '%Zona descoberta:%'),
  true,
  'A compact exploration summary is persisted separately from the current position'
);

reset role;
do $$
begin
  perform pg_catalog.set_config('request.jwt.claim.sub', '52000000-0000-4000-8000-000000000003', true);
  perform pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;
set local role authenticated;

select is(
  (select count(*) from public.campaign_exploration_zones
    where campaign_id = '52000000-0000-4000-8000-000000000001'),
  2::bigint,
  'Campaign members can read their discovered zones'
);

select is(
  (select count(*) from public.campaign_exploration_zones
    where campaign_id = '52000000-0000-4000-8000-000000000015'),
  0::bigint,
  'Campaign members cannot read another campaign exploration'
);

reset role;
select * from finish();
rollback;
