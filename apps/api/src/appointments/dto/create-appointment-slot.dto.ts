import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateAppointmentSlotDto {
  @ApiProperty({ description: 'Canal de WhatsApp del negocio.' })
  @IsString({ message: 'El identificador del canal debe ser texto.' })
  @MinLength(1, { message: 'Selecciona un canal de WhatsApp.' })
  @MaxLength(64, { message: 'El identificador del canal es demasiado largo.' })
  channelId!: string;

  @ApiProperty({ description: 'Servicio publicado en WhatsApp.' })
  @IsString({ message: 'El identificador del servicio debe ser texto.' })
  @MinLength(1, { message: 'Selecciona un servicio.' })
  @MaxLength(64, { message: 'El identificador del servicio es demasiado largo.' })
  productId!: string;

  @ApiPropertyOptional({ description: 'Profesional de la agenda del negocio.' })
  @IsOptional()
  @IsString({ message: 'El identificador del profesional debe ser texto.' })
  @MinLength(1, { message: 'Selecciona un profesional válido.' })
  @MaxLength(64, { message: 'El identificador del profesional es demasiado largo.' })
  professionalId?: string;

  @ApiProperty({ example: '2027-02-18T16:00:00-05:00' })
  @IsISO8601({ strict: true, strictSeparator: true }, { message: 'Indica una fecha y hora válidas.' })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/, { message: 'Incluye el desfase horario de la fecha.' })
  startsAt!: string;

  @ApiPropertyOptional({ example: 'America/Lima', default: 'America/Lima' })
  @IsOptional()
  @IsString({ message: 'La zona horaria debe ser texto.' })
  @MaxLength(64, { message: 'El nombre de la zona horaria es demasiado largo.' })
  timeZone?: string;
}
