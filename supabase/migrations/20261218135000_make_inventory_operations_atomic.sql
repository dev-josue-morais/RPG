create or replace function public.acquire_campaign_inventory_item(
  p_campaign_id uuid,
  p_character_id uuid,
  p_actor_id uuid,
  p_catalog_item_id uuid,
  p_quantity integer,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_character public.campaign_characters%rowtype;
  selected_campaign public.campaigns%rowtype;
  selected_catalog public.campaign_inventory_catalog%rowtype;
  selected_item public.character_inventory_items%rowtype;
begin
  if p_quantity is null or p_quantity < 1 or p_quantity > 100000 then
    raise exception 'The acquired quantity must be a positive integer.'
      using errcode = '23514';
  end if;
  if p_idempotency_key is not null
    and pg_catalog.char_length(pg_catalog.btrim(p_idempotency_key)) not between 1 and 128 then
    raise exception 'The idempotency key is invalid.'
      using errcode = '23514';
  end if;

  select * into selected_character
    from public.campaign_characters
   where id = p_character_id
     and campaign_id = p_campaign_id
     and owner_id = p_actor_id
   for update;
  if not found then
    raise exception 'The character is unavailable to this player.'
      using errcode = 'P0002';
  end if;

  select * into selected_campaign
    from public.campaigns
   where id = p_campaign_id
   for share;
  if not found or selected_campaign.status <> 'preparation' then
    raise exception 'Starting equipment selection has ended.'
      using errcode = '55000';
  end if;

  if p_idempotency_key is not null and exists (
    select 1 from public.character_inventory_events
     where campaign_id = p_campaign_id
       and character_id = p_character_id
       and idempotency_key = p_idempotency_key
  ) then
    raise exception 'This inventory operation was already recorded.'
      using errcode = '23505';
  end if;

  select * into selected_catalog
    from public.campaign_inventory_catalog
   where id = p_catalog_item_id
     and campaign_id = p_campaign_id
     and is_authorized
   for share;
  if not found then
    raise exception 'The inventory item is not authorized in this campaign.'
      using errcode = '23514';
  end if;

  select * into selected_item
    from public.character_inventory_items
   where campaign_id = p_campaign_id
     and character_id = p_character_id
     and catalog_item_id = p_catalog_item_id
   for update;

  if found then
    if selected_catalog.max_initial_quantity is not null
      and selected_item.quantity + p_quantity > selected_catalog.max_initial_quantity then
      raise exception 'The initial quantity exceeds the authorized limit.'
        using errcode = '23514';
    end if;
    update public.character_inventory_items
       set quantity = quantity + p_quantity,
           updated_at = pg_catalog.now()
     where id = selected_item.id
     returning * into selected_item;
  else
    if selected_catalog.max_initial_quantity is not null
      and p_quantity > selected_catalog.max_initial_quantity then
      raise exception 'The initial quantity exceeds the authorized limit.'
        using errcode = '23514';
    end if;
    insert into public.character_inventory_items (
      campaign_id, character_id, owner_id, catalog_item_id,
      name, description, category, equipment_type, consumable, weight, value,
      quantity, location, state
    ) values (
      p_campaign_id, p_character_id, p_actor_id, p_catalog_item_id,
      selected_catalog.name, selected_catalog.description, selected_catalog.category,
      selected_catalog.equipment_type, selected_catalog.consumable,
      selected_catalog.weight, selected_catalog.value,
      p_quantity, 'carried', 'normal'
    )
    returning * into selected_item;
  end if;

  insert into public.character_inventory_events (
    campaign_id, character_id, actor_id, item_id, catalog_item_id,
    event_type, quantity, from_location, to_location, origin,
    metadata, idempotency_key
  ) values (
    p_campaign_id, p_character_id, p_actor_id, selected_item.id, p_catalog_item_id,
    'item_adquirido', p_quantity, null, selected_item.location, 'seleção inicial autorizada',
    pg_catalog.jsonb_build_object('itemName', selected_catalog.name), p_idempotency_key
  );

  return pg_catalog.to_jsonb(selected_item);
end;
$$;

create or replace function public.mutate_campaign_inventory_item(
  p_campaign_id uuid,
  p_character_id uuid,
  p_actor_id uuid,
  p_item_id uuid,
  p_action text,
  p_quantity integer,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_character public.campaign_characters%rowtype;
  selected_item public.character_inventory_items%rowtype;
  selected_event_type text;
  selected_from_location text;
  selected_to_location text;
  remaining_quantity integer;
begin
  if p_action is null or p_action not in ('consume', 'equip', 'unequip', 'store', 'discard')
    or p_quantity is null or p_quantity < 1 or p_quantity > 100000 then
    raise exception 'The inventory operation is invalid.'
      using errcode = '23514';
  end if;
  if p_idempotency_key is not null
    and pg_catalog.char_length(pg_catalog.btrim(p_idempotency_key)) not between 1 and 128 then
    raise exception 'The idempotency key is invalid.'
      using errcode = '23514';
  end if;

  select * into selected_character
    from public.campaign_characters
   where id = p_character_id
     and campaign_id = p_campaign_id
     and owner_id = p_actor_id
   for update;
  if not found then
    raise exception 'The character is unavailable to this player.'
      using errcode = 'P0002';
  end if;

  if p_idempotency_key is not null and exists (
    select 1 from public.character_inventory_events
     where campaign_id = p_campaign_id
       and character_id = p_character_id
       and idempotency_key = p_idempotency_key
  ) then
    raise exception 'This inventory operation was already recorded.'
      using errcode = '23505';
  end if;

  select * into selected_item
    from public.character_inventory_items
   where id = p_item_id
     and campaign_id = p_campaign_id
     and character_id = p_character_id
   for update;
  if not found then
    raise exception 'The inventory item was not found.'
      using errcode = 'P0002';
  end if;

  selected_from_location := selected_item.location;
  selected_to_location := selected_item.location;
  remaining_quantity := selected_item.quantity;
  if p_action = 'equip' then
    if selected_item.equipment_type not in ('weapon', 'armor', 'tool', 'backpack', 'special') then
      raise exception 'This item cannot be equipped.'
        using errcode = '23514';
    end if;
    selected_event_type := 'item_equipado';
    selected_to_location := 'equipped';
  elsif p_action = 'unequip' then
    selected_event_type := 'item_desequipado';
    selected_to_location := 'carried';
  elsif p_action = 'store' then
    selected_event_type := 'item_guardado';
    selected_to_location := 'stored';
  elsif p_action = 'consume' then
    if not selected_item.consumable then
      raise exception 'Only consumable items can be consumed.'
        using errcode = '23514';
    end if;
    selected_event_type := 'item_consumido';
    remaining_quantity := selected_item.quantity - p_quantity;
  else
    selected_event_type := 'item_descartado';
    remaining_quantity := selected_item.quantity - p_quantity;
  end if;

  if p_action in ('consume', 'discard') and remaining_quantity < 0 then
    raise exception 'There is not enough quantity in the inventory.'
      using errcode = '23514';
  end if;

  if p_action in ('consume', 'discard') and remaining_quantity = 0 then
    delete from public.character_inventory_items where id = selected_item.id;
    selected_item.quantity := 0;
  else
    update public.character_inventory_items
       set quantity = remaining_quantity,
           location = selected_to_location,
           updated_at = pg_catalog.now()
     where id = selected_item.id
     returning * into selected_item;
  end if;

  insert into public.character_inventory_events (
    campaign_id, character_id, actor_id, item_id, catalog_item_id,
    event_type, quantity, from_location, to_location, origin,
    metadata, idempotency_key
  ) values (
    p_campaign_id, p_character_id, p_actor_id,
    case when remaining_quantity = 0 and p_action in ('consume', 'discard') then null else selected_item.id end,
    selected_item.catalog_item_id, selected_event_type, p_quantity,
    selected_from_location, selected_to_location, 'ação do personagem',
    pg_catalog.jsonb_build_object('itemName', selected_item.name), p_idempotency_key
  );

  return pg_catalog.to_jsonb(selected_item);
end;
$$;

revoke all on function public.acquire_campaign_inventory_item(uuid, uuid, uuid, uuid, integer, text)
  from public, anon, authenticated, service_role;
revoke all on function public.mutate_campaign_inventory_item(uuid, uuid, uuid, uuid, text, integer, text)
  from public, anon, authenticated, service_role;
grant execute on function public.acquire_campaign_inventory_item(uuid, uuid, uuid, uuid, integer, text)
  to service_role;
grant execute on function public.mutate_campaign_inventory_item(uuid, uuid, uuid, uuid, text, integer, text)
  to service_role;
