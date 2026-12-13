insert into public.ruleset_versions (
  game_system_id,
  version_key,
  schema_version,
  status,
  system_data,
  published_at
)
select
  gs.id,
  '2014-srd-5.1',
  1,
  'published',
  '{}'::jsonb,
  now()
from public.game_systems as gs
where gs.slug = 'dnd-5e'
  and gs.is_published
on conflict (game_system_id, version_key) do nothing;
