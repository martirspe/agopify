import {
  IsBoolean,
  IsArray,
  ArrayMaxSize,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ConversationStatus } from '@prisma/client';

export class UpdateConversationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  agentEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  markedAsSale?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  markedUnattended?: boolean;

  @ApiPropertyOptional({ enum: ConversationStatus })
  @IsOptional()
  @IsEnum(ConversationStatus)
  status?: ConversationStatus;
}

export class SendMessageDto {
  @ApiProperty({ example: 'Claro, te ayudo con el envío.' })
  @IsString()
  @MinLength(1)
  text!: string;
}

export class SendTemplateDto {
  @ApiProperty({ example: '123456789012345' })
  @IsString()
  @MinLength(2)
  templateId!: string;

  @ApiPropertyOptional({
    type: [String],
    description: 'Variables {{1}}, {{2}}…',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  variables?: string[];
}

export class ListTemplatesDto {
  @ApiProperty({ description: 'Conversation whose WhatsApp account owns the templates' })
  @IsString()
  @MinLength(1)
  conversationId!: string;
}
