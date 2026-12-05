import { createHmac } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ConversationsService } from '../conversations/conversations.service';
import type { PrismaService } from '../prisma/prisma.service';
import { ChannelsService } from './channels.service';
import type { MetaInstagramClient } from './meta-instagram.client';
import type { MetaWhatsAppClient } from './meta-whatsapp.client';

function service(env: Record<string, string>, ingestInboundWhatsApp = jest.fn()) {
  // A plain lookup: ConfigService would let the real process.env (NODE_ENV=test) win.
  const config = { get: (key: string) => env[key] } as unknown as ConfigService;
  return new ChannelsService(
    {} as PrismaService,
    config,
    { ingestInboundWhatsApp } as unknown as ConversationsService,
    {} as MetaWhatsAppClient,
    {} as MetaInstagramClient,
  );
}

const sign = (secret: string, body: Buffer) =>
  `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

describe('ChannelsService.assertMetaSignature', () => {
  const body = Buffer.from('{"entry":[{"changes":[{"value":{"text":"\\u00bfHola?"}}]}]}');

  it('accepts a signature computed over the exact raw bytes', () => {
    const channels = service({ META_APP_SECRET: 'app-secret', NODE_ENV: 'production' });
    expect(() => channels.assertMetaSignature(body, sign('app-secret', body))).not.toThrow();
  });

  it('rejects a wrong, missing or re-serialized signature', () => {
    const channels = service({ META_APP_SECRET: 'app-secret', NODE_ENV: 'production' });
    const reserialized = Buffer.from(JSON.stringify(JSON.parse(body.toString())));
    expect(() => channels.assertMetaSignature(body, sign('other', body))).toThrow(UnauthorizedException);
    expect(() => channels.assertMetaSignature(body, undefined)).toThrow(UnauthorizedException);
    expect(() => channels.assertMetaSignature(undefined, sign('app-secret', body))).toThrow(
      UnauthorizedException,
    );
    expect(() => channels.assertMetaSignature(body, sign('app-secret', reserialized))).toThrow(
      UnauthorizedException,
    );
  });

  it('fails closed in production when the app secret is missing', () => {
    expect(() => service({ NODE_ENV: 'production' }).assertMetaSignature(body)).toThrow(
      UnauthorizedException,
    );
    expect(() => service({ NODE_ENV: 'development' }).assertMetaSignature(body)).not.toThrow();
  });
});

describe('WhatsApp audio ingress', () => {
  it('forwards audio once per notification through the resolved manual channel and skips incomplete audio', async () => {
    const ingest = jest.fn().mockResolvedValue({ buffered: true });
    const channels = service({}, ingest);
    const connection = { tenantId: 'tenant', channelId: 'channel', phoneNumberId: '123', wabaId: '456' };
    const change = {
      field: 'messages',
      value: {
        metadata: { phone_number_id: '123' },
        messages: [
          { type: 'audio', id: 'wamid.voice', from: '51000000000', audio: { id: '789' } },
          { type: 'audio', id: 'wamid.incomplete', from: '51000000000' },
        ],
      },
    };
    const result = await channels.handleMetaWebhook({
      entry: [{ id: 'other-waba', changes: [change] }, { id: '456', changes: [change] }],
    }, connection);
    expect(result.processed).toBe(1);
    expect(ingest).toHaveBeenCalledTimes(1);
    expect(ingest).toHaveBeenCalledWith(expect.objectContaining({
      tenantId: 'tenant', channelId: 'channel', phoneNumberId: '123',
      audioMediaId: '789', externalMessageId: 'wamid.voice',
    }));
  });
});
