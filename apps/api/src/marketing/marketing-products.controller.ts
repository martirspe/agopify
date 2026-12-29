import {
  Controller,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { PublicProductCard } from '@agopify/contracts';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { RecommendationsService } from '../conversion/recommendations.service';
import { StorefrontPublicService } from '../storefront/storefront-public.service';

class ProductSearch {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  q!: string;
}

class ProductInterest {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  handle!: string;
}

function productSummary(product: PublicProductCard) {
  const { handle, name, priceCents, currency, priceVaries } = product;
  return { handle, name, priceCents, currency, priceVaries };
}

@ApiTags('marketing')
@ApiBearerAuth()
@Controller('marketing/products')
export class MarketingProductsController {
  constructor(
    private readonly limits: PlanLimitsService,
    private readonly storefront: StorefrontPublicService,
    private readonly recommendations: RecommendationsService,
  ) {}

  private async access(user: AuthUserPayload) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede consultar productos de Marketing.',
    );
    if (!(await this.limits.canAccessMarketing(user.tenantId))) {
      throw new ForbiddenException('Tu plan no incluye Marketing.');
    }
    return { tenantId: user.tenantId, isPreview: false };
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  async search(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: ProductSearch,
  ) {
    const access = await this.access(user);
    const { items } = await this.storefront.listProducts(access, {
      q: query.q,
      pageSize: 20,
    });
    return items.filter((product) => product.isAvailable).map(productSummary);
  }

  @Get('recommendations')
  @Header('Cache-Control', 'no-store')
  async recommend(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: ProductInterest,
  ) {
    const access = await this.access(user);
    const seed = await this.storefront.catalogProduct(access, query.handle);
    if (!seed.isAvailable)
      throw new NotFoundException('Producto no disponible.');
    const { items } = await this.recommendations.recommend(access, {
      handles: [seed.handle],
      context: 'product',
    });
    return {
      seed: productSummary(seed),
      items: items.map(({ product, reason }) => ({
        product: productSummary(product),
        reason,
      })),
    };
  }
}
