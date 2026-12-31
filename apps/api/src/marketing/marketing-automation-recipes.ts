import type { MarketingAutomationEventType } from '@prisma/client';
import type { AutomationAction } from './marketing-automation-actions';
import type {
  ConditionRule,
  Conditions,
} from './marketing-automation-conditions';

type AutomationRecipe = {
  key: string;
  name: string;
  type: MarketingAutomationEventType;
  conditions: Conditions;
  actions: AutomationAction[];
};

export const automationRecipes: AutomationRecipe[] = [
  {
    key: 'abandoned-cart',
    name: 'Recuperación de carrito abandonado',
    type: 'CART_ABANDONED',
    ...templateFlow(
      'abandoned-cart',
      [{ field: 'cartStatus', operator: 'EQ', value: 'ABANDONED' }],
      60,
    ),
  },
  {
    key: 'order-confirmation',
    name: 'Confirmación de pedido',
    type: 'ORDER_CREATED',
    ...templateFlow('order-confirmation', [
      { field: 'orderStatus', operator: 'EQ', value: 'CREATED' },
    ]),
  },
  {
    key: 'payment-reminder',
    name: 'Recordatorio de pago',
    type: 'PAYMENT_PENDING',
    ...templateFlow(
      'payment-reminder',
      [{ field: 'orderStatus', operator: 'EQ', value: 'CREATED' }],
      120,
    ),
  },
  {
    key: 'shipment-tracking',
    name: 'Seguimiento de envío',
    type: 'ORDER_SHIPPED',
    ...templateFlow('shipment-tracking', [
      { field: 'orderStatus', operator: 'EQ', value: 'SHIPPED' },
    ]),
  },
  {
    key: 'post-purchase',
    name: 'Posventa',
    type: 'ORDER_DELIVERED',
    ...templateFlow(
      'post-purchase',
      [{ field: 'orderStatus', operator: 'EQ', value: 'DELIVERED' }],
      1440,
    ),
  },
  {
    key: 'customer-reactivation',
    name: 'Reactivación de clientes',
    type: 'SEGMENT_CHANGED',
    ...templateFlow('customer-reactivation', [
      { field: 'inSegment', operator: 'EQ', value: true },
      { field: 'frequencyCount', operator: 'LTE', value: 0 },
    ]),
  },
];

function templateFlow(
  key: string,
  rules: ConditionRule[],
  waitMinutes?: number,
) {
  const conditions: Conditions = {
    mode: 'ALL',
    rules: [...rules, { field: 'hasConsent', operator: 'EQ', value: true }],
  };
  const actions: AutomationAction[] = [
    { type: 'SEND_TEMPLATE', targetKey: `synthetic:${key}` },
    { type: 'END' },
  ];
  if (waitMinutes !== undefined) {
    actions.unshift({ type: 'WAIT', minutes: waitMinutes });
  }
  return { conditions, actions };
}
