import { Module } from '@nestjs/common';
import { AgentRuntimeModule } from '../agent-runtime/agent-runtime.module';
import { ConsoleAssistantController } from './console-assistant.controller';
import { ConsoleAssistantService } from './console-assistant.service';

@Module({
  imports: [AgentRuntimeModule],
  controllers: [ConsoleAssistantController],
  providers: [ConsoleAssistantService],
})
export class ConsoleAssistantModule {}
