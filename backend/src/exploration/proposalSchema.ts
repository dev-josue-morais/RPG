import { z } from 'zod';

const nameSchema = z.string().trim().min(1).max(120);
const descriptionSchema = z.string().trim().min(1).max(3000);
const travelNotesSchema = z.string().trim().max(2000).nullable();

const regionReferenceSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('known'),
    name: nameSchema
  }).strict(),
  z.object({
    kind: z.literal('new'),
    name: nameSchema,
    description: descriptionSchema
  }).strict()
]);

const pointOfInterestSchema = z.object({
  name: nameSchema,
  description: descriptionSchema
}).strict();

const pathSchema = z.object({
  fromZoneName: nameSchema,
  name: nameSchema,
  connectionType: nameSchema,
  travelNotes: travelNotesSchema
}).strict();

const discoverySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('region'),
    name: nameSchema,
    description: descriptionSchema
  }).strict(),
  z.object({
    kind: z.literal('zone'),
    region: regionReferenceSchema,
    name: nameSchema,
    description: descriptionSchema,
    zoneType: nameSchema,
    pointsOfInterest: z.array(pointOfInterestSchema).max(8),
    path: pathSchema.optional()
  }).strict(),
  z.object({
    kind: z.literal('place'),
    zoneName: nameSchema,
    name: nameSchema,
    description: descriptionSchema
  }).strict(),
  z.object({
    kind: z.literal('connection'),
    fromZoneName: nameSchema,
    toZoneName: nameSchema,
    name: nameSchema,
    connectionType: nameSchema,
    travelNotes: travelNotesSchema
  }).strict(),
  z.object({
    kind: z.literal('travel'),
    fromZoneName: nameSchema,
    toZoneName: nameSchema,
    connectionName: nameSchema
  }).strict()
]);

export const explorationProposalSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('clarification_required'),
    question: z.string().trim().min(1).max(1000)
  }).strict(),
  z.object({
    status: z.literal('proposal'),
    discovery: discoverySchema
  }).strict()
]);

export type ExplorationProposal = z.infer<typeof explorationProposalSchema>;
export type ExplorationDiscovery = z.infer<typeof discoverySchema>;

export function parseExplorationProposal(value: unknown): ExplorationProposal {
  return explorationProposalSchema.parse(value);
}
