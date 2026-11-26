import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Transactional account mail. Preview never exposes recovery capabilities in logs or responses. */
@Injectable()
export class AuthEmailService {
  private readonly logger = new Logger(AuthEmailService.name);
  private readonly ses: SESv2Client;
  constructor(private readonly config: ConfigService) {
    this.ses = new SESv2Client({
      region:
        config.get<string>('SES_REGION') ||
        config.get<string>('AWS_REGION') ||
        'us-east-1',
    });
  }

  get available(): boolean {
    return this.config.get<string>('EMAIL_MODE') === 'live';
  }

  async send(
    to: string,
    purpose: 'reset' | 'verify',
    token: string,
  ): Promise<void> {
    if (!this.available)
      throw new ServiceUnavailableException(
        'El envío de correos no está disponible en este momento.',
      );
    const origin = this.config
      .get<string>('CORS_ORIGIN', 'http://localhost:4200')
      .split(',')[0]
      .trim();
    const title =
      purpose === 'reset' ? 'Restablece tu contraseña' : 'Confirma tu correo';
    const description =
      purpose === 'reset'
        ? 'El enlace vence en 20 minutos y se puede usar una sola vez. Si no lo solicitaste, ignora este correo.'
        : 'Confirma este correo para proteger tu cuenta de Agopify. El enlace vence en 24 horas.';
    const url = `${origin}/auth/${purpose === 'reset' ? 'reset-password' : 'verify-email'}#token=${token}`;
    const text = `${title}\n\n${description}\n\n${url}\n\nAgopify`;
    const html = `<h1>${title}</h1><p>${description}</p><p><a href="${escapeHtml(url)}">${title}</a></p><p>Agopify</p>`;
    await this.deliver(to, purpose, title, text, html);
  }

  async sendCode(
    to: string,
    purpose: 'login-code' | 'signup-code' | 'verify-code',
    code: string,
  ): Promise<void> {
    const title =
      purpose === 'login-code'
        ? 'Tu código para entrar a Agopify'
        : 'Confirma tu correo en Agopify';
    const description =
      'Este código vence en 10 minutos y se puede usar una sola vez. Si no lo solicitaste, ignora este correo.';
    await this.deliver(
      to,
      purpose,
      title,
      `${title}\n\n${code}\n\n${description}`,
      `<h1>${title}</h1><p>Tu código es:</p><p style="font-family:monospace;font-size:32px;letter-spacing:6px">${escapeHtml(code)}</p><p>${description}</p>`,
    );
  }

  private async deliver(
    to: string,
    purpose: string,
    title: string,
    text: string,
    html: string,
  ): Promise<void> {
    if (!this.available)
      throw new ServiceUnavailableException(
        'No pudimos enviar el correo. Inténtalo más tarde o usa tu contraseña.',
      );
    const from = this.config.getOrThrow<string>('EMAIL_FROM');
    try {
      if (this.config.get<string>('EMAIL_PROVIDER', 'ses') === 'resend') {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.config.getOrThrow<string>('RESEND_API_KEY')}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from,
            to: [to],
            subject: `${title} · Agopify`,
            html,
            text,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (!response.ok) throw new Error('EmailDeliveryError');
      } else {
        await this.ses.send(
          new SendEmailCommand({
            FromEmailAddress: from,
            Destination: { ToAddresses: [to] },
            ConfigurationSetName:
              this.config.get<string>('SES_CONFIGURATION_SET') || undefined,
            Content: {
              Simple: {
                Subject: { Data: `${title} · Agopify`, Charset: 'UTF-8' },
                Body: {
                  Html: { Data: html, Charset: 'UTF-8' },
                  Text: { Data: text, Charset: 'UTF-8' },
                },
              },
            },
            EmailTags: [{ Name: 'kind', Value: `auth-${purpose}` }],
          }),
          { abortSignal: AbortSignal.timeout(8000) },
        );
      }
    } catch {
      this.logger.warn('Account email delivery failed');
      throw new ServiceUnavailableException(
        'No pudimos enviar el correo. Inténtalo más tarde.',
      );
    }
  }
}
