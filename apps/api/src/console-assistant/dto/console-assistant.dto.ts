import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const CONSOLE_ASSISTANT_CONVERSATION_ID =
  /^[a-zA-Z0-9][a-zA-Z0-9_-]{7,63}$/;

export const ASSISTANT_MODULES = [
  'products', 'store', 'seller', 'channels', 'orders', 'integrations', 'billing', 'settings', 'marketing',
] as const;
export type AssistantModule = (typeof ASSISTANT_MODULES)[number];

export class UpdateConsoleAssistantPreferencesDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  memoryEnabled!: boolean;
}

export class ConsoleAssistantReplyDto {
  @ApiPropertyOptional({ enum: ASSISTANT_MODULES, description: 'Módulo visible para orientar la respuesta.' })
  @IsOptional()
  @IsIn(ASSISTANT_MODULES)
  currentModule?: AssistantModule;

  @ApiProperty({ example: '¿Cuál es el siguiente paso para publicar mi tienda?' })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  prompt!: string;

  @ApiPropertyOptional({ type: [Object], description: 'Últimos mensajes de esta conversación.' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => AssistantTurnDto)
  history?: AssistantTurnDto[];
}

export class AssistantTurnDto {
  @ApiProperty({ enum: ['user', 'assistant'] })
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  text!: string;
}

const INBOX_ASSISTANT_ACTIONS = ['draft', 'summary', 'question'] as const;
const INBOX_ASSISTANT_SPEAKERS = ['customer', 'business'] as const;

export class InboxAssistantTurnDto {
  @ApiProperty({ enum: INBOX_ASSISTANT_SPEAKERS })
  @IsIn(INBOX_ASSISTANT_SPEAKERS)
  speaker!: (typeof INBOX_ASSISTANT_SPEAKERS)[number];

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  text!: string;
}

export class InboxAssistantReplyDto {
  @ApiProperty({ enum: INBOX_ASSISTANT_ACTIONS })
  @IsIn(INBOX_ASSISTANT_ACTIONS)
  action!: (typeof INBOX_ASSISTANT_ACTIONS)[number];

  @ApiProperty({ type: [InboxAssistantTurnDto], minItems: 1, maxItems: 12 })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => InboxAssistantTurnDto)
  transcript!: InboxAssistantTurnDto[];

  @ApiPropertyOptional({ maxLength: 600 })
  @IsOptional()
  @IsString()
  @MaxLength(600)
  question?: string;
}

export class PublicAssistantReplyDto {
  @ApiProperty({ example: '¿Qué plan me conviene para vender por WhatsApp?' })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  prompt!: string;

  @ApiPropertyOptional({ type: [Object] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => AssistantTurnDto)
  history?: AssistantTurnDto[];
}

export class ConsoleAssistantMessageDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  id!: string;

  @ApiProperty({ enum: ['user', 'assistant'] })
  @IsIn(['user', 'assistant'])
  role!: 'user' | 'assistant';

  @ApiProperty()
  @IsString()
  @MaxLength(8000)
  text!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  status?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  bullets?: string[];
}

export class UpsertConsoleAssistantConversationDto {
  @ApiProperty({ example: 'Diseño de la portada' })
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  title!: string;

  @ApiProperty({ type: [ConsoleAssistantMessageDto] })
  @IsArray()
  @ArrayMaxSize(80)
  @ValidateNested({ each: true })
  @Type(() => ConsoleAssistantMessageDto)
  messages!: ConsoleAssistantMessageDto[];
}

export class RenameConsoleAssistantConversationDto {
  @ApiProperty({ example: 'Diseño de la portada' })
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  title!: string;
}

export class ImportConsoleAssistantConversationsDto {
  @ApiProperty({ type: [Object] })
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => ImportConsoleAssistantConversationItemDto)
  conversations!: ImportConsoleAssistantConversationItemDto[];
}

export class ImportConsoleAssistantConversationItemDto {
  @ApiProperty()
  @IsString()
  @Matches(CONSOLE_ASSISTANT_CONVERSATION_ID)
  id!: string;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  title!: string;

  @ApiProperty({ type: [ConsoleAssistantMessageDto] })
  @IsArray()
  @ArrayMaxSize(80)
  @ValidateNested({ each: true })
  @Type(() => ConsoleAssistantMessageDto)
  messages!: ConsoleAssistantMessageDto[];

  @ApiPropertyOptional({ description: 'Unix ms; defaults to now when omitted.' })
  @IsOptional()
  @IsInt()
  updatedAt?: number;
}
