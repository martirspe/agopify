import {
  Body,
  Controller,
  Get,
  Param,
  ParseBoolPipe,
  ParseEnumPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { OrderStatus } from '@prisma/client';
import { CurrentUser } from '../common/decorators/auth.decorators';
import type { AuthUserPayload } from '../common/types/auth-user';
import {
  CreateOrderDto,
  CreatePaymentLinkDto,
  ReconcileOrderDto,
  RefundRemainingDto,
  SetOrderArchivedDto,
  SetOrderInternalNoteDto,
  UpdateOrderStatusDto,
} from './dto/orders.dto';
import { OrdersService } from './orders.service';

const ORDER_LIST_SCOPE = { orders: 'orders', drafts: 'drafts', abandoned: 'abandoned' } as const;

@ApiTags('orders')
@ApiBearerAuth()
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUserPayload,
    @Query('status') status?: OrderStatus,
    @Query('tab') tab?: 'new' | 'all',
    @Query('q') q?: string,
    @Query('scope', new ParseEnumPipe(ORDER_LIST_SCOPE, { optional: true }))
    scope?: keyof typeof ORDER_LIST_SCOPE,
    @Query('hideArchived', new ParseBoolPipe({ optional: true })) hideArchived?: boolean,
  ) {
    return this.ordersService.list(user.tenantId, { status, tab, q, scope, hideArchived });
  }

  @Patch(':orderId/archive')
  setArchived(
    @CurrentUser() user: AuthUserPayload,
    @Param('orderId') orderId: string,
    @Body() dto: SetOrderArchivedDto,
  ) {
    return this.ordersService.setArchived(user.tenantId, orderId, dto.archived);
  }

  @Patch(':orderId/internal-note')
  setInternalNote(
    @CurrentUser() user: AuthUserPayload,
    @Param('orderId') orderId: string,
    @Body() dto: SetOrderInternalNoteDto,
  ) {
    return this.ordersService.setInternalNote(user.tenantId, orderId, dto.text);
  }

  @Get('new-count')
  @ApiOkResponse({ schema: { type: 'object', required: ['count'], properties: { count: { type: 'integer', minimum: 0 } } } })
  countNew(@CurrentUser() user: AuthUserPayload) {
    return this.ordersService.countNew(user.tenantId);
  }

  @Get(':orderId')
  get(
    @CurrentUser() user: AuthUserPayload,
    @Param('orderId') orderId: string,
  ) {
    return this.ordersService.getById(user.tenantId, orderId, true);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: CreateOrderDto,
  ) {
    return this.ordersService.create(user.tenantId, dto);
  }

  @Post(':orderId/payment-link')
  createPaymentLink(
    @CurrentUser() user: AuthUserPayload,
    @Param('orderId') orderId: string,
    @Body() dto: CreatePaymentLinkDto,
  ) {
    return this.ordersService.createPaymentLink(user.tenantId, orderId, dto);
  }

  @Post(':orderId/reconcile')
  reconcile(
    @CurrentUser() user: AuthUserPayload,
    @Param('orderId') orderId: string,
    @Body() dto: ReconcileOrderDto,
  ) {
    return this.ordersService.reconcile(user.tenantId, orderId, dto);
  }

  @Post(':orderId/inventory-refund')
  refundUnavailableInventory(
    @CurrentUser() user: AuthUserPayload,
    @Param('orderId') orderId: string,
  ) {
    return this.ordersService.refundUnavailableInventory(user.tenantId, orderId, user);
  }

  @Post(':orderId/inventory-refund/reconcile')
  reconcileInventoryRefund(
    @CurrentUser() user: AuthUserPayload,
    @Param('orderId') orderId: string,
  ) {
    return this.ordersService.refundUnavailableInventory(user.tenantId, orderId, user, 'reconcile');
  }

  @Post(':orderId/inventory-refund/remaining')
  refundRemainingInventory(
    @CurrentUser() user: AuthUserPayload,
    @Param('orderId') orderId: string,
    @Body() dto: RefundRemainingDto,
  ) {
    return this.ordersService.refundUnavailableInventory(user.tenantId, orderId, user, {
      expectedRefundedCents: dto.expectedRefundedCents,
    });
  }

  @Get(':orderId/email-preview')
  emailPreview(
    @CurrentUser() user: AuthUserPayload,
    @Param('orderId') orderId: string,
  ) {
    return this.ordersService.emailPreview(user.tenantId, orderId);
  }

  @Patch(':orderId/status')
  updateStatus(
    @CurrentUser() user: AuthUserPayload,
    @Param('orderId') orderId: string,
    @Body() dto: UpdateOrderStatusDto,
  ) {
    return this.ordersService.updateStatus(user.tenantId, orderId, dto, user);
  }
}
