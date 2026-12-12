import type { CampaignCharacterStatus } from '../lib/api';

const labels: Record<CampaignCharacterStatus, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
  retired: 'Afastado'
};

export function CampaignCharacterStatusBadge({ status }: { status: CampaignCharacterStatus }) {
  return <span className={`status-badge character-status-${status}`}>{labels[status]}</span>;
}
