import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import {
  rpgApi,
  type Campaign,
  type CampaignCharacter,
  type InventoryCatalogItem,
  type InventoryEquipmentType,
  type InventoryEvent,
  type InventoryItem
} from '../lib/api';

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'Ocorreu um erro inesperado.';
}

export function CampaignInventorySection({ campaignId }: { campaignId: string }) {
  const { session } = useAuth();
  const [characters, setCharacters] = useState<CampaignCharacter[]>([]);
  const [characterId, setCharacterId] = useState('');
  const [catalog, setCatalog] = useState<InventoryCatalogItem[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [events, setEvents] = useState<InventoryEvent[]>([]);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [newItemDescription, setNewItemDescription] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('geral');
  const [newItemType, setNewItemType] = useState<InventoryEquipmentType>('none');
  const [newItemQuantity, setNewItemQuantity] = useState('');
  const [newItemWeight, setNewItemWeight] = useState('');
  const [newItemValue, setNewItemValue] = useState('');
  const [acquisitionQuantities, setAcquisitionQuantities] = useState<Record<string, string>>({});
  const isOwner = campaign?.ownerId === session?.user.id;
  const isPreparing = campaign?.status === 'preparation';

  async function loadInventory(activeCharacterId = characterId) {
    if (!session) return;
    setLoading(true);
    setError('');
    try {
      const [campaignResult, characterPage, catalogPage] = await Promise.all([
        rpgApi.getCampaign(session.access_token, campaignId),
        rpgApi.listCampaignCharacters(session.access_token, campaignId, { limit: 50, offset: 0 }),
        rpgApi.listInventoryCatalog(session.access_token, campaignId)
      ]);
      setCampaign(campaignResult.campaign);
      const owned = characterPage.items.filter((character) => character.ownerId === session.user.id);
      setCharacters(owned);
      setCatalog(catalogPage.items);
      const selected = activeCharacterId || owned[0]?.id || '';
      if (selected) {
        setCharacterId(selected);
        const [itemPage, eventPage] = await Promise.all([
          rpgApi.listCharacterInventory(session.access_token, campaignId, selected),
          rpgApi.listCharacterInventoryEvents(session.access_token, campaignId, selected)
        ]);
        setItems(itemPage.items);
        setEvents(eventPage.items);
      } else {
        setItems([]);
        setEvents([]);
      }
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (session) void loadInventory();
  }, [session, campaignId]);

  async function changeCharacter(nextId: string) {
    setCharacterId(nextId);
    await loadInventory(nextId);
  }

  async function configureItem(event: FormEvent) {
    event.preventDefault();
    if (!session || !newItemName.trim()) return;
    setSaving(true);
    setError('');
    try {
      const campaign = await rpgApi.getCampaign(session.access_token, campaignId);
      await rpgApi.configureInventoryCatalog(session.access_token, campaignId, {
        rulesetVersionId: campaign.campaign.rulesetVersionId,
        compendiumEntryId: null,
        name: newItemName.trim(),
        description: newItemDescription.trim() || null,
        category: newItemCategory.trim(),
        equipmentType: newItemType,
        consumable: newItemType === 'consumable',
        weight: newItemWeight.trim() ? Number(newItemWeight) : null,
        value: newItemValue.trim() ? Number(newItemValue) : null,
        maxInitialQuantity: newItemQuantity.trim() ? Number(newItemQuantity) : null,
        isAuthorized: true
      });
      setNewItemName('');
      setNewItemDescription('');
      setNewItemWeight('');
      setNewItemValue('');
      setNewItemQuantity('');
      await loadInventory(characterId);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  async function acquire(catalogItem: InventoryCatalogItem) {
    if (!session || !characterId || !isPreparing) return;
    const quantity = Number(acquisitionQuantities[catalogItem.id] ?? '1');
    const alreadySelected = items
      .filter((item) => item.catalogItemId === catalogItem.id)
      .reduce((total, item) => total + item.quantity, 0);
    const remaining = catalogItem.maxInitialQuantity === null
      ? null
      : Math.max(0, catalogItem.maxInitialQuantity - alreadySelected);
    if (!Number.isSafeInteger(quantity) || quantity < 1
      || (remaining !== null && quantity > remaining)) {
      setError('Informe uma quantidade válida dentro do limite inicial configurado.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await rpgApi.acquireInventoryItem(session.access_token, campaignId, characterId, {
        catalogItemId: catalogItem.id,
        quantity,
        idempotencyKey: crypto.randomUUID()
      });
      await loadInventory(characterId);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  async function mutateItem(item: InventoryItem, action: 'consume'|'equip'|'unequip'|'store'|'discard') {
    if (!session || !characterId) return;
    setSaving(true);
    setError('');
    try {
      await rpgApi.mutateInventoryItem(session.access_token, campaignId, characterId, item.id, {
        action,
        quantity: action === 'consume' || action === 'discard' ? 1 : undefined,
        idempotencyKey: crypto.randomUUID()
      });
      await loadInventory(characterId);
    } catch (reason) {
      setError(messageFrom(reason));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="inventory-section">
      <div className="section-heading"><div><p className="eyebrow">MOCHILA E EQUIPAMENTOS</p><h2>Inventário</h2></div></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? <p className="notice" role="status">Carregando inventário...</p> : (
        <>
          {isPreparing
            ? <p className="form-hint">Preparação de recursos: o proprietário configura o catálogo e cada jogador seleciona itens autorizados para sua própria ficha antes de iniciar a campanha.</p>
            : <p className="notice">A seleção de recursos iniciais foi encerrada quando a campanha foi iniciada. Gerencie os itens existentes na ficha do personagem.</p>}
          {characters.length > 0 && (
            <label className="ai-character-picker">
              Personagem
              <select value={characterId} onChange={(event) => void changeCharacter(event.target.value)}>
                {characters.map((character) => <option key={character.id} value={character.id}>{character.name}</option>)}
              </select>
            </label>
          )}
          {characterId && (
            <>
              <div className="inventory-columns">
                <div>
                  <h3>Itens já selecionados</h3>
                  {items.length === 0 ? <p className="notice">Nenhum item no inventário.</p> : (
                    <div className="inventory-list">
                      {items.map((item) => (
                        <article className="inventory-item" key={item.id}>
                          <div><strong>{item.name}</strong><span>{item.location === 'equipped' ? 'Equipado' : item.location === 'stored' ? 'Guardado' : 'Carregado'} · {item.quantity}</span></div>
                          <p>{item.description || item.category}{item.weight !== null ? ` · Peso: ${item.weight}` : ''}{item.value !== null ? ` · Valor: ${item.value}` : ''}</p>
                          <div className="inventory-actions">
                            {item.location !== 'equipped' && <button className="button button-secondary" disabled={saving} onClick={() => void mutateItem(item, 'equip')}>Equipar</button>}
                            {item.location === 'equipped' && <button className="button button-secondary" disabled={saving} onClick={() => void mutateItem(item, 'unequip')}>Desequipar</button>}
                            {item.location !== 'stored' && <button className="button button-secondary" disabled={saving} onClick={() => void mutateItem(item, 'store')}>Guardar</button>}
                            {item.consumable && <button className="button button-secondary" disabled={saving} onClick={() => void mutateItem(item, 'consume')}>Consumir</button>}
                            <button className="button button-danger" disabled={saving} onClick={() => void mutateItem(item, 'discard')}>Descartar</button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <h3>Itens autorizados para aquisição inicial</h3>
                  {catalog.filter((item) => item.isAuthorized).length === 0 ? <p className="notice">Nenhum item autorizado.</p> : (
                    <div className="inventory-list">
                      {catalog.filter((item) => item.isAuthorized).map((item) => (
                        <article className="inventory-item" key={item.id}>
                          <strong>{item.name}</strong>
                          <p>{item.description || item.category} · {item.equipmentType}{item.weight !== null ? ` · Peso: ${item.weight}` : ''}{item.value !== null ? ` · Valor: ${item.value}` : ''}</p>
                          {item.maxInitialQuantity !== null && (() => {
                            const alreadySelected = items
                              .filter((current) => current.catalogItemId === item.id)
                              .reduce((total, current) => total + current.quantity, 0);
                            return <p className="form-hint">Limite inicial: {item.maxInitialQuantity} · Selecionados: {alreadySelected} · Restantes: {Math.max(0, item.maxInitialQuantity - alreadySelected)}</p>;
                          })()}
                          {isPreparing && (
                            <div className="initial-item-select">
                              <label htmlFor={`initial-quantity-${item.id}`}>Quantidade inicial</label>
                              <input
                                id={`initial-quantity-${item.id}`}
                                type="number"
                                min="1"
                                max={item.maxInitialQuantity === null ? undefined : Math.max(0, item.maxInitialQuantity - items
                                  .filter((current) => current.catalogItemId === item.id)
                                  .reduce((total, current) => total + current.quantity, 0))}
                                step="1"
                                value={acquisitionQuantities[item.id] ?? '1'}
                                onChange={(event) => setAcquisitionQuantities((current) => ({ ...current, [item.id]: event.target.value }))}
                              />
                              <button className="button button-secondary" disabled={saving || !characterId || (item.maxInitialQuantity !== null && items
                                .filter((current) => current.catalogItemId === item.id)
                                .reduce((total, current) => total + current.quantity, 0) >= item.maxInitialQuantity)} onClick={() => void acquire(item)}>Selecionar para personagem</button>
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="inventory-history">
                <h3>Histórico</h3>
                {events.length === 0 ? <p className="notice">Nenhuma movimentação registrada.</p> : events.map((event) => (
                  <p key={event.id}><strong>{event.eventType}</strong> · quantidade {event.quantity} · {new Date(event.createdAt).toLocaleString('pt-BR')}</p>
                ))}
              </div>
            </>
          )}
          {isOwner && isPreparing && <form className="rpg-form" onSubmit={(event) => void configureItem(event)}>
            <h3>Preparar catálogo de recursos iniciais</h3>
            <p className="form-hint">Informe apenas dados conhecidos para esta versão de regras. Valores em branco não criam pesos, valores ou limites presumidos.</p>
            <div className="form-columns">
              <div><label htmlFor="new-inventory-name">Nome</label><input id="new-inventory-name" value={newItemName} onChange={(event) => setNewItemName(event.target.value)} maxLength={160} /></div>
              <div><label htmlFor="new-inventory-category">Categoria</label><input id="new-inventory-category" value={newItemCategory} onChange={(event) => setNewItemCategory(event.target.value)} maxLength={80} /></div>
            </div>
            <label htmlFor="new-inventory-description">Descrição (opcional)</label>
            <textarea id="new-inventory-description" value={newItemDescription} onChange={(event) => setNewItemDescription(event.target.value)} maxLength={2000} rows={2} />
            <div className="form-columns">
              <div><label htmlFor="new-inventory-type">Tipo</label><select id="new-inventory-type" value={newItemType} onChange={(event) => setNewItemType(event.target.value as InventoryEquipmentType)}>
                <option value="none">Geral</option><option value="weapon">Arma</option><option value="armor">Armadura</option><option value="tool">Ferramenta</option><option value="backpack">Mochila</option><option value="consumable">Consumível</option><option value="currency">Dinheiro</option><option value="survival">Sobrevivência</option><option value="special">Especial</option>
              </select></div>
              <div><label htmlFor="new-inventory-quantity">Limite inicial por personagem (opcional)</label><input id="new-inventory-quantity" type="number" min="0" step="1" value={newItemQuantity} onChange={(event) => setNewItemQuantity(event.target.value)} placeholder="Sem limite definido" /></div>
            </div>
            <div className="form-columns">
              <div><label htmlFor="new-inventory-weight">Peso (opcional)</label><input id="new-inventory-weight" type="number" min="0" step="any" value={newItemWeight} onChange={(event) => setNewItemWeight(event.target.value)} /></div>
              <div><label htmlFor="new-inventory-value">Valor (opcional)</label><input id="new-inventory-value" type="number" min="0" step="any" value={newItemValue} onChange={(event) => setNewItemValue(event.target.value)} /></div>
            </div>
            <div className="form-actions"><button className="button button-primary" disabled={saving || !newItemName.trim()}>{saving ? 'Salvando...' : 'Autorizar item'}</button></div>
          </form>}
        </>
      )}
    </section>
  );
}
