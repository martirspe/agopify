import { initialSalesState } from './sales-state';
import { LeadScoringService } from './lead-scoring.service';

describe('LeadScoringService', () => {
  it('keeps score and update date stable when the same message is replayed', async () => {
    const events = new Map<string, { id: string }>();
    const opportunity = { id: 'opportunity-1', score: 0 };
    const updateMany = jest.fn(async ({ data }: { data: { score: number } }) => { opportunity.score = data.score; });
    const tx = {
      conversation: { findFirst: jest.fn(async () => ({ id: 'conversation-1' })) },
      salesOpportunity: {
        upsert: jest.fn(async () => opportunity),
        updateMany,
      },
      leadScoreEvent: {
        findUnique: jest.fn(async ({ where }: { where: { tenantId_messageId_signal: { messageId: string; signal: string } } }) =>
          events.get(`${where.tenantId_messageId_signal.messageId}:${where.tenantId_messageId_signal.signal}`)),
        findFirst: jest.fn(async ({ where }: { where: { signal: string } }) =>
          [...events.keys()].some((key) => key.endsWith(`:${where.signal}`)) ? { id: 'prior' } : null),
        create: jest.fn(async ({ data }: { data: { messageId: string; signal: string } }) => {
          events.set(`${data.messageId}:${data.signal}`, { id: 'event' });
        }),
      },
    };
    const state = initialSalesState();
    state.selectedProduct = { productId: 'product-1' };
    const service = new LeadScoringService();
    await service.record(tx as never, 'tenant-1', 'conversation-1', 'message-1', state);
    expect(opportunity.score).toBe(15);
    expect(events.size).toBe(1);
    await service.record(tx as never, 'tenant-1', 'conversation-1', 'message-1', state);
    expect(opportunity.score).toBe(15);
    expect(events.size).toBe(1);
    expect(updateMany).toHaveBeenCalledTimes(1);
    await service.record(tx as never, 'tenant-1', 'conversation-1', 'message-2', state);
    expect(opportunity.score).toBe(15);
    expect(events.size).toBe(1);
    expect(updateMany).toHaveBeenCalledTimes(1);
  });
});
