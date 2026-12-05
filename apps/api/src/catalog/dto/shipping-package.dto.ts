import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
export class ShippingPackageDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) name!: string;
  @ApiProperty() @IsInt() @Min(1) @Max(100000) lengthMm!: number;
  @ApiProperty() @IsInt() @Min(1) @Max(100000) widthMm!: number;
  @ApiProperty() @IsInt() @Min(1) @Max(100000) heightMm!: number;
  @ApiProperty() @IsInt() @Min(0) @Max(1000000) weightGrams!: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isDefault?: boolean;
}
