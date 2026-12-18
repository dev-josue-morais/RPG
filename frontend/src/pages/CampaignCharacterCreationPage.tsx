import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import {
  rpgApi,
  type Campaign,
  type CampaignCharacter,
  type CampaignCharacterStatus,
  type InventoryCatalogItem,
  type OwnRpgFeature,
  type OwnRpgRequirement,
  type OwnRpgRules
} from '../lib/api';
import { CharacterFormPage } from './CharactersPage';

type ChoiceKind = OwnRpgRequirement['kind'];
interface Choices {
  attributes: Record<string, number>;
  skills: Record<string, number>;
  advantages: Record<string, number>;
  disadvantages: Record<string, number>;
  equipment: Array<{ catalogItemId: string; quantity: number }>;
}

const steps = ['Identidade', 'Atributos', 'Perícias', 'Vantagens e desvantagens', 'Equipamentos', 'Revisão'];

function emptyChoices(rules: OwnRpgRules): Choices {
  return {
    attributes: Object.fromEntries(rules.attributes.filter((item) => item.enabled).map((item) => [item.key, item.minimum])),
    skills: {},
    advantages: {},
    disadvantages: {},
    equipment: []
  };
}

function readChoice(choices: Choices, kind: ChoiceKind, key: string) {
  return choices[`${kind}s` as keyof Pick<Choices, 'attributes'|'skills'|'advantages'|'disadvantages'>][key] ?? 0;
}

function requirementMet(choices: Choices, requirement: OwnRpgRequirement) {
  return readChoice(choices, requirement.kind, requirement.key) >= requirement.minimum;
}

function costSummary(rules: OwnRpgRules, choices: Choices) {
  const attributesSpent = rules.attributes.filter((item) => item.enabled).reduce((sum, item) =>
    sum + (choices.attributes[item.key] ?? item.minimum) * item.costPerRank, 0);
  const skillsSpent = rules.skills.filter((item) => item.enabled).reduce((sum, item) =>
    sum + (choices.skills[item.key] ?? 0) * item.costPerRank, 0);
  const advantagesChosen = rules.advantages.filter((item) => item.enabled)
    .reduce((sum, item) => sum + (choices.advantages[item.key] ?? 0), 0);
  const disadvantagesChosen = rules.disadvantages.filter((item) => item.enabled)
    .reduce((sum, item) => sum + (choices.disadvantages[item.key] ?? 0), 0);
  const spent = attributesSpent + skillsSpent
    + rules.advantages.filter((item) => item.enabled)
      .reduce((sum, item) => sum + (choices.advantages[item.key] ?? 0) * item.cost, 0);
  const credits = rules.disadvantages.filter((item) => item.enabled).reduce((sum, item) =>
    sum + (choices.disadvantages[item.key] ?? 0) * item.credit, 0);
  return {
    spent, credits, attributesSpent, skillsSpent, advantagesChosen, disadvantagesChosen,
    remaining: rules.startingPoints + credits - spent
  };
}

function unmetReasons(
  feature: Pick<OwnRpgFeature, 'requirements'|'incompatibleWith'>,
  choices: Choices
): string[] {
  const reasons = feature.requirements
    .filter((requirement) => !requirementMet(choices, requirement))
    .map((requirement) => `Requer ${requirement.kind} ${requirement.key} nível ${requirement.minimum}.`);
  const incompatible = feature.incompatibleWith.filter((requirement) => requirementMet(choices, requirement));
  if (incompatible.length) reasons.push(`Incompatível com ${incompatible.map((item) => `${item.kind} ${item.key}`).join(', ')}.`);
  return reasons;
}

