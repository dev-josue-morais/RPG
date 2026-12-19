import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ZodError } from 'zod';
import { parseExplorationProposal } from './proposalSchema.js';

describe('exploration proposal schema', () => {
  it('accepts a clarification instead of inventing a destination', () => {
    assert.deepEqual(
      parseExplorationProposal({
        status: 'clarification_required',
        question: 'Você quer seguir o rio para norte ou para sul?'
      }),
      {
        status: 'clarification_required',
        question: 'Você quer seguir o rio para norte ou para sul?'
      }
    );
  });

  it('accepts a proposed region, zone, points of interest, and discovered path', () => {
    const proposal = parseExplorationProposal({
      status: 'proposal',
      discovery: {
        kind: 'zone',
        region: {
          kind: 'new',
          name: 'Floresta das Sombras',
          description: 'Uma floresta densa atravessada por um rio.'
        },
        name: 'Clareira do Rio',
        description: 'Uma clareira úmida junto à margem.',
        zoneType: 'clareira',
        pointsOfInterest: [
          { name: 'Ruínas antigas', description: 'Pedras cobertas de musgo.' },
          { name: 'Acampamento abandonado', description: 'Uma fogueira apagada.' }
        ],
        path: {
          fromZoneName: 'Vila do Vale',
          name: 'Trilha do Rio',
          connectionType: 'trilha',
          travelNotes: 'A trilha acompanha a margem.'
        }
      }
    });

    assert.equal(proposal.status, 'proposal');
    if (proposal.status !== 'proposal' || proposal.discovery.kind !== 'zone') {
      assert.fail('Expected a zone discovery.');
    }
    assert.equal(proposal.discovery.pointsOfInterest.length, 2);
    assert.equal(proposal.discovery.path?.fromZoneName, 'Vila do Vale');
  });

  it('rejects identifiers and state changes supplied by the model', () => {
    assert.throws(() => parseExplorationProposal({
      status: 'proposal',
      discovery: {
        kind: 'place',
        zoneName: 'Vila do Vale',
        name: 'Taverna',
        description: 'Uma taverna movimentada.',
        zoneId: '51000000-0000-4000-8000-000000000001',
        currentPosition: '51000000-0000-4000-8000-000000000002'
      }
    }), ZodError);
  });

  it('rejects proposals with empty names, missing descriptions, or excessive points of interest', () => {
    assert.throws(() => parseExplorationProposal({
      status: 'proposal',
      discovery: {
        kind: 'region',
        name: '   ',
        description: 'Descrição.'
      }
    }), ZodError);

    assert.throws(() => parseExplorationProposal({
      status: 'proposal',
      discovery: {
        kind: 'zone',
        region: { kind: 'known', name: 'Floresta' },
        name: 'Clareira',
        description: '',
        zoneType: 'clareira',
        pointsOfInterest: []
      }
    }), ZodError);

    assert.throws(() => parseExplorationProposal({
      status: 'proposal',
      discovery: {
        kind: 'zone',
        region: { kind: 'known', name: 'Floresta' },
        name: 'Clareira',
        description: 'Descrição.',
        zoneType: 'clareira',
        pointsOfInterest: Array.from({ length: 9 }, (_, index) => ({
          name: `Local ${index + 1}`,
          description: 'Descrição.'
        }))
      }
    }), ZodError);
  });

  it('rejects unknown operation kinds and extra private or mechanical fields', () => {
    assert.throws(() => parseExplorationProposal({
      status: 'proposal',
      discovery: {
        kind: 'move_character',
        characterId: '51000000-0000-4000-8000-000000000001',
        zoneId: '51000000-0000-4000-8000-000000000002'
      }
    }), ZodError);
  });

  it('accepts travel only by a named, known path between zones', () => {
    assert.deepEqual(
      parseExplorationProposal({
        status: 'proposal',
        discovery: {
          kind: 'travel',
          fromZoneName: 'Vila do Vale',
          toZoneName: 'Clareira do Rio',
          connectionName: 'Trilha do Rio'
        }
      }),
      {
        status: 'proposal',
        discovery: {
          kind: 'travel',
          fromZoneName: 'Vila do Vale',
          toZoneName: 'Clareira do Rio',
          connectionName: 'Trilha do Rio'
        }
      }
    );
    assert.throws(() => parseExplorationProposal({
      status: 'proposal',
      discovery: {
        kind: 'travel',
        fromZoneName: 'Vila do Vale',
        toZoneName: 'Clareira do Rio'
      }
    }), ZodError);
  });
});
