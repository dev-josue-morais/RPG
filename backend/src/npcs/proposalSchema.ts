import { z } from 'zod';

const textSchema = (maximum: number) => z.string().trim().min(1).max(maximum);
const scalarSchema = z.union([z.string().max(500), z.number().finite(), z.boolean(), z.null()]);
const reservedMechanicKeys = new Set([
  'id', 'npcid', 'characterid', 'entityid', 'campaignid', 'ownerid', 'permissions',
  'visibility', 'status', 'state', 'currentstate', 'location', 'position', 'regionid',
  'zoneid', 'placeid', 'hp', 'currenthp', 'maximumhp', 'maxhp', 'hitpoints',
  'currenthitpoints', 'maximumhitpoints', 'attack', 'attackpower', 'defense',
  'damage', 'initiative', 'initiativescore', 'conditions', 'health'
]);

export const npcDraftSchema = z.object({
  name: textSchema(120),
  category: z.string().trim().min(1).max(60).regex(/^[a-zA-Z0-9 _-]+$/),
  description: z.string().trim().max(3000),
  narrativeTraits: z.array(textSchema(300)).max(20),
  mechanics: z.record(z.string().regex(/^[a-zA-Z0-9_.-]{1,60}$/), scalarSchema)
    .refine((value) => Object.keys(value).length <= 40, 'Há muitos campos mecânicos.')
    .refine(
      (value) => Object.keys(value).every((key) => !reservedMechanicKeys.has(key.toLocaleLowerCase())),
      'Os campos mecânicos não podem definir IDs, estado, permissões ou atributos de combate.'
    ),
  motivations: z.array(z.object({
    title: textSchema(120),
    description: textSchema(1000)
  }).strict()).max(20)
}).strict();

export const npcProposalSchema = z.object({
  npc: npcDraftSchema
}).strict();

export const npcTemplateScopeSchema = z.enum(['private', 'campaign', 'public']);

export const npcProposalResponseSchema = npcProposalSchema;

export type ParsedNpcDraft = z.infer<typeof npcDraftSchema>;

export function parseNpcDraft(value: unknown): ParsedNpcDraft {
  return npcDraftSchema.parse(value);
}

export function parseNpcProposal(value: unknown): ParsedNpcDraft {
  return npcProposalSchema.parse(value).npc;
}
