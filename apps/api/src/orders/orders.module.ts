import { Module } from '@nestjs/common';
import { CheckoutModule } from '../checkout/checkout.module';
import { CommerceIntegrationsModule } from '../commerce-integrations/commerce-integrations.module';
import { PaymentsModule } from '../payments/payments.module';
import { OrderNotificationsModule } from './order-notifications.module';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [PaymentsModule, CheckoutModule, OrderNotificationsModule, CommerceIntegrationsModule],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}
