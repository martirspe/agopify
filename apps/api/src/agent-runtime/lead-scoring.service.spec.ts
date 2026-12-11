import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { LeadScoringService } from './lead-scoring.service';

describe('LeadScoringService', () => {
  it('rejects a conversation from another tenant before writing', async () => {
    const tx = {
      $queryRaw: jest.fn(async () => []),
      conversation: { findFirst: jest.fn(async () => null) },
      salesOpportunity: { upsert: jest.fn() },
    };
    const module = await Test.createTestingModule({
      providers: [LeadScoringService, { provide: PrismaService, useValue: {} }],
    }).compile();
    const service = module.get(LeadScoringService);
    const state = { discussedProductIds: ['product-1'], recommendedProductIds: [], pendingLines: [], stage: 'DISCOVERY', intent: 'unknown' };
    await expect(service.record(tx as never, 'tenant-a', 'conversation-b', 'message-1', state as never))
      .rejects.toThrow('Conversación no encontrada');
    expect(tx.salesOpportunity.upsert).not.toHaveBeenCalled();
  });
});
