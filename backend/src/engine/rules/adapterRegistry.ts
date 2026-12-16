import { Dnd5e2014Adapter, dnd5e2014VersionKey } from './dnd5e2014Adapter.js';
import { Tormenta20Jda2022Adapter, tormenta20Jda2022VersionKey } from './tormenta20Jda2022Adapter.js';
import { OwnRpgAdapter } from './ownRpgAdapter.js';
import { ownRpgRulesetVersionKey, ownRpgSystemSlug } from './ownRpgRules.js';
import type { RulesAdapter } from '../types.js';

export interface CampaignRulesetContext {
  gameSystemId: string;
  gameSystemSlug: string;
  rulesetVersionId: string;
  versionKey: string;
  systemData: Readonly<Record<string, unknown>>;
}

export function resolveRulesAdapter(context: CampaignRulesetContext): RulesAdapter | null {
  if (context.gameSystemSlug === ownRpgSystemSlug && context.versionKey === ownRpgRulesetVersionKey) {
    return new OwnRpgAdapter(context.gameSystemId, context.rulesetVersionId, context.systemData);
  }
  if (context.gameSystemSlug === 'dnd-5e' && context.versionKey === dnd5e2014VersionKey) {
    return new Dnd5e2014Adapter(context.gameSystemId, context.rulesetVersionId);
  }
  if (context.gameSystemSlug === 'tormenta-20' && context.versionKey === tormenta20Jda2022VersionKey) {
    const engine = context.systemData.engine;
    if (typeof engine !== 'object' || engine === null
      || (engine as Record<string, unknown>).profile !== 'tormenta20-jda-2022'
      || (engine as Record<string, unknown>).checkFormula !== 'd20+attribute+trainingBonusIfTrained') {
      return null;
    }
    return new Tormenta20Jda2022Adapter(
      context.gameSystemId,
      context.rulesetVersionId,
      context.systemData
    );
  }
  return null;
}
