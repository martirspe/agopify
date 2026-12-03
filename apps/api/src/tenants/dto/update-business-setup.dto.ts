import { ApiProperty } from '@nestjs/swagger';
import { ProductKind } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class UpdateBusinessSetupDto {
  @ApiProperty({ enum: ProductKind })
  @IsEnum(ProductKind)
  offerKind!: ProductKind;
}
