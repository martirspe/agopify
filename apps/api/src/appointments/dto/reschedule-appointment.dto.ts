import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class RescheduleAppointmentDto {
  @ApiProperty({ description: 'Identificador del nuevo horario disponible.' })
  @IsString({ message: 'El identificador del horario debe ser texto.' })
  @Length(1, 64, { message: 'Elige un horario válido.' })
  targetSlotId!: string;
}
