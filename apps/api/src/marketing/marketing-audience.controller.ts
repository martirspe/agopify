import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import {
  IsInt,
  IsObject,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { MarketingAudienceService } from './marketing-audience.service';

class RuleDto {
  @ApiProperty({ type: Object })
  @IsObject()
  rules!: object;
}
class CustomerTagDto {
  @ApiProperty({ example: 'cliente-vip', maxLength: 64 })
  @IsString()
  @Matches(/^[a-z][a-z0-9_-]{0,63}$/u)
  tag!: string;
}
class AudienceDto extends RuleDto {
  @ApiProperty()
  @IsString()
  @MaxLength(120)
  name!: string;
}
class RevisionDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  revision!: number;
}
class UpdateAudienceDto extends AudienceDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  revision!: number;
}

@ApiTags('marketing')
@ApiBearerAuth()
@Controller('marketing/audiences')
export class MarketingAudienceController {
  constructor(private readonly audiences: MarketingAudienceService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: AuthUserPayload) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede gestionar audiencias.',
    );
    return this.audiences.list(user.tenantId);
  }

  @Post('customers/:key/tags')
  @Header('Cache-Control', 'no-store')
  addTag(
    @CurrentUser() user: AuthUserPayload,
    @Param('key') key: string,
    @Body() input: CustomerTagDto,
  ) {
    assertManager(user, 'Solo un administrador puede etiquetar clientes.');
    return this.audiences.addTag(user.tenantId, key, input.tag);
  }

  @Get('customers')
  @Header('Cache-Control', 'no-store')
  customers(
    @CurrentUser() user: AuthUserPayload,
    @Query('q') q?: string,
    @Query('page') page?: string,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede gestionar audiencias.',
    );
    return this.audiences.customersPage(
      user.tenantId,
      typeof q === 'string' ? q.slice(0, 128) : '',
      /^\d{1,6}$/.test(page ?? '') ? Math.max(1, Number(page)) : 1,
    );
  }

  @Post('preview')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  preview(@CurrentUser() user: AuthUserPayload, @Body() dto: RuleDto) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede gestionar audiencias.',
    );
    return this.audiences.preview(user.tenantId, dto.rules);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  create(@CurrentUser() user: AuthUserPayload, @Body() dto: AudienceDto) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede gestionar audiencias.',
    );
    return this.audiences.save(user.tenantId, dto.name, dto.rules);
  }

  @Put(':id')
  @Header('Cache-Control', 'no-store')
  update(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpdateAudienceDto,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede gestionar audiencias.',
    );
    return this.audiences.save(user.tenantId, dto.name, dto.rules, {
      id,
      revision: dto.revision,
    });
  }

  @Post(':id/snapshots')
  @Header('Cache-Control', 'no-store')
  snapshot(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: RevisionDto,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede gestionar audiencias.',
    );
    return this.audiences.snapshot(user.tenantId, id, dto.revision);
  }
}
