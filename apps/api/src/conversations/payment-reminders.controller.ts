import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/auth.decorators';
import type { AuthUserPayload } from '../common/types/auth-user';
import { SchedulePaymentReminderDto } from './dto/payment-reminder.dto';
import { PaymentRemindersService } from './payment-reminders.service';

@ApiTags('conversations')
@ApiBearerAuth()
@Controller('conversations/:conversationId/payment-reminders')
export class PaymentRemindersController {
  constructor(private readonly reminders: PaymentRemindersService) {}

  @Get()
  @ApiOperation({ summary: 'Consultar los recordatorios de pago de la conversación' })
  list(@CurrentUser() user: AuthUserPayload, @Param('conversationId') conversationId: string) {
    return this.reminders.list(user.tenantId, conversationId);
  }

  @Post()
  @ApiOperation({
    summary: 'Programar un recordatorio de pago acordado por WhatsApp',
    description: 'El comprador debe haber escrito «Recuérdenme el pago por WhatsApp» como último mensaje. Se usa el pedido vinculado a la oportunidad y el consentimiento se usa una sola vez.',
  })
  schedule(
    @CurrentUser() user: AuthUserPayload,
    @Param('conversationId') conversationId: string,
    @Body() dto: SchedulePaymentReminderDto,
  ) {
    return this.reminders.schedule(user.tenantId, conversationId, user.userId, dto);
  }

  @Post('opt-out')
  @ApiOperation({ summary: 'Registrar la baja del comprador y cancelar sus recordatorios pendientes' })
  optOut(@CurrentUser() user: AuthUserPayload, @Param('conversationId') conversationId: string) {
    return this.reminders.optOut(user.tenantId, conversationId);
  }

  @Post(':reminderId/cancel')
  @ApiOperation({ summary: 'Cancelar un recordatorio de pago pendiente' })
  cancel(
    @CurrentUser() user: AuthUserPayload,
    @Param('conversationId') conversationId: string,
    @Param('reminderId') reminderId: string,
  ) {
    return this.reminders.cancel(user.tenantId, conversationId, reminderId);
  }
}
