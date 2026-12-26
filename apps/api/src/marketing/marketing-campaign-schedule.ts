import type { MarketingCampaignRecurrence } from '@prisma/client';

export type DailyHours = { start: string; end: string };

export interface CampaignScheduleInput {
  window?: DailyHours | null;
  quietHours?: DailyHours | null;
  recurrence?: MarketingCampaignRecurrence | null;
  remainingOccurrences?: number | null;
  localDateTime: string;
  timeZone: string;
}

export function resolveCampaignSchedule({
  localDateTime,
  timeZone,
}: CampaignScheduleInput) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u.test(localDateTime)) {
    return { issue: 'SCHEDULE_DATE_INVALID' } as const;
  }
  const nominal = new Date(localDateTime + ':00.000Z');
  if (
    !Number.isFinite(nominal.getTime()) ||
    nominal.toISOString().slice(0, 16) !== localDateTime
  ) {
    return { issue: 'SCHEDULE_DATE_INVALID' } as const;
  }
  if (!/^[a-z][a-z0-9_+-]*(?:\/[a-z0-9_+-]+)*$/iu.test(timeZone)) {
    return { issue: 'SCHEDULE_ZONE_INVALID' } as const;
  }

  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      calendar: 'iso8601',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return { issue: 'SCHEDULE_ZONE_INVALID' } as const;
  }

  function localAsUtc(instant: number) {
    const parts = new Map(
      formatter.formatToParts(instant).map(({ type, value }) => [type, value]),
    );
    const date = [
      parts.get('year')?.padStart(4, '0'),
      parts.get('month'),
      parts.get('day'),
    ].join('-');
    const time = [
      parts.get('hour'),
      parts.get('minute'),
      parts.get('second'),
    ].join(':');
    return Date.parse(date + 'T' + time + 'Z');
  }

  const time = nominal.getTime();
  const dayMs = 86_400_000;
  // Sample offsets on both sides of the local day, then round-trip each candidate.
  const probes = [time - dayMs, time, time + dayMs];
  const offsets = new Set(probes.map((probe) => localAsUtc(probe) - probe));
  const matches = [...offsets]
    .map((offset) => time - offset)
    .filter(
      (candidate) =>
        Number.isFinite(candidate) && localAsUtc(candidate) === time,
    );
  if (matches.length === 0)
    return { issue: 'SCHEDULE_TIME_NONEXISTENT' } as const;
  if (matches.length > 1) return { issue: 'SCHEDULE_TIME_AMBIGUOUS' } as const;
  return { scheduledAt: new Date(matches[0]) } as const;
}

function containsTime({ start, end }: DailyHours, time: string) {
  return start < end
    ? time >= start && time < end
    : time >= start || time < end;
}

export function scheduleHoursIssue(
  schedule: CampaignScheduleInput,
  instant?: Date,
) {
  const { window, quietHours, timeZone } = schedule;
  if (!window && !quietHours) return null;
  const time = instant
    ? new Intl.DateTimeFormat('en-GB', {
        timeZone,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(instant)
    : schedule.localDateTime.slice(11, 16);
  if (quietHours && containsTime(quietHours, time))
    return 'SCHEDULE_QUIET_HOURS';
  if (window && !containsTime(window, time)) return 'SCHEDULE_OUTSIDE_WINDOW';
  return null;
}

export function nextOccurrence(schedule: CampaignScheduleInput, now: Date) {
  const { recurrence, remainingOccurrences, localDateTime, timeZone } =
    schedule;
  if (!recurrence || !remainingOccurrences || remainingOccurrences <= 1)
    return null;
  // Calendar arithmetic on the local clock, resolving the zone anew for each date.
  const nominal = new Date(localDateTime + ':00Z');
  const day = nominal.getUTCDate();
  for (let offset = 1; offset < remainingOccurrences; offset++) {
    const candidate = new Date(nominal);
    if (recurrence === 'MONTHLY') {
      candidate.setUTCMonth(nominal.getUTCMonth() + offset);
      if (candidate.getUTCDate() !== day) continue;
    } else {
      candidate.setUTCDate(day + offset * (recurrence === 'WEEKLY' ? 7 : 1));
    }
    const local = candidate.toISOString().slice(0, 16);
    const resolved = resolveCampaignSchedule({
      localDateTime: local,
      timeZone,
    });
    if (!resolved.issue && resolved.scheduledAt > now) {
      return {
        scheduledAt: resolved.scheduledAt,
        scheduleLocalDateTime: local,
        remainingOccurrences: remainingOccurrences - offset,
      };
    }
  }
  return null;
}

export const campaignScheduleMessages = {
  SCHEDULE_QUIET_HOURS:
    'La hora coincide con el horario silencioso de la campaña.',
  SCHEDULE_OUTSIDE_WINDOW:
    'La hora está fuera de la ventana de envío de la campaña.',
  SCHEDULE_DATE_INVALID: 'Indica una fecha y hora local válidas.',
  SCHEDULE_ZONE_INVALID:
    'Indica una zona horaria IANA válida, como America/Lima.',
  SCHEDULE_TIME_NONEXISTENT:
    'Esa hora local no existe por el cambio de horario. Elige otra hora.',
  SCHEDULE_TIME_AMBIGUOUS:
    'Esa hora local ocurre dos veces por el cambio de horario. Elige otra hora.',
  SCHEDULE_PAST: 'La programación debe ser posterior a la hora actual.',
  SCHEDULE_CHANGED:
    'La zona horaria cambió el instante de la programación. Vuelve a guardarla.',
} as const;
