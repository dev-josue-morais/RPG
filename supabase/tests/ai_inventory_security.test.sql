begin;

select plan(30);

insert into auth.users (id, email)
values
  ('51000000-0000-4000-8000-000000000003', 'ai-inventory-player@example.test'),
  ('51000000-0000-4000-8000-000000000007', 'ai-inventory-owner@example.test'),
  ('51000000-0000-4000-8000-000000000018', 'ai-inventory-outsider@example.test');

insert into public.game_systems (id, slug, name, is_published)
values (
  '51000000-0000-4000-8000-000000000008',
  'ai-inventory-security-test',
  'AI Inventory Security Test',
  true
);

insert into public.ruleset_versions (id, game_system_id, version_key, status)
values (
  '51000000-0000-4000-8000-000000000009',
  '51000000-0000-4000-8000-000000000008',
  'test-v1',
  'published'
);

insert into public.worlds (id, owner_id, name)
values (
  '51000000-0000-4000-8000-000000000010',
  '51000000-0000-4000-8000-000000000007',
  'AI Inventory Test World'
);

insert into public.campaigns (
  id, world_id, owner_id, name, game_system_id, ruleset_version_id, narrative_style
)
values (
  '51000000-0000-4000-8000-000000000001',
  '51000000-0000-4000-8000-000000000010',
  '51000000-0000-4000-8000-000000000007',
  'AI Inventory Test Campaign',
  '51000000-0000-4000-8000-000000000008',
  '51000000-0000-4000-8000-000000000009',
  'narrativo'
);

insert into public.campaigns (
  id, world_id, owner_id, name, game_system_id, ruleset_version_id, narrative_style
)
values (
  '51000000-0000-4000-8000-000000000015',
  '51000000-0000-4000-8000-000000000010',
  '51000000-0000-4000-8000-000000000007',
  'AI Inventory Other Campaign',
  '51000000-0000-4000-8000-000000000008',
  '51000000-0000-4000-8000-000000000009',
  'narrativo'
);

insert into public.campaign_members (campaign_id, user_id, member_role)
values
  (
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000003',
    'player'
  ),
  (
    '51000000-0000-4000-8000-000000000015',
    '51000000-0000-4000-8000-000000000003',
    'player'
  );

insert into public.campaign_characters (id, campaign_id, owner_id, name)
values (
  '51000000-0000-4000-8000-000000000002',
  '51000000-0000-4000-8000-000000000001',
  '51000000-0000-4000-8000-000000000003',
  'Inventory Test Character'
);

insert into public.campaign_characters (id, campaign_id, owner_id, name)
values (
  '51000000-0000-4000-8000-000000000016',
  '51000000-0000-4000-8000-000000000015',
  '51000000-0000-4000-8000-000000000003',
  'Other Campaign Character'
);

insert into public.campaign_inventory_catalog (
  id, campaign_id, ruleset_version_id, name, category, equipment_type
)
values (
  '51000000-0000-4000-8000-000000000011',
  '51000000-0000-4000-8000-000000000001',
  '51000000-0000-4000-8000-000000000009',
  'Test blade',
  'weapon',
  'weapon'
);

insert into public.character_inventory_items (
  id, campaign_id, character_id, owner_id,
  name, category, equipment_type, quantity, location
)
values (
  '51000000-0000-4000-8000-000000000017',
  '51000000-0000-4000-8000-000000000015',
  '51000000-0000-4000-8000-000000000016',
  '51000000-0000-4000-8000-000000000003',
  'Other campaign item',
  'tool',
  'tool',
  2,
  'carried'
);

insert into public.character_inventory_items (
  id, campaign_id, character_id, owner_id, catalog_item_id,
  name, category, equipment_type, quantity, location
)
values
  (
    '51000000-0000-4000-8000-000000000012',
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000002',
    '51000000-0000-4000-8000-000000000003',
    '51000000-0000-4000-8000-000000000011',
    'Test blade',
    'weapon',
    'weapon',
    4,
    'carried'
  ),
  (
    '51000000-0000-4000-8000-000000000013',
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000002',
    '51000000-0000-4000-8000-000000000003',
    '51000000-0000-4000-8000-000000000011',
    'Rollback blade',
    'weapon',
    'weapon',
    4,
    'carried'
  );

insert into public.campaign_ai_messages (
  campaign_id, author_id, author_type, content
)
values (
  '51000000-0000-4000-8000-000000000001',
  null,
  'assistant',
  'Legacy assistant entry, untrusted by default'
);

