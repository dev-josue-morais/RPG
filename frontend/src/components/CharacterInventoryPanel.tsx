import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { rpgApi, type InventoryEvent, type InventoryItem } from '../lib/api';

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

function formatOptional(label: string, value: number | null) {
  return value === null ? null : `${label}: ${value}`;
}

export function CharacterInventoryPanel({
  campaignId,
  characterId,
  ownerId
}: {
  campaignId: string;
  characterId: string;
  ownerId: string;
}) {
  const { session } = useAuth();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [events, setEvents] = useState<InventoryEvent[]>([]);
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canManage = session?.user.id === ownerId;

  async function load() {
    if (!session) return;
    setError('');
    try {
      const [inventory, history] = await Promise.all([
        rpgApi.listCharacterInventory(session.access_token, campaignId, characterId),
        rpgApi.listCharacterInventoryEvents(session.access_token, campaignId, characterId)
      ]);
      setItems(inventory.items);
      setEvents(history.items);
      setQuantities(Object.fromEntries(inventory.items.map((item) => [item.id, '1'])));
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (session) void load();
  }, [session, campaignId, characterId]);

  const groups = useMemo(() => ({
    equipped: items.filter((item) => item.location === 'equipped'),
    carried: items.filter((item) => item.location === 'carried' && !item.consumable),
    consumables: items.filter((item) => item.consumable),
    stored: items.filter((item) => item.location === 'stored' && !item.consumable)
  }), [items]);

  async function act(item: InventoryItem, action: 'consume'|'equip'|'unequip'|'store'|'discard') {
    if (!session || !canManage) return;
    const quantity = Number(quantities[item.id] ?? '1');
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > item.quantity) {
      setError('Informe uma quantidade positiva disponível no inventário.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await rpgApi.mutateInventoryItem(session.access_token, campaignId, characterId, item.id, {
        action,
        quantity: action === 'consume' || action === 'discard' ? quantity : undefined,
        idempotencyKey: crypto.randomUUID()
      });
      await load();
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setBusy(false);
    }
  }

  function itemCard(item: InventoryItem) {
    const details = [
      `Quantidade: ${item.quantity}`,
      item.location === 'equipped' ? 'Equipado' : item.location === 'stored' ? 'Guardado na mochila' : 'Carregado',
      formatOptional('Peso', item.weight),
      formatOptional('Valor', item.value)
    ].filter((value): value is string => Boolean(value));
    return (
      <article className="inventory-item" key={item.id}>
        <div className="inventory-item-heading">
          <strong>{item.name}</strong>
          <span className="count-badge">{item.quantity}</span>
        </div>
        <p>{item.description || 'Sem descrição informada.'}</p>
        <p className="inventory-item-meta">{item.category} · {details.join(' · ')}</p>
        {item.state !== 'normal' && <p className="inventory-item-meta">Estado: {item.state}</p>}
        {canManage && (
          <div className="inventory-actions">
            {(actionInputEligible(item)) && (
              <label className="inventory-quantity">
                Qtd. consumo/descarte
                <input
                  type="number"
                  min="1"
                  max={item.quantity}
                  step="1"
                  value={quantities[item.id] ?? '1'}
                  onChange={(event) => setQuantities((current) => ({ ...current, [item.id]: event.target.value }))}
                  aria-label={`Quantidade de ${item.name}`}
                />
              </label>
            )}
            {item.location !== 'equipped' && ['weapon','armor','tool','backpack','special'].includes(item.equipmentType) && (
              <button className="button button-secondary" disabled={busy} onClick={() => void act(item, 'equip')}>Equipar</button>
            )}
            {item.location === 'equipped' && (
              <button className="button button-secondary" disabled={busy} onClick={() => void act(item, 'unequip')}>Desequipar</button>
            )}
            {item.location !== 'stored' && (
              <button className="button button-secondary" disabled={busy} onClick={() => void act(item, 'store')}>Guardar</button>
            )}
            {item.consumable && (
              <button className="button button-secondary" disabled={busy} onClick={() => void act(item, 'consume')}>Consumir</button>
            )}
            <button className="button button-danger" disabled={busy} onClick={() => void act(item, 'discard')}>Descartar</button>
          </div>
        )}
      </article>
    );
  }

  function section(title: string, collection: InventoryItem[]) {
    return (
      <section className="inventory-group" key={title}>
        <h3>{title} <span className="count-badge">{collection.length}</span></h3>
        {collection.length === 0
          ? <p className="form-hint">Nenhum item.</p>
          : <div className="inventory-list">{collection.map(itemCard)}</div>}
      </section>
    );
  }

  return (
    <section className="character-inventory" aria-labelledby="character-inventory-heading">
      <div className="section-heading">
        <div><p className="eyebrow">MOCHILA E EQUIPAMENTOS</p><h2 id="character-inventory-heading">Inventário</h2></div>
        <span className="count-badge">{items.length} itens</span>
      </div>
      {!canManage && <p className="form-hint">Você pode consultar os itens; apenas o proprietário desta ficha pode alterá-los.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <p className="notice" role="status">Carregando inventário...</p> : (
        <>
          {section('Equipados', groups.equipped)}
          {section('Carregados', groups.carried)}
          {section('Consumíveis', groups.consumables)}
          {section('Guardados na mochila', groups.stored)}
          <details className="inventory-history">
            <summary>Histórico de movimentações ({events.length})</summary>
            {events.length === 0 ? <p className="form-hint">Nenhuma movimentação registrada.</p> : (
              <div className="inventory-event-list">
                {events.map((event) => (
                  <article key={event.id}>
                    <strong>{typeof event.metadata.itemName === 'string' ? event.metadata.itemName : event.eventType}</strong>
                    <span>{event.eventType.replaceAll('_', ' ')} · quantidade {event.quantity}</span>
                    <time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString('pt-BR')}</time>
                  </article>
                ))}
              </div>
            )}
          </details>
        </>
      )}
    </section>
  );
}

function actionInputEligible(item: InventoryItem) {
  return item.consumable || item.quantity > 1;
}
