import type { PlanTier } from '@prisma/client';
import { TRIAL_PLAN } from './plan-catalog';

// Subscription dates use Lima time (UTC−05:00). UTC accessors keep this independent of the host.
const LIMA_OFFSET_MS = -5 * 60 * 60 * 1000;

export function addPlanMonths(start: Date, months: number): Date {
  const target = new Date(start.getTime() + LIMA_OFFSET_MS);
  const day = target.getUTCDate();
  target.setUTCMonth(target.getUTCMonth() + months, 1);

  const monthEnd = new Date(target);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(day, monthEnd.getUTCDate()));
  return new Date(target.getTime() - LIMA_OFFSET_MS);
}

export function planPeriodStart(
  tenant: { planTier: PlanTier; planTrial: boolean; planExpiresAt: Date | null },
  planTier: PlanTier,
  now: Date,
): Date {
  const currentPlan = tenant.planTrial ? TRIAL_PLAN : tenant.planTier;
  const end = tenant.planExpiresAt;
  return currentPlan === planTier && end && end > now ? end : now;
}
