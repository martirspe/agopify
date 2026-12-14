import { ConversationsController } from './conversations.controller';

describe('conversation scoring permissions', () => {
  const user = { userId: 'user-1', tenantId: 'tenant-1', email: 'member@example.test', membershipRole: 'AGENT' };
  const scoring = { configure: jest.fn(), correct: jest.fn(), get: jest.fn() };
  const controller = new ConversationsController({} as never, {} as never, scoring as never, {} as never);

  it('keeps policy and manual corrections manager-only', () => {
    expect(() => controller.configureScoring(user, {
      windowDays: 30, productInterest: 5, productSelected: 15, checkout: 10, purchaseRequest: 30, orderCreated: 25,
    })).toThrow('Solo el administrador');
    expect(() => controller.correctScoring(user, 'conversation-1', {
      correctionId: '00000000-0000-4000-8000-000000000001', points: 5, reason: 'Ajuste comprobado',
    })).toThrow('Solo el administrador');
    expect(scoring.configure).not.toHaveBeenCalled();
    expect(scoring.correct).not.toHaveBeenCalled();
  });

  it('passes the authenticated tenant to reads', () => {
    controller.getScoring(user, 'conversation-1');
    expect(scoring.get).toHaveBeenCalledWith('tenant-1', 'conversation-1');
  });
});
