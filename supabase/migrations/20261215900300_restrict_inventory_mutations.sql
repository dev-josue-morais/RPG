drop policy if exists "Campaign owners can manage inventory catalog"
  on public.campaign_inventory_catalog;
drop policy if exists "Character owners can manage inventory"
  on public.character_inventory_items;
drop policy if exists "Character owners can insert inventory events"
  on public.character_inventory_events;

revoke all on table public.campaign_inventory_catalog,
  public.character_inventory_items,
  public.character_inventory_events
  from public, anon, authenticated, service_role;

grant select on table public.campaign_inventory_catalog,
  public.character_inventory_items,
  public.character_inventory_events
  to authenticated;

grant select, insert, update, delete on table public.campaign_inventory_catalog,
  public.character_inventory_items
  to service_role;
grant select, insert on table public.character_inventory_events
  to service_role;

create or replace function public.validate_campaign_inventory_catalog()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  campaign_ruleset uuid;
begin
  select c.ruleset_version_id into campaign_ruleset
  from public.campaigns c
  where c.id = new.campaign_id;
  if not found or campaign_ruleset is distinct from new.ruleset_version_id then
    raise exception 'Inventory catalog items must use the campaign ruleset.'
      using errcode = '23514';
  end if;
  if new.compendium_entry_id is not null and not exists (
    select 1 from public.compendium_entries ce
    where ce.id = new.compendium_entry_id
      and ce.ruleset_version_id = new.ruleset_version_id
  ) then
    raise exception 'The compendium item must belong to the campaign ruleset.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_campaign_inventory_catalog()
  from public, anon, authenticated;
