import { Module } from '@nestjs/common';
import { AiModelsModule } from '../ai-models/ai-models.module';
import { ConsoleAssistantController } from './console-assistant.controller';
import { ConsoleAssistantService } from './console-assistant.service';

@Module({
  imports: [AiModelsModule],
  controllers: [ConsoleAssistantController],
  providers: [ConsoleAssistantService],
})
export class ConsoleAssistantModule {}
