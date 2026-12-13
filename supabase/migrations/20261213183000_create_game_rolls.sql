alter table public.campaign_characters
  add constraint campaign_characters_id_campaign_id_key unique (id, campaign_id);

create table public.game_rolls (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null,
  character_id uuid,
  user_id uuid not null,
  user_display_name text not null
    check (char_length(btrim(user_display_name)) between 1 and 80),
  ruleset_version_id uuid,
  roll_type text not null
    check (roll_type in ('roll', 'check')),
  expression text not null
    check (char_length(btrim(expression)) between 1 and 32),
  individual_results jsonb not null
    check (jsonb_typeof(individual_results) = 'array'),
  modifier integer not null default 0,
  total integer not null,
  difficulty integer,
  outcome text
    check (outcome is null or outcome in ('success', 'failure')),
  metadata jsonb not null default '{}'::jsonb
    check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  constraint game_rolls_campaign_fkey
    foreign key (campaign_id) references public.campaigns (id) on delete cascade,
  constraint game_rolls_campaign_member_fkey
    foreign key (campaign_id, user_id)
    references public.campaign_members (campaign_id, user_id) on delete cascade,
  constraint game_rolls_character_campaign_fkey
    foreign key (character_id, campaign_id)
    references public.campaign_characters (id, campaign_id) on delete set null (character_id),
  constraint game_rolls_ruleset_fkey
    foreign key (ruleset_version_id) references public.ruleset_versions (id) on delete set null,
  constraint game_rolls_check_fields
    check (
      (roll_type = 'roll' and difficulty is null and outcome is null and character_id is null)
      or (
        roll_type = 'check'
        and difficulty is not null
        and outcome is not null
        and character_id is not null
        and ruleset_version_id is not null
      )
    )
);

create index game_rolls_campaign_created_idx
  on public.game_rolls (campaign_id, created_at desc, id desc);

create index game_rolls_character_created_idx
  on public.game_rolls (character_id, created_at desc, id desc)
  where character_id is not null;

alter table public.game_rolls enable row level security;

create policy "Campaign members can read game rolls"
  on public.game_rolls for select
  to authenticated
  using (
    exists (
      select 1
      from public.campaign_members as cm
      where cm.campaign_id = game_rolls.campaign_id
        and cm.user_id = (select auth.uid())
    )
  );

revoke all on table public.game_rolls
  from public, anon, authenticated, service_role;
grant select on table public.game_rolls to authenticated, service_role;
grant insert (
  campaign_id,
  character_id,
  user_id,
  user_display_name,
  ruleset_version_id,
  roll_type,
  expression,
  individual_results,
  modifier,
  total,
  difficulty,
  outcome,
  metadata
) on public.game_rolls to service_role;
