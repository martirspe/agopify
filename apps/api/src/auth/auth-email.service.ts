import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { emailButton, emailEscape, emailLayout } from '../common/email-template';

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
    firstPassword = false,
  ): Promise<void> {
    if (!this.available)
      throw new ServiceUnavailableException(
        'El envío de correos no está disponible en este momento.',
      );
    const origin = this.config
      .get<string>('CORS_ORIGINS', 'http://localhost:4200')
      .split(',')[0]
      .trim();
    const title =
      purpose === 'reset' ? firstPassword ? 'Establece tu contraseña' : 'Restablece tu contraseña' : 'Confirma tu correo';
    const description =
      purpose === 'reset'
        ? 'El enlace vence en 20 minutos y se puede usar una sola vez. Si no lo solicitaste, ignora este correo.'
        : 'Confirma este correo para proteger tu cuenta de Agopify. El enlace vence en 24 horas.';
    const url = `${origin}/auth/${purpose === 'reset' ? 'reset-password' : 'verify-email'}#token=${token}`;
    const text = `${title}\n\n${description}\n\n${url}\n\nAgopify`;
    const html = emailLayout('Agopify', 'Seguridad de tu cuenta', title,
      `<p style="margin:0 0 16px">${description}</p>${emailButton(title, url)}<p style="margin:0 0 8px;color:#586174;font-size:13px">Si el botón no funciona, copia este enlace en tu navegador:</p><p style="margin:0;overflow-wrap:anywhere;font-size:13px"><a href="${emailEscape(url)}" style="color:#315fbe">${emailEscape(url)}</a></p>`,
      'Este correo se envió para proteger tu cuenta de Agopify. Nunca compartas el enlace.', description);
    await this.deliver(to, purpose, title, text, html);
  }

  async sendCode(
    to: string,
    purpose: 'login-code' | 'signup-code' | 'verify-code' | 'account-password',
    code: string,
  ): Promise<void> {
    const title = purpose === 'account-password' ? 'Confirma la creación de tu contraseña' : purpose === 'login-code' ? 'Código de acceso' : 'Verifica tu correo';
    const description =
      'Este código vence en 10 minutos y se puede usar una sola vez. Si no lo solicitaste, ignora este correo.';
    await this.deliver(
      to,
      purpose,
      title,
      `${title}\n\n${code}\n\n${description}`,
      emailLayout('Agopify', 'Seguridad de tu cuenta', title,
        `<p style="margin:0 0 16px">Ingresa este código para continuar:</p><p style="margin:0 0 22px;padding:18px;background:#F7F8FA;border:1px solid #e5e8ee;border-radius:10px;font-family:monospace;font-size:30px;font-weight:700;letter-spacing:6px;text-align:center">${escapeHtml(code)}</p><p style="margin:0">${description}</p>`,
        'Agopify nunca te pedirá este código por mensaje o llamada.', description),
    );
  }

  /** The credential change is already committed; delivery failure must not undo or misreport it. */
  async passwordChanged(to: string): Promise<boolean> {
    const title = 'La contraseña de tu cuenta cambió';
    const origin = this.config.get<string>('CORS_ORIGINS', 'http://localhost:4200').split(',')[0].trim();
    const description = 'Se estableció una nueva contraseña para tu cuenta de Agopify. Si no fuiste tú, recupera el acceso y revisa tus sesiones abiertas.';
    try {
      await this.deliver(to, 'password-changed', title,
        `${description}\n\n${origin}/auth/forgot-password`,
        emailLayout('Agopify', 'Seguridad de tu cuenta', title,
          `<p style="margin:0 0 16px">${description}</p>${emailButton('Recuperar mi cuenta', `${origin}/auth/forgot-password`)}`,
          'Nunca compartas tu contraseña ni tus códigos de acceso.', description));
      return true;
    } catch { return false; }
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
            subject: title,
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
                Subject: { Data: title, Charset: 'UTF-8' },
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