do $$
begin
  perform pg_catalog.set_config('request.jwt.claim.sub', '51000000-0000-4000-8000-000000000003', true);
  perform pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;
set local role authenticated;

select lives_ok(
  $$insert into public.campaign_ai_messages (campaign_id, author_id, author_type, is_trusted, content)
    values ('51000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000003', 'player', false, 'Legitimate player message')$$,
  'A campaign member can insert their own player message'
);

select throws_ok(
  $$insert into public.campaign_ai_messages (campaign_id, author_id, author_type, is_trusted, content)
    values ('51000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000007', 'player', false, 'Impersonated player message')$$,
  '42501',
  null,
  'A player cannot insert a message attributed to another member'
);

select throws_ok(
  $$insert into public.campaign_ai_messages (campaign_id, author_id, author_type, is_trusted, content)
    values ('51000000-0000-4000-8000-000000000001', '51000000-0000-4000-8000-000000000003', 'player', true, 'Trusted player message')$$,
  '42501',
  null,
  'A player cannot mark their message as trusted'
);

select throws_ok(
  $$insert into public.campaign_ai_messages (campaign_id, author_id, author_type, is_trusted, content)
    values ('51000000-0000-4000-8000-000000000001', null, 'assistant', false, 'Forged assistant message')$$,
  '42501',
  null,
  'An authenticated member cannot insert an assistant message'
);

select throws_ok(
  $$update public.campaign_ai_messages set author_type = 'assistant', author_id = null
    where campaign_id = '51000000-0000-4000-8000-000000000001' and author_type = 'player'$$,
  '42501',
  null,
  'Authenticated members cannot update campaign AI messages'
);

select is(
  (select count(*) from public.campaign_ai_messages
    where campaign_id = '51000000-0000-4000-8000-000000000001'),
  2::bigint,
  'Campaign members retain access to their authorized message history'
);

select is(
  (select is_trusted from public.campaign_ai_messages
    where campaign_id = '51000000-0000-4000-8000-000000000001'
      and content = 'Legacy assistant entry, untrusted by default'),
  false,
  'Legacy assistant history defaults to untrusted'
);

reset role;
do $$
begin
  perform pg_catalog.set_config('request.jwt.claim.role', 'service_role', true);
end;
$$;
set local role service_role;

select lives_ok(
  $$insert into public.campaign_ai_messages (
      campaign_id, author_id, author_type, is_trusted, content
    ) values (
      '51000000-0000-4000-8000-000000000001', null, 'assistant', true, 'Trusted assistant response'
    )$$,
  'The trusted backend can insert an assistant response'
);

select is(
  (select count(*) from public.campaign_ai_messages
    where campaign_id = '51000000-0000-4000-8000-000000000001'
      and author_type = 'assistant' and is_trusted),
  1::bigint,
  'The backend response is marked as trusted'
);

reset role;
do $$
begin
  perform pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
end;
$$;
set local role authenticated;

select is(
  (select count(*) from public.campaign_ai_messages
    where campaign_id = '51000000-0000-4000-8000-000000000001'
      and author_type = 'assistant' and is_trusted),
  1::bigint,
  'Campaign members can read trusted assistant history'
);

select throws_ok(
  $$select public.mutate_campaign_inventory_item(
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000002',
    '51000000-0000-4000-8000-000000000003',
    '51000000-0000-4000-8000-000000000012',
    'equip',
    1,
    'authenticated-cannot-execute'
  )$$,
  '42501',
  null,
  'Authenticated users cannot execute the inventory mutation function'
);

reset role;
do $$
begin
  perform pg_catalog.set_config('request.jwt.claim.role', 'service_role', true);
end;
$$;
set local role service_role;

select lives_ok(
  $$select public.mutate_campaign_inventory_item(
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000002',
    '51000000-0000-4000-8000-000000000003',
    '51000000-0000-4000-8000-000000000012',
    'equip',
    1,
    'equip-test-once'
  )$$,
  'A whole-stack inventory operation succeeds atomically'
);

select is(
  (select quantity from public.character_inventory_events
    where campaign_id = '51000000-0000-4000-8000-000000000001'
      and idempotency_key = 'equip-test-once'),
  4,
  'The event records the actual item quantity, not the client request quantity'
);

select is(
  (select quantity from public.character_inventory_items
    where id = '51000000-0000-4000-8000-000000000012'),
  4,
  'Equipping preserves the full item stack'
);

select is(
  (select location from public.character_inventory_items
    where id = '51000000-0000-4000-8000-000000000012'),
  'equipped',
  'Equipping changes the location of the item stack'
);

