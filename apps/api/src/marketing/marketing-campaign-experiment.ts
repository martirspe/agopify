import { createHash } from 'node:crypto';
import type { MarketingCampaign } from '@prisma/client';

export function campaignExperimentGroup(
  tenantId: string,
  campaignId: string,
  recipientKey: string,
  controlPercent: number,
) {
  const hash = createHash('sha256')
    .update(JSON.stringify([tenantId, campaignId, recipientKey]))
    .digest()
    .readUInt32BE();
  const bucket = (100 * hash) / 2 ** 32;
  if (bucket < controlPercent) return 'CONTROL';
  return bucket < controlPercent + (100 - controlPercent) / 2 ? 'A' : 'B';
}

export function previewCampaignExperiment(
  tenantId: string,
  campaignId: string,
  recipients: readonly string[],
  controlPercent: number,
) {
  const counts = { A: 0, B: 0, CONTROL: 0 };
  const uniqueRecipients = new Set(recipients);
  for (const recipient of uniqueRecipients) {
    counts[
      campaignExperimentGroup(tenantId, campaignId, recipient, controlPercent)
    ]++;
  }
  return { controlPercent, sampleSize: uniqueRecipients.size, counts };
}

export function campaignExperimentSnapshot(
  campaign: Pick<
    MarketingCampaign,
    | 'id'
    | 'tenantId'
    | 'objective'
    | 'templateId'
    | 'experimentTemplateId'
    | 'experimentControlPercent'
    | 'experimentDurationDays'
    | 'experimentPrimaryMetric'
    | 'experimentSecondaryMetric'
  >,
  recipients: readonly string[],
  startsAt: Date | null,
) {
  const {
    experimentTemplateId,
    experimentControlPercent,
    experimentDurationDays,
    experimentPrimaryMetric,
  } = campaign;
  if (
    !experimentTemplateId ||
    experimentControlPercent === null ||
    experimentDurationDays === null ||
    !experimentPrimaryMetric
  )
    return null;
  return {
    objective: campaign.objective,
    templateIdA: campaign.templateId,
    templateIdB: experimentTemplateId,
    ...previewCampaignExperiment(
      campaign.tenantId,
      campaign.id,
      recipients,
      experimentControlPercent,
    ),
    measurement: {
      durationDays: experimentDurationDays,
      startsAt: startsAt?.toISOString() ?? null,
      endsAt: startsAt
        ? new Date(
            startsAt.getTime() + experimentDurationDays * 86_400_000,
          ).toISOString()
        : null,
      primaryMetric: experimentPrimaryMetric,
      secondaryMetric: campaign.experimentSecondaryMetric,
      observed: null,
      evidenceStatus: 'NO_VERIFIED_EXPOSURES' as const,
    },
  };
}
