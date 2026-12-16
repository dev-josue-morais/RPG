create table public.campaign_ai_messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null
    references public.campaigns (id) on delete cascade,
  character_id uuid
    references public.campaign_characters (id) on delete set null,
  author_id uuid
    references public.profiles (id) on delete set null,
  author_type text not null
    check (author_type in ('player', 'assistant')),
  content text not null
    check (char_length(btrim(content)) between 1 and 4000),
  created_at timestamptz not null default now(),
  constraint campaign_ai_messages_player_author_check
    check (
      (author_type = 'player' and author_id is not null)
      or (author_type = 'assistant' and author_id is null)
    )
);

create index campaign_ai_messages_campaign_created_idx
  on public.campaign_ai_messages (campaign_id, created_at desc, id desc);

create or replace function public.validate_campaign_ai_message()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.character_id is not null then
    if new.author_type = 'player' then
      if not exists (
        select 1
        from public.campaign_characters as cc
        where cc.id = new.character_id
          and cc.campaign_id = new.campaign_id
          and cc.owner_id = new.author_id
      ) then
        raise exception 'The selected character does not belong to this player and campaign.'
          using errcode = '23514';
      end if;
    elsif not exists (
      select 1
      from public.campaign_characters as cc
      where cc.id = new.character_id
        and cc.campaign_id = new.campaign_id
    ) then
      raise exception 'The selected character does not belong to this campaign.'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger campaign_ai_messages_validate_character
  before insert or update of campaign_id, character_id, author_id, author_type
  on public.campaign_ai_messages
  for each row execute function public.validate_campaign_ai_message();

alter table public.campaign_ai_messages enable row level security;

create policy "Members can read campaign AI messages"
  on public.campaign_ai_messages for select
  to authenticated
  using (
    exists (
      select 1
      from public.campaign_members as cm
      where cm.campaign_id = campaign_ai_messages.campaign_id
        and cm.user_id = (select auth.uid())
    )
  );

create policy "Players can insert their campaign AI messages"
  on public.campaign_ai_messages for insert
  to authenticated
  with check (
    author_type = 'player'
    and author_id = (select auth.uid())
    and exists (
      select 1
      from public.campaign_members as cm
      where cm.campaign_id = campaign_ai_messages.campaign_id
        and cm.user_id = (select auth.uid())
    )
  );

create policy "Members can insert assistant campaign AI messages"
  on public.campaign_ai_messages for insert
  to authenticated
  with check (
    author_type = 'assistant'
    and author_id is null
    and exists (
      select 1
      from public.campaign_members as cm
      where cm.campaign_id = campaign_ai_messages.campaign_id
        and cm.user_id = (select auth.uid())
    )
  );

revoke all on table public.campaign_ai_messages
  from public, anon, authenticated;

grant select, insert on table public.campaign_ai_messages
  to authenticated;
