import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MaxLength } from 'class-validator';

export class CreateAppointmentProfessionalDto {
  @ApiProperty({ description: 'Nombre visible para los clientes en WhatsApp.' })
  @IsString({ message: 'Escribe el nombre visible del profesional.' })
  @MaxLength(80, { message: 'Usa como máximo 80 caracteres.' })
  @Matches(/^(?=.*\p{L})[\p{L}\p{M}\p{N} .’'-]+$/u, { message: 'Escribe un nombre válido en una sola línea.' })
  displayName!: string;
}
