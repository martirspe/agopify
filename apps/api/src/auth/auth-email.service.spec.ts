import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { ConfigService } from '@nestjs/config';
import { AuthEmailService } from './auth-email.service';

describe('Transactional account mail', () => {
  afterEach(() => jest.restoreAllMocks());
  it('does not expose recovery tokens when delivery is unconfigured', async () => {
    const send = jest.spyOn(SESv2Client.prototype, 'send');
    const service = new AuthEmailService(new ConfigService({ EMAIL_MODE: 'preview' }));
    expect(service.available).toBe(false);
    await expect(service.send('recipient@example.test', 'reset', 'synthetic-token')).rejects.toThrow('no está disponible');
    expect(send).not.toHaveBeenCalled();
  });
  it('sends both HTML and text using only the configured console origin and a fragment capability', async () => {
    const send = jest.spyOn(SESv2Client.prototype, 'send').mockImplementation(async () => ({}));
    const service = new AuthEmailService(new ConfigService({ EMAIL_MODE: 'live', EMAIL_FROM: 'Agopify <access@example.test>', CORS_ORIGINS: 'https://app.example.test', SES_REGION: 'us-east-1', SES_CONFIGURATION_SET: 'transactional' }));
    await service.send('recipient@example.test', 'reset', 'a'.repeat(96));
    const command = send.mock.calls[0][0] as SendEmailCommand;
    expect(command.input.Content?.Simple?.Body?.Text?.Data).toContain('https://app.example.test/auth/reset-password#token=');
    expect(command.input.Content?.Simple?.Body?.Html?.Data).toContain('20 minutos');
    expect(command.input.Content?.Simple?.Subject?.Data).toBe('Restablece tu contraseña');
    expect(command.input.ConfigurationSetName).toBe('transactional');
    expect(command.input.FromEmailAddress).toBe('Agopify <access@example.test>');
  });

  it('uses a concise professional subject for verification codes', async () => {
    const send = jest.spyOn(SESv2Client.prototype, 'send').mockImplementation(async () => ({}));
    const service = new AuthEmailService(new ConfigService({ EMAIL_MODE: 'live', EMAIL_FROM: 'Agopify <access@example.test>', SES_REGION: 'us-east-1' }));
    await service.sendCode('recipient@example.test', 'verify-code', '123456');
    const command = send.mock.calls[0][0] as SendEmailCommand;
    expect(command.input.Content?.Simple?.Subject?.Data).toBe('Verifica tu correo');
  });

  it('distinguishes first-password links and sends change notices without credential material', async () => {
    const send = jest.spyOn(SESv2Client.prototype, 'send').mockImplementation(async () => ({}));
    const service = new AuthEmailService(new ConfigService({ EMAIL_MODE: 'live', EMAIL_FROM: 'Agopify <access@example.test>', CORS_ORIGINS: 'https://app.example.test', SES_REGION: 'us-east-1' }));
    await service.send('recipient@example.test', 'reset', 'a'.repeat(96), true);
    expect((send.mock.calls[0][0] as SendEmailCommand).input.Content?.Simple?.Subject?.Data).toBe('Establece tu contraseña');
    expect(await service.passwordChanged('recipient@example.test')).toBe(true);
    const text = (send.mock.calls[1][0] as SendEmailCommand).input.Content?.Simple?.Body?.Text?.Data;
    expect(text).toContain('/auth/forgot-password');
    expect(text).not.toContain('#token=');
    expect(text).not.toContain('a'.repeat(96));
  });
  it('does not report a credential change as failed when its notification cannot be sent', async () => {
    const service = new AuthEmailService(new ConfigService({ EMAIL_MODE: 'preview' }));
    expect(await service.passwordChanged('recipient@example.test')).toBe(false);
  });
});
