import { ApiProperty } from '@nestjs/swagger';
import type {
  MarketingTemplateDraft,
  MarketingTemplateMediaFormat,
} from '@prisma/client';
import { IsInt, Matches, Max, Min } from 'class-validator';
import type { TemplateValidationResult } from './marketing-template-validation';

export const TEMPLATE_REVIEW_SIMULATOR = Symbol('TEMPLATE_REVIEW_SIMULATOR');

type ReviewAccount = Readonly<{ tenantId: string; wabaId: string }>;
type ParameterFormat = TemplateValidationResult['parameterFormat'];
type ReviewCategory = MarketingTemplateDraft['requestedCategory'];

export interface TemplateReviewSimulator {
  capabilities(account: ReviewAccount): Promise<{
    categories: readonly ReviewCategory[];
    parameterFormats: readonly NonNullable<ParameterFormat>[];
    textButtons: boolean;
    dynamicUrlButtons?: boolean;
    mediaHeaderFormats?: readonly MarketingTemplateMediaFormat[];
  }>;
  // A repeated key must represent the same logical submission, including concurrent requests.
  submit(request: {
    account: ReviewAccount;
    submissionKey: string;
    template: Pick<
      MarketingTemplateDraft,
      | 'name'
      | 'language'
      | 'body'
      | 'header'
      | 'footer'
      | 'buttons'
      | 'variableExamples'
    > & {
      requestedCategory: ReviewCategory;
      parameterFormat: ParameterFormat;
      mediaHeader?: MarketingTemplateMediaFormat;
      otpButtonText?: string | null;
      otpExpirationMinutes?: number | null;
    };
  }): Promise<'PENDING' | 'REJECTED'>;
}

export class TemplateReviewRequest {
  @ApiProperty()
  @Matches(/^[a-zA-Z0-9_-]{1,128}$(?![\s\S])/u)
  channelId!: string;

  @ApiProperty({ minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  revision!: number;
}

export class TemplateReviewResult {
  @ApiProperty({ enum: ['SIMULATED'] })
  mode!: 'SIMULATED';

  @ApiProperty()
  revision!: number;

  @ApiProperty()
  simulationId!: string;

  @ApiProperty({
    enum: [
      'PENDING',
      'REJECTED',
      'APPROVED',
      'PAUSED',
      'DISABLED',
      'IN_APPEAL',
    ],
  })
  status!:
    'PENDING' | 'REJECTED' | 'APPROVED' | 'PAUSED' | 'DISABLED' | 'IN_APPEAL';
}