select throws_ok(
  $$select public.mutate_campaign_inventory_item(
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000002',
    '51000000-0000-4000-8000-000000000003',
    '51000000-0000-4000-8000-000000000012',
    'equip',
    1,
    'equip-test-once'
  )$$,
  '23505',
  null,
  'Repeating an inventory operation with its idempotency key is rejected'
);

select is(
  (select count(*) from public.character_inventory_events
    where campaign_id = '51000000-0000-4000-8000-000000000001'
      and idempotency_key = 'equip-test-once'),
  1::bigint,
  'A repeated operation does not create a duplicate event'
);

select lives_ok(
  $$select public.mutate_campaign_inventory_item(
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000002',
    '51000000-0000-4000-8000-000000000003',
    '51000000-0000-4000-8000-000000000012',
    'unequip',
    1,
    'unequip-test-once'
  )$$,
  'Unequipping succeeds for the whole item stack'
);

select is(
  (select quantity from public.character_inventory_events
    where campaign_id = '51000000-0000-4000-8000-000000000001'
      and idempotency_key = 'unequip-test-once'),
  4,
  'Unequipping records the full quantity moved'
);

select is(
  (select location from public.character_inventory_items
    where id = '51000000-0000-4000-8000-000000000012'),
  'carried',
  'Unequipping returns the whole stack to carried'
);

select lives_ok(
  $$select public.mutate_campaign_inventory_item(
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000002',
    '51000000-0000-4000-8000-000000000003',
    '51000000-0000-4000-8000-000000000012',
    'store',
    1,
    'store-test-once'
  )$$,
  'Storing succeeds for the whole item stack'
);

select is(
  (select quantity from public.character_inventory_events
    where campaign_id = '51000000-0000-4000-8000-000000000001'
      and idempotency_key = 'store-test-once'),
  4,
  'Storing records the full quantity moved'
);

select is(
  (select location from public.character_inventory_items
    where id = '51000000-0000-4000-8000-000000000012'),
  'stored',
  'Storing changes the location of the whole stack'
);

select throws_ok(
  $$select public.mutate_campaign_inventory_item(
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000002',
    '51000000-0000-4000-8000-000000000007',
    '51000000-0000-4000-8000-000000000012',
    'store',
    1,
    null
  )$$,
  'P0002',
  null,
  'An actor who does not own the character cannot mutate its inventory'
);

select throws_ok(
  $$select public.mutate_campaign_inventory_item(
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000002',
    '51000000-0000-4000-8000-000000000018',
    '51000000-0000-4000-8000-000000000012',
    'store',
    1,
    null
  )$$,
  'P0002',
  null,
  'An actor who is not a campaign member cannot mutate inventory'
);

select throws_ok(
  $$select public.mutate_campaign_inventory_item(
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000016',
    '51000000-0000-4000-8000-000000000003',
    '51000000-0000-4000-8000-000000000012',
    'store',
    1,
    null
  )$$,
  'P0002',
  null,
  'A character belonging to another campaign cannot be used'
);

select throws_ok(
  $$select public.mutate_campaign_inventory_item(
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000002',
    '51000000-0000-4000-8000-000000000003',
    '51000000-0000-4000-8000-000000000017',
    'store',
    1,
    null
  )$$,
  'P0002',
  null,
  'An item belonging to another campaign cannot be mutated'
);

create function public.reject_test_inventory_event()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.metadata ->> 'itemName' = 'Rollback blade' then
    raise exception 'Injected event failure for atomicity test.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger reject_test_inventory_event
  before insert on public.character_inventory_events
  for each row execute function public.reject_test_inventory_event();

select throws_ok(
  $$select public.mutate_campaign_inventory_item(
    '51000000-0000-4000-8000-000000000001',
    '51000000-0000-4000-8000-000000000002',
    '51000000-0000-4000-8000-000000000003',
    '51000000-0000-4000-8000-000000000013',
    'store',
    1,
    'rollback-test'
  )$$,
  '23514',
  null,
  'An event-write failure aborts the inventory mutation'
);

select is(
  (select location from public.character_inventory_items
    where id = '51000000-0000-4000-8000-000000000013'),
  'carried',
  'A failed event insert leaves the item in its original location'
);

select is(
  (select count(*) from public.character_inventory_events
    where idempotency_key = 'rollback-test'),
  0::bigint,
  'A failed inventory mutation leaves no event'
);

drop trigger reject_test_inventory_event on public.character_inventory_events;
drop function public.reject_test_inventory_event();

select * from finish();
rollback;
