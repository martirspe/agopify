import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MANAGER_ROLES } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { MarketingCampaignService } from '../marketing/marketing-campaign.service';
import { MarketingService } from '../marketing/marketing.service';

const commands = {
  'herramientas de marketing': 'help',
  'resumen de marketing': 'overview',
  'resultados de marketing': 'dashboard',
  'borradores de campana': 'drafts',
} as const;

type MarketingTool = (typeof commands)[keyof typeof commands];
type AuditOutcome =
  | 'ROLE_DENIED'
  | 'DISABLED'
  | 'PLAN_DENIED'
  | 'UNSUPPORTED'
  | 'COMPLETED'
  | 'FAILED';

@Injectable()
export class AgoMarketingTools {
  private readonly logger = new Logger(AgoMarketingTools.name);

  constructor(
    private readonly config: ConfigService,
    private readonly marketing: MarketingService,
    private readonly campaigns: MarketingCampaignService,
  ) {}

  async reply(user: AuthUserPayload, prompt: string) {
    const command = prompt
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .trim()
      .replace(/^[¿¡]+|[?.!]+$/g, '')
      .replace(/\s+/g, ' ');
    const tool = Object.hasOwn(commands, command)
      ? commands[command as keyof typeof commands]
      : null;
    const status = 'Ago Marketing · Asistencia';
    const audit = (outcome: AuditOutcome) => {
      const entry = {
        mode: 'ASSISTANCE',
        tool,
        tenantId: user.tenantId,
        userId: user.userId,
        outcome,
      };
      if (outcome === 'FAILED') this.logger.warn(entry);
      else this.logger.log(entry);
    };
    const denied = (text: string) => ({
      text,
      status,
      bullets: [],
      actions: [],
    });
    if (!MANAGER_ROLES.includes(user.membershipRole)) {
      audit('ROLE_DENIED');
      return denied(
        'Solo el dueño o un administrador puede usar estas herramientas.',
      );
    }
    if (
      this.config.get<string>('MARKETING_AGO_ASSISTANCE_ENABLED') === 'false'
    ) {
      audit('DISABLED');
      return denied('La asistencia de Ago en Marketing está desactivada.');
    }
    try {
      const overview = await this.marketing.overview(user.tenantId);
      if (!overview.enabled) {
        audit('PLAN_DENIED');
        return denied('Tu plan no incluye Marketing.');
      }
      const result = await this.run(
        tool ?? 'help',
        user.tenantId,
        overview.whatsapp.connectedSenders,
      );
      audit(tool ? 'COMPLETED' : 'UNSUPPORTED');
      return {
        ...result,
        text: tool
          ? result.text
          : 'Elige una consulta de Marketing. Revisa y guarda los cambios desde el editor correspondiente.',
        status,
        actions: [
          { id: 'marketing', label: 'Abrir Marketing', link: '/marketing' },
        ],
      };
    } catch (error) {
      audit('FAILED');
      throw error;
    }
  }

  private async run(
    tool: MarketingTool,
    tenantId: string,
    connectedSenders: number,
  ) {
    switch (tool) {
      case 'help':
        return {
          text: 'Puedes pedirle a Ago estas consultas de Marketing.',
          bullets: [
            'Resumen de marketing',
            'Resultados de marketing',
            'Borradores de campaña',
          ],
        };
      case 'overview':
        return {
          text: `Emisores de WhatsApp conectados en tu comercio: ${connectedSenders}.`,
          bullets: ['Envíos de Marketing desactivados.'],
        };
      case 'dashboard': {
        const report = await this.marketing.dashboard(tenantId);
        return {
          text: 'Resultados de los últimos 30 días con atribución directa.',
          bullets: [
            `Simulaciones completadas: ${report.simulations.completed}. Bloqueadas: ${report.simulations.blocked}.`,
            ...report.totals.map(
              (row) =>
                `${row.currency} · ${row.orders} pedidos, ${row.conversions} conversiones, ${(row.netCents / 100).toFixed(2)} de ingresos netos.`,
            ),
          ],
        };
      }
      case 'drafts': {
        const drafts = (await this.campaigns.list(tenantId, 1)).filter(
          (campaign) => campaign.status === 'DRAFT',
        );
        return {
          text: `Borradores entre las 25 campañas actualizadas más recientemente: ${drafts.length}.`,
          bullets: drafts.slice(0, 5).map((campaign) => campaign.name),
        };
      }
    }
  }
}
