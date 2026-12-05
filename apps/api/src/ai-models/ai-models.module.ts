import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AI_MODEL_PROVIDERS } from './ai-model.provider';
import { AiModelRouter } from './ai-model.router';
import { OpenAiChatProvider } from './openai-chat.provider';
import { OpenAiTranscriptionService } from './openai-transcription.service';

@Module({
  imports: [ConfigModule],
  providers: [
    OpenAiChatProvider,
    OpenAiTranscriptionService,
    {
      provide: AI_MODEL_PROVIDERS,
      useFactory: (openai: OpenAiChatProvider) => [openai],
      inject: [OpenAiChatProvider],
    },
    AiModelRouter,
  ],
  exports: [AiModelRouter, OpenAiTranscriptionService],
})
export class AiModelsModule {}
