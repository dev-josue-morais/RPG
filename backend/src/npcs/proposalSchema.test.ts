import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ZodError } from 'zod';
import { parseNpcDraft, parseNpcProposal } from './proposalSchema.js';

const validDraft = {
  name: 'Saira',
  category: 'merchant',
  description: 'Uma comerciante cautelosa.',
  narrativeTraits: ['Observadora'],
  mechanics: { barterStyle: 'prefers favors', alert: true },
  motivations: [{ title: 'Find the caravan', description: 'Discover what happened to the missing traders.' }]
};

describe('NPC proposal schema', () => {
  it('accepts a narrative proposal with system-neutral configurable fields', () => {
    assert.deepEqual(parseNpcProposal({ npc: validDraft }), validDraft);
  });

  it('rejects model-supplied identifiers, permissions, locations, and state fields', () => {
    assert.throws(() => parseNpcProposal({
      npc: { ...validDraft, id: '55000000-0000-4000-8000-000000000001' }
    }), ZodError);
    assert.throws(() => parseNpcDraft({
      ...validDraft,
      mechanics: { ...validDraft.mechanics, campaignId: '55000000-0000-4000-8000-000000000001' }
    }), ZodError);
    assert.throws(() => parseNpcDraft({
      ...validDraft,
      mechanics: { ...validDraft.mechanics, currentState: { hp: 4 } }
    }), ZodError);
  });

  it('rejects combat formulas, malformed fields, and non-proposal output', () => {
    assert.throws(() => parseNpcDraft({
      ...validDraft,
      mechanics: { attack: '1d20+5' }
    }), ZodError);
    assert.throws(() => parseNpcDraft({ ...validDraft, extra: true }), ZodError);
    assert.throws(() => parseNpcProposal({ ...validDraft, status: 'approved' }), ZodError);
  });
});
