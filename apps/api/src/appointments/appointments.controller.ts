import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { AppointmentsService } from './appointments.service';
import { CreateAppointmentSlotDto } from './dto/create-appointment-slot.dto';
import { RescheduleAppointmentDto } from './dto/reschedule-appointment.dto';
import { CreateAppointmentProfessionalDto } from './dto/create-appointment-professional.dto';

@ApiTags('appointments')
@ApiBearerAuth()
@Controller('appointments/slots')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUserPayload) {
    assertManager(user, 'Solo propietarios y administradores pueden consultar la agenda.');
    return this.appointments.listSlots(user.tenantId);
  }

  @Get('options')
  options(@CurrentUser() user: AuthUserPayload) {
    assertManager(user, 'Solo propietarios y administradores pueden consultar la agenda.');
    return this.appointments.getSlotOptions(user.tenantId);
  }

  @Post('professionals')
  @RateLimit('appointment-professional-create', 30)
  createProfessional(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateAppointmentProfessionalDto) {
    assertManager(user, 'Solo propietarios y administradores pueden agregar profesionales.');
    return this.appointments.createProfessional(user.tenantId, dto.displayName);
  }

  @Post()
  @RateLimit('appointment-slot-create', 30)
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: CreateAppointmentSlotDto) {
    assertManager(user, 'Solo propietarios y administradores pueden agregar horarios.');
    return this.appointments.createSlot(user.tenantId, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RateLimit('appointment-slot-withdraw', 30)
  withdraw(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    assertManager(user, 'Solo propietarios y administradores pueden retirar horarios.');
    return this.appointments.withdrawSlot(user.tenantId, id);
  }

  @Get(':id/reschedule-options')
  rescheduleOptions(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    assertManager(user, 'Solo propietarios y administradores pueden consultar opciones de reprogramación.');
    return this.appointments.getRescheduleOptions(user.tenantId, id);
  }

  @Post(':id/reschedule')
  @HttpCode(204)
  @RateLimit('appointment-slot-reschedule', 30)
  reschedule(@CurrentUser() user: AuthUserPayload, @Param('id') id: string, @Body() dto: RescheduleAppointmentDto) {
    assertManager(user, 'Solo propietarios y administradores pueden reprogramar citas.');
    return this.appointments.rescheduleBooking(user.tenantId, id, dto.targetSlotId, user.userId);
  }

  @Post(':id/cancel')
  @HttpCode(204)
  @RateLimit('appointment-slot-cancel', 30)
  cancel(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    assertManager(user, 'Solo propietarios y administradores pueden cancelar citas.');
    return this.appointments.cancelBooking(user.tenantId, id, user.userId);
  }
}
