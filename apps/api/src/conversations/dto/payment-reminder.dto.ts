import { ApiProperty } from '@nestjs/swagger';
import { IsISO8601, IsString, Matches, MaxLength } from 'class-validator';

export class SchedulePaymentReminderDto {
  @ApiProperty()
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]+$/)
  @MaxLength(64)
  consentMessageId!: string;

  @ApiProperty({ format: 'date-time', example: '2026-12-11T15:00:00Z' })
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  scheduledAt!: string;
}
