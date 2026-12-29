import { createHash } from 'node:crypto';

export function previewCampaignExperiment(
  tenantId: string,
  campaignId: string,
  recipients: readonly string[],
  controlPercent: number,
) {
  const counts = { A: 0, B: 0, CONTROL: 0 };
  const uniqueRecipients = new Set(recipients);
  const aThreshold = controlPercent + (100 - controlPercent) / 2;
  for (const recipient of uniqueRecipients) {
    const hash = createHash('sha256')
      .update(JSON.stringify([tenantId, campaignId, recipient]))
      .digest()
      .readUInt32BE();
    const bucket = (100 * hash) / 2 ** 32;
    const group =
      bucket < controlPercent ? 'CONTROL' : bucket < aThreshold ? 'A' : 'B';
    counts[group]++;
  }
  return { controlPercent, sampleSize: uniqueRecipients.size, counts };
}
