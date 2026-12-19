alter table public.campaign_ai_messages
  add column is_trusted boolean not null default false;

drop policy if exists "Members can insert assistant campaign AI messages"
  on public.campaign_ai_messages;
drop policy if exists "Players can insert their campaign AI messages"
  on public.campaign_ai_messages;

create policy "Players can insert their own untrusted campaign AI messages"
  on public.campaign_ai_messages for insert
  to authenticated
  with check (
    author_type = 'player'
    and author_id = (select auth.uid())
    and is_trusted = false
    and exists (
      select 1
      from public.campaign_members as cm
      where cm.campaign_id = campaign_ai_messages.campaign_id
        and cm.user_id = (select auth.uid())
    )
  );

create or replace function public.guard_campaign_ai_message_authorship()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_trusted and new.author_type <> 'assistant' then
    raise exception 'Only assistant messages may be trusted.'
      using errcode = '42501';
  end if;

  if auth.role() is distinct from 'service_role'
    and (
      new.author_type <> 'player'
      or new.author_id is distinct from auth.uid()
      or new.is_trusted
    ) then
    raise exception 'Only the trusted backend may write assistant messages or change message authorship.'
      using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' then
    if auth.role() is distinct from 'service_role'
      and (
        new.author_id is distinct from old.author_id
        or new.author_type is distinct from old.author_type
        or new.is_trusted is distinct from old.is_trusted
      ) then
      raise exception 'Only the trusted backend may write assistant messages or change message authorship.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

create trigger campaign_ai_messages_guard_authorship
  before insert or update of author_id, author_type, is_trusted
  on public.campaign_ai_messages
  for each row execute function public.guard_campaign_ai_message_authorship();

revoke all on table public.campaign_ai_messages
  from public, anon, authenticated, service_role;
grant select, insert on table public.campaign_ai_messages
  to authenticated, service_role;

revoke all on function public.guard_campaign_ai_message_authorship()
  from public, anon, authenticated;
