import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Channel, ChannelType } from '@prisma/client';
import { ConversationsService } from './conversations.service';
import { MetaTemplate, toMessageTemplate, renderTemplateBody } from './message-templates';

const approved: MetaTemplate = {
  id: 'approved-id', name: 'follow_up', language: 'es_PE', category: 'MARKETING', status: 'APPROVED',
  components: [{ type: 'BODY', text: 'Hola {{1}}, consulta {{2}}' }],
};

function setup(type: ChannelType = 'WHATSAPP') {
  const channel = { id: 'channel', tenantId: 'tenant', type, healthStatus: 'CONNECTED',
    metadata: { phoneNumberId: '123', wabaId: '456', accessToken: 'encrypted-fixture' } } as unknown as Channel;
  const conversation = { id: 'conversation', channel, contactPhone: '51000000000',
    lastInboundAt: new Date(Date.now() - 25 * 3600_000), agentEnabled: false };
  const prisma = {
    conversation: { findFirst: jest.fn().mockResolvedValue(conversation), update: jest.fn().mockResolvedValue({}) },
    message: { create: jest.fn().mockResolvedValue({ id: 'message' }) },
    $transaction: jest.fn(async (operations: Promise<unknown>[]) => Promise.all(operations)),
  };
  const meta = { listMessageTemplates: jest.fn().mockResolvedValue({ ok: true, templates: [approved] }),
    sendTemplateMessage: jest.fn().mockResolvedValue({ ok: true, messageId: 'wamid-fixture' }) };
  const events = { publish: jest.fn() };
  const service = new ConversationsService(
    prisma as never,
    {} as never,
    meta as never,
    {} as never,
    {} as never,
    {} as never,
    events as never,
    {} as never,
    {} as never,
    { recordIntervention: jest.fn() } as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, prisma, meta, conversation };
}

describe('WhatsApp operator templates', () => {
  it('scopes template listing to the authenticated tenant before contacting Meta', async () => {
    const { service, prisma, meta } = setup();
    prisma.conversation.findFirst.mockResolvedValue(null);
    await expect(service.listTemplates('other-tenant', 'conversation')).rejects.toThrow(NotFoundException);
    expect(prisma.conversation.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'conversation', tenantId: 'other-tenant' } }));
    expect(meta.listMessageTemplates).not.toHaveBeenCalled();
  });

  it('sends an approved WABA template after 24h with the exact language and variables without reopening free-form', async () => {
    const { service, prisma, meta, conversation } = setup();
    jest.spyOn(service, 'getById').mockResolvedValue(conversation as never);
    await service.sendOperatorTemplate('tenant', 'conversation', approved.id, ['Cliente', 'ABC']);
    expect(meta.listMessageTemplates).toHaveBeenCalledWith(expect.objectContaining({ wabaId: '456' }));
    expect(meta.sendTemplateMessage).toHaveBeenCalledWith(expect.objectContaining({ languageCode: 'es_PE', templateName: 'follow_up', bodyParameters: ['Cliente', 'ABC'] }));
    expect(prisma.message.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ body: 'Hola Cliente, consulta ABC', externalId: 'wamid-fixture' }) }));
    expect(prisma.conversation.update).toHaveBeenCalledWith({ where: { id: 'conversation' }, data: { markedUnattended: false } });
    expect(service.isWithinMessagingWindow(conversation.lastInboundAt)).toBe(false);
  });

  it.each(['missing', 'paused', 'variables', 'rejected', 'unconfirmed', 'no-phone', 'no-waba', 'unsupported', 'instagram'])('does not persist a false send: %s', async scenario => {
    const { service, prisma, meta, conversation } = setup(scenario === 'instagram' ? 'INSTAGRAM' : 'WHATSAPP');
    jest.spyOn(service, 'getById').mockResolvedValue(conversation as never);
    if (scenario === 'paused') meta.listMessageTemplates.mockResolvedValue({ ok: true, templates: [{ ...approved, status: 'PAUSED' }] });
    if (scenario === 'rejected') meta.sendTemplateMessage.mockResolvedValue({ ok: false, error: 'Meta 132001' } as never);
    if (scenario === 'unconfirmed') meta.sendTemplateMessage.mockResolvedValue({ ok: true } as never);
    if (scenario === 'no-phone') conversation.contactPhone = '';
    if (scenario === 'no-waba') conversation.channel.metadata = { phoneNumberId: '123', accessToken: 'fixture' };
    if (scenario === 'unsupported') meta.listMessageTemplates.mockResolvedValue({ ok: true, templates: [{ ...approved, components: [{ type: 'HEADER', format: 'IMAGE' }] }] });
    await expect(service.sendOperatorTemplate('tenant', 'conversation', scenario === 'missing' ? 'other-template' : approved.id,
      scenario === 'variables' ? [] : ['Cliente', 'ABC'])).rejects.toThrow(BadRequestException);
    expect(prisma.message.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('handles zero variables and named variables without inventing customer values', () => {
    const named = toMessageTemplate({ ...approved, parameter_format: 'NAMED', components: [{ type: 'BODY', text: '{{first_name}}: {{order}} ({{first_name}})' }] });
    expect(named.parameterNames).toEqual(['first_name', 'order']);
    expect(renderTemplateBody(named, ['Cliente', 'ABC'])).toBe('Cliente: ABC (Cliente)');
    expect(toMessageTemplate({ ...approved, components: [{ type: 'BODY', text: 'Hola' }] }).parameterNames).toEqual([]);
  });
});