function quantityFor(equipment: Choices['equipment'], catalogItemId: string) {
  return equipment.find((item) => item.catalogItemId === catalogItemId)?.quantity ?? 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function choicesFromCharacter(rules: OwnRpgRules, character: CampaignCharacter): Choices {
  const attributes = isRecord(character.attributes) ? character.attributes : {};
  const engine = isRecord(attributes.engine) ? attributes.engine : {};
  const categoryEntries = {
    attributes: rules.attributes.filter((item) => item.enabled),
    skills: rules.skills.filter((item) => item.enabled),
    advantages: rules.advantages.filter((item) => item.enabled),
    disadvantages: rules.disadvantages.filter((item) => item.enabled)
  };
  const readRanks = (field: keyof typeof categoryEntries) => {
    const raw = engine[field === 'attributes' ? 'stats' : field];
    if (!isRecord(raw)) {
      if (field === 'attributes') throw new Error('A ficha não possui atributos compatíveis com esta versão de regras.');
      return {};
    }
    const allowed = new Set(categoryEntries[field].map((item) => item.key));
    for (const [key, value] of Object.entries(raw)) {
      if (!allowed.has(key) || typeof value !== 'number' || !Number.isSafeInteger(value)) {
        throw new Error(`A escolha "${key}" não existe nesta versão de regras.`);
      }
    }
    return raw as Record<string, number>;
  };
  const attributeChoices = readRanks('attributes');
  return {
    attributes: Object.fromEntries(categoryEntries.attributes.map((item) =>
      [item.key, attributeChoices[item.key] ?? item.minimum])),
    skills: readRanks('skills'),
    advantages: readRanks('advantages'),
    disadvantages: readRanks('disadvantages'),
    equipment: []
  };
}

function optionalInteger(value: string) {
  if (!value.trim()) return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new Error('Use números inteiros válidos nos campos numéricos.');
  return parsed;
}

export function CampaignCharacterCreationPage() {
  const { campaignId = '' } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [rules, setRules] = useState<OwnRpgRules | null>(null);
  const [ruleVersionId, setRuleVersionId] = useState('');
  const [ruleVersionNumber, setRuleVersionNumber] = useState(0);
  const [catalog, setCatalog] = useState<InventoryCatalogItem[]>([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [appearance, setAppearance] = useState('');
  const [background, setBackground] = useState('');
  const [choices, setChoices] = useState<Choices | null>(null);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    void Promise.all([
      rpgApi.getCampaign(session.access_token, campaignId),
      rpgApi.getCampaignRules(session.access_token, campaignId),
      rpgApi.listInventoryCatalog(session.access_token, campaignId)
    ])
      .then(([campaignResult, rulesResult, catalogResult]) => {
        if (!active) return;
        setCampaign(campaignResult.campaign);
        setRules(rulesResult.version.rules);
        setRuleVersionId(rulesResult.version.id);
        setRuleVersionNumber(rulesResult.version.version);
        setCatalog(catalogResult.items.filter((item) => item.isAuthorized));
        setChoices(emptyChoices(rulesResult.version.rules));
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar as regras.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, campaignId]);

  const totals = useMemo(
    () => rules && choices ? costSummary(rules, choices) : {
      spent: 0, credits: 0, attributesSpent: 0, skillsSpent: 0,
      advantagesChosen: 0, disadvantagesChosen: 0, remaining: 0
    },
    [rules, choices]
  );
  const choicesMeetRequirements = Boolean(rules && choices
    && rules.skills.every((item) => (choices.skills[item.key] ?? 0) === 0 || unmetReasons(item, choices).length === 0)
    && [...rules.advantages, ...rules.disadvantages].every((item) =>
      (choices.advantages[item.key] ?? choices.disadvantages[item.key] ?? 0) === 0
      || unmetReasons(item, choices).length === 0));
  const isValid = Boolean(rules && choices && totals.remaining >= 0
    && totals.attributesSpent <= rules.maximumAttributePoints
    && totals.skillsSpent <= rules.maximumSkillPoints
    && totals.advantagesChosen <= rules.maximumAdvantages
    && totals.disadvantagesChosen <= rules.maximumDisadvantages
    && totals.credits <= rules.maximumDisadvantageCredits
    && choicesMeetRequirements);

  function setRank(kind: 'attributes'|'skills'|'advantages'|'disadvantages', key: string, value: number) {
    setChoices((current) => current ? { ...current, [kind]: { ...current[kind], [key]: value } } : current);
  }

  function setEquipment(catalogItemId: string, quantity: number) {
    setChoices((current) => {
      if (!current) return current;
      const equipment = current.equipment.filter((item) => item.catalogItemId !== catalogItemId);
      if (quantity > 0) equipment.push({ catalogItemId, quantity });
      return { ...current, equipment };
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!session || !choices || !rules || !campaign || !isValid) return;
    setSaving(true);
    setError('');
    try {
      const { character } = await rpgApi.createCampaignCharacterFromRules(session.access_token, campaignId, {
        name: name.trim(),
        description: description.trim() || null,
        appearance: appearance.trim() || null,
        background: background.trim() || null,
        rulesVersionId: ruleVersionId,
        choices
      });
      navigate(`/campanhas/${campaignId}/personagens/${character.id}`, { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível criar o personagem.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="notice" role="status">Carregando regras da campanha...</p>;
  if (campaign && campaign.gameSystemSlug !== 'sistema-proprio-rpg') return <CharacterFormPage />;
  if (!rules || !choices || !campaign) {
    return <section className="rpg-page"><p className="form-error" role="alert">{error || 'Não foi possível carregar as regras da campanha.'}</p><Link className="button button-secondary" to={`/campanhas/${campaignId}`}>Voltar à campanha</Link></section>;
  }

  return (
    <section className="rpg-page">
      <Link className="back-link" to={`/campanhas/${campaignId}`}>← Voltar à campanha</Link>
      <p className="eyebrow">SISTEMA PRÓPRIO — RPG · REGRAS DA CAMPANHA</p>
      <h1>Criar personagem</h1>
      <p className="page-intro">{campaign.name} · Versão de regras {ruleVersionNumber} · Configure a ficha; o backend recalcula todos os custos antes de salvar.</p>
      <div className="creation-progress" aria-label="Etapas da criação">
        {steps.map((label, index) => <button key={label} type="button" className={index === step ? 'active' : ''} onClick={() => setStep(index)}>{index + 1}. {label}</button>)}
      </div>
      <div className="point-budget-summary">
        <span>Inicial: {rules.startingPoints}</span>
        <span>Gastos: {totals.spent}</span>
        <span>Créditos: {totals.credits}</span>
        <strong>Saldo: {totals.remaining}</strong>
      </div>
      {!isValid && (
        <p className="form-error" role="alert">
          A ficha ultrapassa o orçamento ou um limite de categoria, excede os créditos por desvantagens ou possui requisitos incompatíveis.
        </p>
      )}
      <form className="rpg-form character-form" onSubmit={(event) => void submit(event)}>
        {step === 0 && <>
          <label htmlFor="own-character-name">Nome</label>
          <input id="own-character-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
          <label htmlFor="own-character-description">Conceito e personalidade</label>
          <textarea id="own-character-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} rows={3} />
          <label htmlFor="own-character-appearance">Aparência</label>
          <textarea id="own-character-appearance" value={appearance} onChange={(event) => setAppearance(event.target.value)} maxLength={5000} rows={3} />
          <label htmlFor="own-character-background">História e objetivos</label>
          <textarea id="own-character-background" value={background} onChange={(event) => setBackground(event.target.value)} maxLength={10000} rows={4} />
        </>}
        {step === 1 && <div className="own-rpg-choice-list">
          {rules.attributes.filter((item) => item.enabled).map((item) => (
            <label key={item.key} className="own-rpg-choice">
              <span><strong>{item.label}</strong><small>{item.description} · {item.costPerRank} ponto(s) por nível · {item.minimum}–{item.maximum}</small></span>
              <input type="number" min={item.minimum} max={item.maximum} step="1" value={choices.attributes[item.key] ?? item.minimum} onChange={(event) => setRank('attributes', item.key, Number(event.target.value))} />
            </label>
          ))}
        </div>}
        {step === 2 && <div className="own-rpg-choice-list">
          {rules.skills.filter((item) => item.enabled).map((item) => {
            const reasons = unmetReasons(item, choices);
            const current = choices.skills[item.key] ?? 0;
            return (
              <label key={item.key} className="own-rpg-choice">
                <span><strong>{item.label} · {item.category}</strong><small>{item.description} · {item.attributeKey} · {item.costPerRank} ponto(s) por nível · máximo {item.maximumRank}</small>
                  {reasons.length > 0 && <small className="form-hint">Indisponível: {reasons.join(' ')}</small>}
                </span>
                <input type="number" min="0" max={item.maximumRank} step="1" disabled={reasons.length > 0 && current === 0} value={current} onChange={(event) => setRank('skills', item.key, Number(event.target.value))} />
              </label>
            );
          })}
        </div>}
        {step === 3 && <div className="own-rpg-choice-list">
          {([
            ['Vantagens', rules.advantages, 'advantages'],
            ['Desvantagens', rules.disadvantages, 'disadvantages']
          ] as const).map(([title, features, kind]) => (
            <section key={kind} className="inventory-group">
              <h2>{title}</h2>
              {features.filter((item) => item.enabled).map((item) => {
                const current = choices[kind][item.key] ?? 0;
                const reasons = unmetReasons(item, choices);
                return (
                  <label key={item.key} className="own-rpg-choice">
                    <span><strong>{item.label}</strong><small>{item.description} · {kind === 'advantages' ? `${item.cost} pontos` : `crédito de ${item.credit}`} · máximo {item.maximumRank}</small>
                      {reasons.length > 0 && <small className="form-hint">Indisponível: {reasons.join(' ')}</small>}
                      {item.effects.map((effect) => <small key={`${effect.target}-${effect.key}`}>Efeito: {effect.value > 0 ? '+' : ''}{effect.value} em {effect.target} {effect.key}</small>)}
                    </span>
                    <input type="number" min="0" max={item.maximumRank} step="1" disabled={reasons.length > 0 && current === 0} value={current} onChange={(event) => setRank(kind, item.key, Number(event.target.value))} />
                  </label>
                );
              })}
            </section>
          ))}
          {totals.credits > rules.maximumDisadvantageCredits && <p className="form-error" role="alert">Limite de créditos por desvantagens excedido: {rules.maximumDisadvantageCredits}.</p>}
        </div>}
        {step === 4 && <div className="own-rpg-choice-list">
          {campaign.status !== 'preparation' && <p className="notice">A seleção de equipamentos iniciais está disponível somente durante a preparação.</p>}
          {catalog.length === 0 ? <p className="notice">O proprietário ainda não autorizou itens no catálogo desta campanha.</p> : catalog.map((item) => {
            const quantity = quantityFor(choices.equipment, item.id);
            return (
              <label key={item.id} className="own-rpg-choice">
                <span><strong>{item.name}</strong><small>{item.description || item.category} · {item.equipmentType}
                  {item.weight !== null ? ` · peso ${item.weight}` : ''}
                  {item.value !== null ? ` · valor ${item.value}` : ''}
                  {item.maxInitialQuantity !== null ? ` · limite ${item.maxInitialQuantity}` : ''}
                </small></span>
                <input type="number" min="0" max={item.maxInitialQuantity ?? 100000} step="1" disabled={campaign.status !== 'preparation'} value={quantity} onChange={(event) => setEquipment(item.id, Number(event.target.value))} />
              </label>
            );
          })}
        </div>}
        {step === 5 && <section className="inventory-group">
          <h2>Resumo do personagem</h2>
          <p><strong>{name || 'Sem nome'}</strong></p>
          {background && <p>{background}</p>}
          <h3>Atributos</h3>
          <p>{rules.attributes.filter((item) => item.enabled).map((item) => `${item.label}: ${choices.attributes[item.key] ?? item.minimum}`).join(' · ')}</p>
          <h3>Perícias</h3>
          <p>{rules.skills.filter((item) => (choices.skills[item.key] ?? 0) > 0).map((item) => `${item.label} ${choices.skills[item.key]}`).join(' · ') || 'Nenhuma comprada'}</p>
          <h3>Vantagens e desvantagens</h3>
          <p>{[...rules.advantages, ...rules.disadvantages].filter((item) => (choices[item.key in choices.advantages ? 'advantages' : 'disadvantages'][item.key] ?? 0) > 0).map((item) => item.label).join(' · ') || 'Nenhuma escolhida'}</p>
          <h3>Equipamentos</h3>
          <p>{choices.equipment.map((item) => `${catalog.find((entry) => entry.id === item.catalogItemId)?.name ?? 'Item'} × ${item.quantity}`).join(' · ') || 'Nenhum item selecionado'}</p>
          <p><strong>Saldo final: {totals.remaining}</strong></p>
        </section>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="button button-secondary" disabled={step === 0} onClick={() => setStep((current) => Math.max(0, current - 1))}>Voltar</button>
          {step < steps.length - 1 ? (
            <button type="button" className="button button-primary" disabled={step === 0 && !name.trim()} onClick={() => setStep((current) => Math.min(steps.length - 1, current + 1))}>Próxima etapa</button>
          ) : (
            <button type="submit" className="button button-primary" disabled={saving || !isValid || !name.trim()}>{saving ? 'Criando ficha...' : 'Confirmar personagem'}</button>
          )}
        </div>
      </form>
    </section>
  );
}

export function CampaignCharacterEditPage() {
  const { campaignId = '', campaignCharacterId = '' } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const [character, setCharacter] = useState<CampaignCharacter | null>(null);
  const [rules, setRules] = useState<OwnRpgRules | null>(null);
  const [ruleVersionId, setRuleVersionId] = useState('');
  const [ruleVersionNumber, setRuleVersionNumber] = useState(0);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [appearance, setAppearance] = useState('');
  const [background, setBackground] = useState('');
  const [race, setRace] = useState('');
  const [characterClass, setCharacterClass] = useState('');
  const [level, setLevel] = useState('');
  const [currentHp, setCurrentHp] = useState('');
  const [maximumHp, setMaximumHp] = useState('');
  const [defense, setDefense] = useState('');
  const [experience, setExperience] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<CampaignCharacterStatus>('active');
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!session) return;
    void rpgApi.getCampaignCharacter(session.access_token, campaignId, campaignCharacterId)
      .then(async ({ character: loadedCharacter }) => {
        const attrs = isRecord(loadedCharacter.attributes) ? loadedCharacter.attributes : {};
        const engine = isRecord(attrs.engine) ? attrs.engine : {};
        const versionId = typeof engine.campaignRuleVersionId === 'string'
          ? engine.campaignRuleVersionId
          : null;
        const result = versionId
          ? await rpgApi.getCampaignRuleVersion(session.access_token, campaignId, versionId)
          : await rpgApi.getCampaignRules(session.access_token, campaignId);
        if (!active) return;
        const profile = isRecord(engine.characterProfile) ? engine.characterProfile : {};
        setCharacter(loadedCharacter);
        setRules(result.version.rules);
        setRuleVersionId(result.version.id);
        setRuleVersionNumber(result.version.version);
        setChoices(choicesFromCharacter(result.version.rules, loadedCharacter));
        setName(loadedCharacter.name);
        setDescription(typeof profile.description === 'string' ? profile.description : '');
        setAppearance(typeof profile.appearance === 'string' ? profile.appearance : '');
        setBackground(typeof profile.background === 'string' ? profile.background : '');
        setRace(loadedCharacter.race ?? '');
        setCharacterClass(loadedCharacter.characterClass ?? '');
        setLevel(loadedCharacter.level?.toString() ?? '');
        setCurrentHp(loadedCharacter.currentHp?.toString() ?? '');
        setMaximumHp(loadedCharacter.maximumHp?.toString() ?? '');
        setDefense(loadedCharacter.defense?.toString() ?? '');
        setExperience(loadedCharacter.experience?.toString() ?? '');
        setNotes(loadedCharacter.notes ?? '');
        setStatus(loadedCharacter.status);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar a ficha e sua versão de regras.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [session, campaignId, campaignCharacterId]);

  const totals = useMemo(
    () => rules && choices ? costSummary(rules, choices) : {
      spent: 0, credits: 0, attributesSpent: 0, skillsSpent: 0,
      advantagesChosen: 0, disadvantagesChosen: 0, remaining: 0
    },
    [rules, choices]
  );
  const choicesMeetRequirements = Boolean(rules && choices
    && rules.skills.every((item) => (choices.skills[item.key] ?? 0) === 0 || unmetReasons(item, choices).length === 0)
    && [...rules.advantages, ...rules.disadvantages].every((item) =>
      (choices.advantages[item.key] ?? choices.disadvantages[item.key] ?? 0) === 0
      || unmetReasons(item, choices).length === 0));
  const isValid = Boolean(rules && choices && totals.remaining >= 0
    && totals.attributesSpent <= rules.maximumAttributePoints
    && totals.skillsSpent <= rules.maximumSkillPoints
    && totals.advantagesChosen <= rules.maximumAdvantages
    && totals.disadvantagesChosen <= rules.maximumDisadvantages
    && totals.credits <= rules.maximumDisadvantageCredits
    && choicesMeetRequirements);

  function setRank(kind: 'attributes'|'skills'|'advantages'|'disadvantages', key: string, value: number) {
    setChoices((current) => current ? { ...current, [kind]: { ...current[kind], [key]: value } } : current);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!session || !character || !rules || !choices || !isValid) return;
    setSaving(true);
    setError('');
    try {
      const currentAttributes = isRecord(character.attributes) ? character.attributes : {};
      const currentEngine = isRecord(currentAttributes.engine) ? currentAttributes.engine : {};
      const { points: _untrustedPoints, campaignRuleVersionId: _untrustedVersion, ...otherEngineData } = currentEngine;
      const attributes = {
        ...currentAttributes,
        engine: {
          ...otherEngineData,
          schemaVersion: 1,
          profile: 'own-rpg-v1',
          campaignRuleVersionId: ruleVersionId,
          stats: choices.attributes,
          skills: choices.skills,
          advantages: choices.advantages,
          disadvantages: choices.disadvantages,
          labels: {
            attributes: Object.fromEntries(rules.attributes.map((item) => [item.key, item.label])),
            skills: Object.fromEntries(rules.skills.map((item) => [item.key, item.label])),
            advantages: Object.fromEntries(rules.advantages.map((item) => [item.key, item.label])),
            disadvantages: Object.fromEntries(rules.disadvantages.map((item) => [item.key, item.label]))
          },
          characterProfile: {
            description: description.trim() || null,
            appearance: appearance.trim() || null,
            background: background.trim() || null
          }
        }
      };
      await rpgApi.updateCampaignCharacter(session.access_token, campaignId, character.id, {
        name: name.trim(),
        race: race.trim() || null,
        characterClass: characterClass.trim() || null,
        level: optionalInteger(level),
        attributes,
        currentHp: optionalInteger(currentHp),
        maximumHp: optionalInteger(maximumHp),
        defense: optionalInteger(defense),
        experience: optionalInteger(experience),
        notes: notes.trim() || null,
        status
      });
      navigate(`/campanhas/${campaignId}/personagens/${character.id}`, { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Não foi possível salvar a ficha.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <p className="notice" role="status">Carregando ficha e regras da versão utilizada...</p>;
  if (!character || !rules || !choices) {
    return <section className="rpg-page"><p className="form-error" role="alert">{error || 'Não foi possível carregar a ficha.'}</p><Link className="button button-secondary" to={`/campanhas/${campaignId}`}>Voltar à campanha</Link></section>;
  }

  const editSteps = [steps[0], steps[1], steps[2], steps[3], steps[5]];
  const finalStep = editSteps.length - 1;
  return (
    <section className="rpg-page">
      <Link className="back-link" to={`/campanhas/${campaignId}/personagens/${character.id}`}>← Voltar à ficha</Link>
      <p className="eyebrow">SISTEMA PRÓPRIO — RPG · VERSÃO FIXADA</p>
      <h1>Editar personagem</h1>
      <p className="page-intro">Regras da versão {ruleVersionNumber}. O saldo é recalculado no backend ao salvar; esta edição não troca a versão da ficha.</p>
      <div className="creation-progress" aria-label="Etapas da edição">
        {editSteps.map((label, index) => <button key={label} type="button" className={index === step ? 'active' : ''} onClick={() => setStep(index)}>{index + 1}. {label}</button>)}
      </div>
      <div className="point-budget-summary">
        <span>Inicial: {rules.startingPoints}</span>
        <span>Gastos: {totals.spent}</span>
        <span>Créditos: {totals.credits}</span>
        <strong>Saldo atualizado: {totals.remaining}</strong>
      </div>
      {!isValid && <p className="form-error" role="alert">A ficha ultrapassa o orçamento ou viola os limites, requisitos ou incompatibilidades desta versão.</p>}
      <form className="rpg-form character-form" onSubmit={(event) => void submit(event)}>
        {step === 0 && <>
          <label htmlFor="edit-own-name">Nome</label>
          <input id="edit-own-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
          <label htmlFor="edit-own-description">Conceito e personalidade</label>
          <textarea id="edit-own-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} rows={3} />
          <label htmlFor="edit-own-appearance">Aparência</label>
          <textarea id="edit-own-appearance" value={appearance} onChange={(event) => setAppearance(event.target.value)} maxLength={5000} rows={3} />
          <label htmlFor="edit-own-background">História e objetivos</label>
          <textarea id="edit-own-background" value={background} onChange={(event) => setBackground(event.target.value)} maxLength={10000} rows={4} />
        </>}
        {step === 1 && <div className="own-rpg-choice-list">
          {rules.attributes.filter((item) => item.enabled).map((item) => (
            <label key={item.key} className="own-rpg-choice">
              <span><strong>{item.label}</strong><small>{item.description} · {item.costPerRank} ponto(s) por nível · {item.minimum}–{item.maximum}</small></span>
              <input type="number" min={item.minimum} max={item.maximum} step="1" value={choices.attributes[item.key] ?? item.minimum} onChange={(event) => setRank('attributes', item.key, Number(event.target.value))} />
            </label>
          ))}
        </div>}
        {step === 2 && <div className="own-rpg-choice-list">
          {rules.skills.filter((item) => item.enabled).map((item) => {
            const reasons = unmetReasons(item, choices);
            const current = choices.skills[item.key] ?? 0;
            return (
              <label key={item.key} className="own-rpg-choice">
                <span><strong>{item.label} · {item.category}</strong><small>{item.description} · {item.attributeKey} · {item.costPerRank} ponto(s) por nível · máximo {item.maximumRank}</small>
                  {reasons.length > 0 && <small className="form-hint">Indisponível: {reasons.join(' ')}</small>}
                </span>
                <input type="number" min="0" max={item.maximumRank} step="1" disabled={reasons.length > 0 && current === 0} value={current} onChange={(event) => setRank('skills', item.key, Number(event.target.value))} />
              </label>
            );
          })}
        </div>}
        {step === 3 && <div className="own-rpg-choice-list">
          {([
            ['Vantagens', rules.advantages, 'advantages'],
            ['Desvantagens', rules.disadvantages, 'disadvantages']
          ] as const).map(([title, features, kind]) => (
            <section key={kind} className="inventory-group">
              <h2>{title}</h2>
              {features.filter((item) => item.enabled).map((item) => {
                const current = choices[kind][item.key] ?? 0;
                const reasons = unmetReasons(item, choices);
                return (
                  <label key={item.key} className="own-rpg-choice">
                    <span><strong>{item.label}</strong><small>{item.description} · {kind === 'advantages' ? `${item.cost} pontos` : `crédito de ${item.credit}`} · máximo ${item.maximumRank}</small>
                      {reasons.length > 0 && <small className="form-hint">Indisponível: {reasons.join(' ')}</small>}
                    </span>
                    <input type="number" min="0" max={item.maximumRank} step="1" disabled={reasons.length > 0 && current === 0} value={current} onChange={(event) => setRank(kind, item.key, Number(event.target.value))} />
                  </label>
                );
              })}
            </section>
          ))}
        </div>}
        {step === 4 && <>
          <section className="inventory-group">
            <h2>Resumo do personagem</h2>
            <p><strong>{name || 'Sem nome'}</strong></p>
            <h3>Atributos</h3>
            <p>{rules.attributes.filter((item) => item.enabled).map((item) => `${item.label}: ${choices.attributes[item.key] ?? item.minimum}`).join(' · ')}</p>
            <h3>Perícias</h3>
            <p>{rules.skills.filter((item) => (choices.skills[item.key] ?? 0) > 0).map((item) => `${item.label} ${choices.skills[item.key]}`).join(' · ') || 'Nenhuma comprada'}</p>
            <h3>Vantagens e desvantagens</h3>
            <p>{[...rules.advantages, ...rules.disadvantages].filter((item) =>
              (choices[item.key in choices.advantages ? 'advantages' : 'disadvantages'][item.key] ?? 0) > 0
            ).map((item) => item.label).join(' · ') || 'Nenhuma escolhida'}</p>
            <h3>Saldo recalculado</h3>
            <p>{totals.remaining} pontos</p>
          </section>
          <div className="form-columns">
            <div><label htmlFor="edit-own-race">Raça / origem</label><input id="edit-own-race" value={race} onChange={(event) => setRace(event.target.value)} maxLength={100} /></div>
            <div><label htmlFor="edit-own-class">Classe / ocupação</label><input id="edit-own-class" value={characterClass} onChange={(event) => setCharacterClass(event.target.value)} maxLength={100} /></div>
          </div>
          <div className="form-columns">
            <div><label htmlFor="edit-own-level">Nível</label><input id="edit-own-level" type="number" step="1" value={level} onChange={(event) => setLevel(event.target.value)} /></div>
            <div><label htmlFor="edit-own-status">Status</label><select id="edit-own-status" value={status} onChange={(event) => setStatus(event.target.value as CampaignCharacterStatus)}><option value="active">Ativo</option><option value="inactive">Inativo</option><option value="retired">Afastado</option></select></div>
          </div>
          <div className="form-columns">
            <div><label htmlFor="edit-own-current-hp">Vida atual</label><input id="edit-own-current-hp" type="number" step="1" value={currentHp} onChange={(event) => setCurrentHp(event.target.value)} /></div>
            <div><label htmlFor="edit-own-maximum-hp">Vida máxima</label><input id="edit-own-maximum-hp" type="number" step="1" value={maximumHp} onChange={(event) => setMaximumHp(event.target.value)} /></div>
          </div>
          <div className="form-columns">
            <div><label htmlFor="edit-own-defense">Defesa</label><input id="edit-own-defense" type="number" step="1" value={defense} onChange={(event) => setDefense(event.target.value)} /></div>
            <div><label htmlFor="edit-own-experience">Experiência</label><input id="edit-own-experience" type="number" step="1" value={experience} onChange={(event) => setExperience(event.target.value)} /></div>
          </div>
          <label htmlFor="edit-own-notes">Descrição e observações da campanha</label>
          <textarea id="edit-own-notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={10000} rows={4} />
        </>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-actions">
          <Link className="button button-secondary" to={`/campanhas/${campaignId}/personagens/${character.id}`}>Cancelar</Link>
          <button type="button" className="button button-secondary" disabled={step === 0} onClick={() => setStep((current) => Math.max(0, current - 1))}>Voltar</button>
          {step < finalStep
            ? <button type="button" className="button button-primary" disabled={step === 0 && !name.trim()} onClick={() => setStep((current) => Math.min(finalStep, current + 1))}>Próxima etapa</button>
            : <button type="submit" className="button button-primary" disabled={saving || !isValid || !name.trim()}>{saving ? 'Salvando ficha...' : 'Salvar alterações'}</button>}
        </div>
      </form>
    </section>
  );
}

export function CampaignCharacterCreationRoute() {
  const { campaignId = '', campaignCharacterId } = useParams();
  const { session } = useAuth();
  const [custom, setCustom] = useState<boolean | null>(null);
  const [loadError, setLoadError] = useState('');
  useEffect(() => {
    let active = true;
    if (!session) return;
    void rpgApi.getCampaign(session.access_token, campaignId)
      .then(({ campaign }) => {
        if (active) setCustom(campaign.gameSystemSlug === 'sistema-proprio-rpg');
      })
      .catch((reason: unknown) => {
        if (active) setLoadError(reason instanceof Error ? reason.message : 'Campanha indisponível.');
      });
    return () => { active = false; };
  }, [session, campaignId]);
  if (custom === null) return <p className={loadError ? 'form-error' : 'notice'} role={loadError ? 'alert' : 'status'}>{loadError || 'Carregando campanha...'}</p>;
  if (!custom) return <CharacterFormPage />;
  return campaignCharacterId
    ? <CampaignCharacterEditPage />
    : <CampaignCharacterCreationPage />;
}
