import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';

export class CorrectLeadScoreDto {
  @ApiProperty({ description: 'Idempotency key for this correction' })
  @IsUUID()
  correctionId!: string;

  @ApiProperty({ minimum: -100, maximum: 100 })
  @IsInt() @Min(-100) @Max(100)
  points!: number;

  @ApiProperty()
  @IsString() @MinLength(3) @MaxLength(160)
  reason!: string;
}

export class ConfigureLeadScoringDto {
  @ApiProperty({ minimum: 1, maximum: 365 })
  @IsInt() @Min(1) @Max(365)
  windowDays!: number;

  @ApiProperty({ minimum: 0, maximum: 100 }) @IsInt() @Min(0) @Max(100)
  productInterest!: number;
  @ApiProperty({ minimum: 0, maximum: 100 }) @IsInt() @Min(0) @Max(100)
  productSelected!: number;
  @ApiProperty({ minimum: 0, maximum: 100 }) @IsInt() @Min(0) @Max(100)
  checkout!: number;
  @ApiProperty({ minimum: 0, maximum: 100 }) @IsInt() @Min(0) @Max(100)
  purchaseRequest!: number;
  @ApiProperty({ minimum: 0, maximum: 100 }) @IsInt() @Min(0) @Max(100)
  orderCreated!: number;
}
