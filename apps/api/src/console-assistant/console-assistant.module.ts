import { Module } from '@nestjs/common';
import { AiModelsModule } from '../ai-models/ai-models.module';
import { MarketingModule } from '../marketing/marketing.module';
import { AgoMarketingTools } from './ago-marketing-tools.service';
import { ConsoleAssistantController } from './console-assistant.controller';
import { ConsoleAssistantService } from './console-assistant.service';

@Module({
  imports: [AiModelsModule, MarketingModule],
  controllers: [ConsoleAssistantController],
  providers: [ConsoleAssistantService, AgoMarketingTools],
})
export class ConsoleAssistantModule {}
