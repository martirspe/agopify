import {
  nextOccurrence,
  nextBatch,
  scheduleHoursIssue,
  resolveCampaignSchedule,
} from './marketing-campaign-schedule';

describe('Campaign hours', () => {
  const schedule = {
    localDateTime: '2032-01-01T22:00',
    timeZone: 'America/Lima',
    window: { start: '22:00', end: '06:00' },
    quietHours: { start: '23:30', end: '01:15' },
  };
  it.each([
    ['21:59', 'SCHEDULE_OUTSIDE_WINDOW'],
    ['22:00', null],
    ['23:29', null],
    ['23:30', 'SCHEDULE_QUIET_HOURS'],
    ['00:00', 'SCHEDULE_QUIET_HOURS'],
    ['01:15', null],
    ['05:59', null],
    ['06:00', 'SCHEDULE_OUTSIDE_WINDOW'],
  ])('checks local time %s against overnight ranges', (time, expected) => {
    expect(
      scheduleHoursIssue({ ...schedule, localDateTime: '2032-01-01T' + time }),
    ).toBe(expected);
  });

  it('checks the execution instant in the campaign zone, including both instances of a repeated hour', () => {
    const local = {
      ...schedule,
      timeZone: 'America/New_York',
      quietHours: { start: '01:00', end: '02:00' },
    };
    expect(scheduleHoursIssue(local, new Date('2030-11-03T05:30Z'))).toBe(
      'SCHEDULE_QUIET_HOURS',
    );
    expect(scheduleHoursIssue(local, new Date('2030-11-03T06:30Z'))).toBe(
      'SCHEDULE_QUIET_HOURS',
    );
    expect(scheduleHoursIssue(local, new Date('2030-11-03T07:00Z'))).toBeNull();
  });
});

describe('Scheduled batches', () => {
  const schedule = {
    localDateTime: '2032-01-01T22:00',
    timeZone: 'America/Lima',
    batchIntervalMinutes: 15,
  };
  it.each([
    ['2032-01-02T03:00:00Z', false, '2032-01-01T22:15'],
    ['2032-01-02T03:01:01Z', false, '2032-01-01T22:17'],
    ['2032-01-02T03:00:00Z', true, '2032-01-02T00:00'],
    ['2032-01-02T04:55:00Z', true, '2032-01-02T00:10'],
  ])(
    'uses the local day and the minimum interval at %s',
    (now, exhausted, expected) => {
      expect(
        nextBatch(schedule, new Date(now), exhausted)?.scheduleLocalDateTime,
      ).toBe(expected);
    },
  );

  it('resumes after quiet hours inside an overnight window', () => {
    expect(
      nextBatch(
        {
          ...schedule,
          window: { start: '22:00', end: '06:00' },
          quietHours: { start: '23:00', end: '01:30' },
        },
        new Date('2032-01-02T03:50Z'),
        false,
      )?.scheduleLocalDateTime,
    ).toBe('2032-01-02T01:30');
  });

  it('waits for the next opening when the daily limit is reached', () => {
    expect(
      nextBatch(
        {
          ...schedule,
          window: { start: '08:00', end: '18:00' },
        },
        new Date('2032-01-01T20:00Z'),
        true,
      )?.scheduledAt.toISOString(),
    ).toBe('2032-01-02T13:00:00.000Z');
  });

  it('skips the repeated hour when scheduling in New York', () => {
    expect(
      nextBatch(
        {
          ...schedule,
          timeZone: 'America/New_York',
        },
        new Date('2030-11-03T04:50Z'),
        false,
      )?.scheduledAt.toISOString(),
    ).toBe('2030-11-03T07:00:00.000Z');
  });
});

describe('Recurring campaign schedules', () => {
  it.each([
    [
      'DAILY',
      '2030-03-09T09:30',
      '2030-03-10T09:30',
      '2030-03-10T13:30:00Z',
      3,
    ],
    [
      'DAILY',
      '2030-03-09T02:30',
      '2030-03-11T02:30',
      '2030-03-11T06:30:00Z',
      2,
    ],
    [
      'WEEKLY',
      '2030-10-27T01:30',
      '2030-11-10T01:30',
      '2030-11-10T06:30:00Z',
      2,
    ],
    [
      'MONTHLY',
      '2032-01-31T10:00',
      '2032-03-31T10:00',
      '2032-03-31T14:00:00Z',
      2,
    ],
  ] as const)(
    'advances %s from %s in local time',
    (recurrence, localDateTime, next, utc, remaining) => {
      expect(
        nextOccurrence(
          {
            recurrence,
            localDateTime,
            timeZone: 'America/New_York',
            remainingOccurrences: 4,
          },
          new Date(localDateTime + ':00Z'),
        ),
      ).toEqual({
        scheduleLocalDateTime: next,
        scheduledAt: new Date(utc),
        remainingOccurrences: remaining,
      });
    },
  );

  it('skips overdue dates and ends a series with no future dates', () => {
    const schedule = {
      recurrence: 'DAILY' as const,
      localDateTime: '2030-01-01T09:00',
      timeZone: 'UTC',
      remainingOccurrences: 4,
    };
    expect(
      nextOccurrence(schedule, new Date('2030-01-03T09:00Z')),
    ).toMatchObject({
      scheduledAt: new Date('2030-01-04T09:00Z'),
      remainingOccurrences: 1,
    });
    expect(nextOccurrence(schedule, new Date('2030-01-04T09:00Z'))).toBeNull();
  });
});

describe('Campaign scheduling', () => {
  it.each([
    ['2032-07-15T23:30', 'America/Lima', '2032-07-16T04:30:00.000Z'],
    ['2032-07-15T09:30', 'Asia/Kathmandu', '2032-07-15T03:45:00.000Z'],
    ['2032-07-15T09:30', 'UTC', '2032-07-15T09:30:00.000Z'],
    ['2030-11-03T00:30', 'America/New_York', '2030-11-03T04:30:00.000Z'],
    ['2030-11-03T02:30', 'America/New_York', '2030-11-03T07:30:00.000Z'],
  ])('resolves %s in %s to UTC', (localDateTime, timeZone, expected) => {
    expect(resolveCampaignSchedule({ localDateTime, timeZone })).toEqual({
      scheduledAt: new Date(expected),
    });
  });

  it.each([
    ['2030-02-30T10:30', 'UTC', 'SCHEDULE_DATE_INVALID'],
    ['2030-07-15T24:00', 'UTC', 'SCHEDULE_DATE_INVALID'],
    ['2030-07-15T10:30', '+05:00', 'SCHEDULE_ZONE_INVALID'],
    ['2030-07-15T10:30', 'America/Inventada', 'SCHEDULE_ZONE_INVALID'],
    ['2030-03-10T02:30', 'America/New_York', 'SCHEDULE_TIME_NONEXISTENT'],
    ['2030-11-03T01:30', 'America/New_York', 'SCHEDULE_TIME_AMBIGUOUS'],
    ['2030-10-06T02:15', 'Australia/Lord_Howe', 'SCHEDULE_TIME_NONEXISTENT'],
    ['2030-04-07T01:45', 'Australia/Lord_Howe', 'SCHEDULE_TIME_AMBIGUOUS'],
  ])('rejects %s in %s with %s', (localDateTime, timeZone, issue) => {
    expect(resolveCampaignSchedule({ localDateTime, timeZone })).toEqual({
      issue,
    });
  });
});
