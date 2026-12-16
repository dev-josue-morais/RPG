insert into public.game_systems (slug, name, description, is_published)
values (
  'sistema-proprio-rpg',
  'Sistema Próprio — RPG',
  'Sistema autoral e configurável do projeto Mestre IA RPG.',
  true
)
on conflict (slug) do nothing;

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
  '1.0',
  1,
  'published',
  $rules$
  {
    "engine": { "profile": "own-rpg-v1" },
    "campaignRules": {
      "version": 1,
      "startingPoints": 20,
      "maximumDisadvantageCredits": 4,
      "maximumAttributePoints": 18,
      "maximumSkillPoints": 8,
      "maximumAdvantages": 2,
      "maximumDisadvantages": 2,
      "attributes": [
        {"key":"strength","label":"Força","description":"Potência física, esforço e impacto.","minimum":0,"maximum":5,"costPerRank":1,"enabled":true},
        {"key":"agility","label":"Agilidade","description":"Coordenação, equilíbrio e rapidez.","minimum":0,"maximum":5,"costPerRank":1,"enabled":true},
        {"key":"vigor","label":"Vigor","description":"Resistência, saúde e persistência.","minimum":0,"maximum":5,"costPerRank":1,"enabled":true},
        {"key":"intellect","label":"Intelecto","description":"Raciocínio, memória e conhecimento.","minimum":0,"maximum":5,"costPerRank":1,"enabled":true},
        {"key":"perception","label":"Percepção","description":"Atenção, sentidos e leitura do ambiente.","minimum":0,"maximum":5,"costPerRank":1,"enabled":true},
        {"key":"presence","label":"Presença","description":"Comunicação, empatia e influência.","minimum":0,"maximum":5,"costPerRank":1,"enabled":true}
      ],
      "skills": [
        {"key":"athletics","label":"Atletismo","description":"Escalar, saltar e realizar esforço físico.","category":"Físicas","attributeKey":"strength","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]},
        {"key":"acrobatics","label":"Acrobacia","description":"Equilíbrio, quedas e movimentos precisos.","category":"Físicas","attributeKey":"agility","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]},
        {"key":"stealth","label":"Furtividade","description":"Mover-se sem chamar atenção.","category":"Físicas","attributeKey":"agility","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]},
        {"key":"endurance","label":"Resistência","description":"Suportar esforço, fadiga e condições adversas.","category":"Físicas","attributeKey":"vigor","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]},
        {"key":"research","label":"Investigação","description":"Encontrar pistas e relacionar informações.","category":"Conhecimento","attributeKey":"intellect","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]},
        {"key":"craft","label":"Ofício","description":"Construir, reparar ou avaliar objetos.","category":"Conhecimento","attributeKey":"intellect","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]},
        {"key":"medicine","label":"Medicina","description":"Reconhecer doenças e prestar cuidados.","category":"Conhecimento","attributeKey":"intellect","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]},
        {"key":"observation","label":"Observação","description":"Notar detalhes, mudanças e ameaças.","category":"Percepção","attributeKey":"perception","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]},
        {"key":"survival","label":"Sobrevivência","description":"Orientar-se e encontrar recursos no ambiente.","category":"Percepção","attributeKey":"perception","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]},
        {"key":"insight","label":"Intuição","description":"Interpretar comportamentos e intenções.","category":"Percepção","attributeKey":"perception","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]},
        {"key":"persuasion","label":"Persuasão","description":"Apresentar argumentos e negociar.","category":"Social","attributeKey":"presence","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]},
        {"key":"performance","label":"Expressão","description":"Comunicar ideias por meio de atuação ou arte.","category":"Social","attributeKey":"presence","maximumRank":3,"costPerRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[]}
      ],
      "advantages": [
        {"key":"quick_reflexes","label":"Reflexos rápidos","description":"Reage com agilidade a mudanças súbitas.","cost":2,"credit":0,"maximumRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[{"type":"check_modifier","target":"attribute","key":"agility","value":1}]},
        {"key":"keen_observer","label":"Olhar atento","description":"Percebe detalhes que passariam despercebidos.","cost":2,"credit":0,"maximumRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[{"type":"check_modifier","target":"attribute","key":"perception","value":1}]},
        {"key":"fieldwise","label":"Vivência do campo","description":"Conhecimento prático de ambientes naturais.","cost":2,"credit":0,"maximumRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[{"type":"check_modifier","target":"skill","key":"survival","value":1}]}
      ],
      "disadvantages": [
        {"key":"frail","label":"Constituição frágil","description":"Tem mais dificuldade para resistir a esforço físico prolongado.","cost":0,"credit":2,"maximumRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[{"type":"check_modifier","target":"attribute","key":"vigor","value":-1}]},
        {"key":"socially_awkward","label":"Jeito reservado","description":"Encontra dificuldade adicional em interações sociais diretas.","cost":0,"credit":2,"maximumRank":1,"enabled":true,"requirements":[],"incompatibleWith":[],"effects":[{"type":"check_modifier","target":"attribute","key":"presence","value":-1}]}
      ]
    }
  }
  $rules$::jsonb,
  now()
from public.game_systems gs
where gs.slug = 'sistema-proprio-rpg'
on conflict (game_system_id, version_key) do nothing;

create table public.campaign_rule_versions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  version integer not null check (version > 0),
  rules jsonb not null check (jsonb_typeof(rules) = 'object'),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint campaign_rule_versions_campaign_version_key unique (campaign_id, version),
  constraint campaign_rule_versions_id_campaign_id_key unique (id, campaign_id)
);

create index campaign_rule_versions_latest_idx
  on public.campaign_rule_versions (campaign_id, version desc);

create or replace function public.prevent_campaign_rule_version_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Campaign rule versions are immutable.'
    using errcode = '55000';
end;
$$;

create trigger campaign_rule_versions_immutable
  before update or delete on public.campaign_rule_versions
  for each row execute function public.prevent_campaign_rule_version_mutation();

create or replace function public.create_campaign_rule_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_key text;
  default_rules jsonb;
begin
  select gs.slug, rv.system_data -> 'campaignRules'
    into profile_key, default_rules
    from public.game_systems gs
    join public.ruleset_versions rv on rv.game_system_id = gs.id
   where gs.id = new.game_system_id
     and rv.id = new.ruleset_version_id;
  if profile_key = 'sistema-proprio-rpg' and default_rules is not null then
    if not exists (
      select 1 from public.campaign_rule_versions crv where crv.campaign_id = new.id
    ) then
      insert into public.campaign_rule_versions (campaign_id, version, rules, created_by)
      values (new.id, 1, default_rules, new.owner_id);
    end if;
  end if;
  return new;
end;
$$;

create trigger campaigns_create_initial_rule_version
  after insert on public.campaigns
  for each row execute function public.create_campaign_rule_version();

create trigger campaigns_create_initial_rule_version_after_rule_change
  after update of game_system_id, ruleset_version_id on public.campaigns
  for each row
  when (
    new.game_system_id is distinct from old.game_system_id
    or new.ruleset_version_id is distinct from old.ruleset_version_id
  )
  execute function public.create_campaign_rule_version();

insert into public.campaign_rule_versions (campaign_id, version, rules, created_by)
select c.id, 1, rv.system_data -> 'campaignRules', c.owner_id
  from public.campaigns c
  join public.game_systems gs on gs.id = c.game_system_id
  join public.ruleset_versions rv on rv.id = c.ruleset_version_id
 where gs.slug = 'sistema-proprio-rpg'
   and rv.system_data -> 'campaignRules' is not null
   and not exists (
     select 1
       from public.campaign_rule_versions crv
      where crv.campaign_id = c.id
   );

alter table public.campaign_rule_versions enable row level security;

create policy "Campaign members can read their rule versions"
  on public.campaign_rule_versions for select
  to authenticated
  using (exists (
    select 1
      from public.campaign_members cm
     where cm.campaign_id = campaign_rule_versions.campaign_id
       and cm.user_id = (select auth.uid())
  ));

revoke all on table public.campaign_rule_versions from public, anon, authenticated, service_role;
grant select on table public.campaign_rule_versions to authenticated;
grant select, insert on table public.campaign_rule_versions to service_role;
grant select, insert, update, delete on table public.campaign_inventory_catalog,
  public.character_inventory_items to service_role;
grant select, insert on table public.character_inventory_events to service_role;

revoke all on function public.prevent_campaign_rule_version_mutation() from public, anon, authenticated;
revoke all on function public.create_campaign_rule_version() from public, anon, authenticated;
