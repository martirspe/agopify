import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { CurrentUser } from '../common/decorators/auth.decorators';
import type { AuthUserPayload } from '../common/types/auth-user';
import { CUSTOMER_CHANNELS, CUSTOMER_SEGMENTS, CUSTOMER_SORTS, CustomersService, type CustomerListQuery, type CustomerSegment } from './customers.service';

class ListCustomersQuery {
  @ApiPropertyOptional({ maxLength: 120 })
  @IsOptional() @IsString() @MaxLength(120)
  q?: string;

  @ApiPropertyOptional({ enum: CUSTOMER_SEGMENTS })
  @IsOptional() @IsIn(CUSTOMER_SEGMENTS)
  segment?: CustomerSegment;

  @ApiPropertyOptional({ enum: CUSTOMER_CHANNELS })
  @IsOptional() @IsIn(CUSTOMER_CHANNELS)
  channel?: CustomerListQuery['channel'];

  @ApiPropertyOptional({ enum: CUSTOMER_SORTS })
  @IsOptional() @IsIn(CUSTOMER_SORTS)
  sort?: CustomerListQuery['sort'];

  @ApiPropertyOptional({ enum: ['asc', 'desc'] })
  @IsOptional() @IsIn(['asc', 'desc'])
  direction?: CustomerListQuery['direction'];

  @ApiPropertyOptional({ minimum: 1, maximum: 100000, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000)
  page = 1;
}

class CreateManualCustomerDto {
  @ApiProperty({ maxLength: 120 })
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @IsNotEmpty() @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ maxLength: 30 })
  @IsOptional() @IsString() @MaxLength(30) @Matches(/^\+?[\d ().-]*\d[\d ().-]*$/)
  phone?: string;

  @ApiPropertyOptional({ maxLength: 254 })
  @IsOptional() @IsEmail() @MaxLength(254)
  email?: string;
}

@ApiTags('customers')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ApiOperation({ summary: 'List customer profiles and operational segments' })
  list(@CurrentUser() user: AuthUserPayload, @Query() query: ListCustomersQuery) {
    return this.customers.list(user.tenantId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a manual customer profile' })
  create(@CurrentUser() user: AuthUserPayload, @Body() input: CreateManualCustomerDto) {
    return this.customers.create(user.tenantId, input);
  }

  @Get(':key')
  @ApiOperation({ summary: 'Get a customer by a conversation or order reference' })
  get(@CurrentUser() user: AuthUserPayload, @Param('key') key: string) {
    return this.customers.get(user.tenantId, key);
  }
}
