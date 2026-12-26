import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  Prisma,
  type MarketingTemplateDraft,
  type MarketingTemplateReviewStatus,
} from '@prisma/client';
import { createHash } from 'node:crypto';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { PrismaService } from '../prisma/prisma.service';
import { validateTemplateDraft } from './marketing-template-validation';
import {
  normalizeBindings,
  type DraftVariableBindingDto,
  type TemplateResolutionContextDto,
} from './marketing-variable-bindings';
import { checkVariableResolution } from './marketing-variable-resolution';
import {
  TEMPLATE_REVIEW_SIMULATOR,
  type TemplateReviewRequest,
  type TemplateReviewResult,
  type TemplateReviewSimulator,
} from './marketing-template-review';
import {
  isDynamicUrlExampleValid,
  toMetaTemplateCreatePayload,
} from './marketing-template-meta-payload';
import { resolveMarketingWhatsAppConnection } from './marketing-whatsapp-connection';

const draftFields = {
  id: true,
  name: true,
  language: true,
  requestedCategory: true,
  body: true,
  header: true,
  mediaHeader: true,
  otpButtonText: true,
  otpExpirationMinutes: true,
  footer: true,
  buttons: true,
  variableExamples: true,
  variableBindings: true,
  revision: true,
  updatedAt: true,
} satisfies Prisma.MarketingTemplateDraftSelect;

type DraftContent = Pick<
  MarketingTemplateDraft,
  'name' | 'language' | 'requestedCategory' | 'body'
> &
  Partial<
    Pick<
      MarketingTemplateDraft,
      | 'header'
      | 'mediaHeader'
      | 'footer'
      | 'otpButtonText'
      | 'otpExpirationMinutes'
    >
  > & {
    buttons?: {
      type: string;
      text: string;
      destination?: string;
      exampleSuffix?: string;
    }[];
    variableExamples?: { variable: string; value: string }[];
    variableBindings?: DraftVariableBindingDto[];
  };

@Injectable()
export class MarketingTemplateDraftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: PlanLimitsService,
    @Optional()
    @Inject(TEMPLATE_REVIEW_SIMULATOR)
    private readonly reviewSimulator?: TemplateReviewSimulator,
  ) {}

  async list(tenantId: string) {
    await this.assertAccess(tenantId);
    return this.prisma.marketingTemplateDraft.findMany({
      where: { tenantId },
      select: draftFields,
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
    });
  }

  async validate(tenantId: string, id: string) {
    await this.assertAccess(tenantId);
    return validateTemplateDraft(await this.readDraft(tenantId, id));
  }

  async simulateReview(
    tenantId: string,
    id: string,
    { channelId, revision }: TemplateReviewRequest,
  ): Promise<TemplateReviewResult> {
    await this.assertAccess(tenantId);
    const simulator = this.reviewSimulator;
    if (!simulator) {
      throw new ServiceUnavailableException(
        'La simulación de revisión no está habilitada.',
      );
    }

    const draft = await this.readDraft(tenantId, id);
    if (draft.revision !== revision) {
      throw new ConflictException(
        'El borrador cambió. Actualiza la lista antes de simular la revisión.',
      );
    }
    const validation = validateTemplateDraft(draft);
    if (!validation.valid) {
      throw new UnprocessableEntityException({
        message:
          'Corrige los errores de validación antes de simular la revisión.',
        issues: validation.issues,
      });
    }

    const { wabaId } = await resolveMarketingWhatsAppConnection(
      this.prisma,
      tenantId,
      channelId,
    );
    const account = { tenantId, wabaId };
    const submissionKey = createHash('sha256')
      .update(JSON.stringify([tenantId, wabaId, id, revision]))
      .digest('hex');
    const existing =
      await this.prisma.marketingTemplateReviewSubmission.findFirst({
        where: { tenantId, submissionKey },
        select: { status: true },
      });
    if (existing) {
      return {
        mode: 'SIMULATED',
        revision,
        simulationId: submissionKey,
        status: existing.status,
      };
    }
    const {
      name,
      language,
      requestedCategory,
      header,
      mediaHeader,
      otpButtonText,
      otpExpirationMinutes,
      variableBindings,
      body,
      footer,
      buttons,
      variableExamples,
    } = draft;
    const { parameterFormat } = validation;
    const capabilities = await simulator.capabilities(account).catch(() => {
      throw new BadGatewayException(
        'No pudimos comprobar las capacidades de la cuenta simulada.',
      );
    });
    if (
      !capabilities.categories.includes(requestedCategory) ||
      (mediaHeader &&
        !capabilities.mediaHeaderFormats?.includes(mediaHeader)) ||
      (parameterFormat &&
        !capabilities.parameterFormats.includes(parameterFormat)) ||
      (Array.isArray(buttons) &&
        ((buttons.length > 0 && !capabilities.textButtons) ||
          (!capabilities.dynamicUrlButtons &&
            buttons.some(
              (button) =>
                button &&
                typeof button === 'object' &&
                !Array.isArray(button) &&
                button.type === 'URL_DYNAMIC',
            ))))
    ) {
      throw new UnprocessableEntityException(
        'La cuenta simulada no admite la categoría o el formato del borrador.',
      );
    }

    const template = {
      name,
      language,
      requestedCategory,
      parameterFormat,
      header,
      ...(mediaHeader && { mediaHeader }),
      ...(requestedCategory === 'AUTHENTICATION' && {
        otpButtonText,
        otpExpirationMinutes,
        variableBindings,
      }),
      body,
      footer,
      buttons,
      variableExamples,
    };
    const requestSnapshot = toMetaTemplateCreatePayload(template);
    const status = await simulator
      .submit({
        account,
        submissionKey,
        template,
      })
      .catch(() => {
        throw new BadGatewayException(
          'No pudimos completar la revisión simulada.',
        );
      });
    await this.prisma.marketingTemplateReviewSubmission.createMany({
      data: {
        tenantId,
        wabaId,
        draftId: id,
        revision,
        submissionKey,
        mode: 'SIMULATED',
        status,
        requestSnapshot,
      },
      skipDuplicates: true,
    });
    const submission =
      await this.prisma.marketingTemplateReviewSubmission.findUniqueOrThrow({
        where: { tenantId_submissionKey: { tenantId, submissionKey } },
        select: { status: true },
      });
    return {
      mode: 'SIMULATED',
      revision,
      simulationId: submissionKey,
      status: submission.status,
    };
  }

  async listReviewSubmissions(tenantId: string, id: string) {
    await this.assertAccess(tenantId);
    return this.prisma.marketingTemplateReviewSubmission.findMany({
      where: { tenantId, draftId: id },
      select: {
        id: true,
        revision: true,
        mode: true,
        status: true,
        remoteTemplateId: true,
        submittedAt: true,
        reconciledAt: true,
      },
      orderBy: [{ submittedAt: 'desc' }, { id: 'asc' }],
    });
  }

  async reconcileReviewSubmission(
    tenantId: string,
    wabaId: string,
    submissionKey: string,
    status: MarketingTemplateReviewStatus,
    remoteTemplateId: string | null,
  ) {
    const updated =
      await this.prisma.marketingTemplateReviewSubmission.updateMany({
        where: {
          tenantId,
          wabaId,
          submissionKey,
          mode: 'REMOTE',
        },
        data: { status, remoteTemplateId, reconciledAt: new Date() },
      });
    return updated.count === 1;
  }

  private async readDraft(tenantId: string, id: string) {
    const draft = await this.prisma.marketingTemplateDraft.findFirst({
      where: { id, tenantId },
      select: draftFields,
    });
    if (!draft) {
      throw new NotFoundException('Borrador de plantilla no encontrado.');
    }
    return draft;
  }

  async checkResolution(
    tenantId: string,
    id: string,
    context: TemplateResolutionContextDto,
  ) {
    await this.assertAccess(tenantId);
    return this.prisma.$transaction(
      async (db) => {
        const draft = await db.marketingTemplateDraft.findFirst({
          where: { id, tenantId },
          select: {
            revision: true,
            header: true,
            body: true,
            variableBindings: true,
          },
        });
        if (!draft)
          throw new NotFoundException('Borrador de plantilla no encontrado.');
        if (draft.revision !== context.revision) {
          throw new ConflictException(
            'El borrador cambió. Actualiza la lista para comprobarlo.',
          );
        }
        return checkVariableResolution(db, tenantId, draft, context);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async save(
    tenantId: string,
    draft: DraftContent,
    current?: { id: string; revision: number },
  ) {
    await this.assertAccess(tenantId);
    if (
      draft.requestedCategory !== 'AUTHENTICATION' &&
      (draft.otpButtonText != null || draft.otpExpirationMinutes != null)
    ) {
      throw new BadRequestException(
        'Los ajustes del código solo se admiten en autenticación.',
      );
    }
    if (draft.mediaHeader && draft.header) {
      throw new BadRequestException(
        'Elige un encabezado de texto o multimedia.',
      );
    }
    for (const button of draft.buttons ?? []) {
      const destination = button.destination ?? '';
      if (button.type === 'URL_DYNAMIC') {
        if (
          !isDynamicUrlExampleValid(destination, button.exampleSuffix ?? '')
        ) {
          throw new BadRequestException(
            'Usa una URL HTTPS terminada en / y un ejemplo de sufijo con letras, números, guiones o guiones bajos.',
          );
        }
      } else if (button.exampleSuffix !== undefined) {
        throw new BadRequestException(
          'El ejemplo de sufijo solo se admite en enlaces dinámicos.',
        );
      }
      if (
        button.type === 'URL' &&
        (!URL.canParse(destination) ||
          new URL(destination).protocol !== 'https:' ||
          /[\s{}]/.test(destination))
      ) {
        throw new BadRequestException(
          'Usa una URL HTTPS fija para el botón de enlace.',
        );
      }
      if (
        button.type === 'PHONE_NUMBER' &&
        !/^\+[1-9]\d{6,14}$/.test(destination)
      ) {
        throw new BadRequestException(
          'Usa un número de teléfono con código internacional.',
        );
      }
      if (button.type === 'QUICK_REPLY' && destination) {
        throw new BadRequestException(
          'La respuesta rápida solo admite una etiqueta.',
        );
      }
    }
    const examples = draft.variableExamples;
    if (
      examples &&
      new Set(examples.map((example) => example.variable)).size !==
        examples.length
    ) {
      throw new BadRequestException('Usa un solo ejemplo por variable.');
    }
    const data = {
      name: draft.name,
      language: draft.language,
      requestedCategory: draft.requestedCategory,
      ...(draft.requestedCategory === 'AUTHENTICATION'
        ? {
            otpButtonText: draft.otpButtonText?.trim() ?? draft.otpButtonText,
            otpExpirationMinutes: draft.otpExpirationMinutes,
          }
        : { otpButtonText: null, otpExpirationMinutes: null }),
      body: draft.body,
      ...(draft.mediaHeader
        ? { header: null }
        : draft.header !== undefined && { header: draft.header || null }),
      ...(draft.header || draft.mediaHeader !== undefined
        ? { mediaHeader: draft.mediaHeader ?? null }
        : {}),
      ...(draft.footer !== undefined && { footer: draft.footer || null }),
      ...(draft.buttons !== undefined && {
        buttons: draft.buttons.map(
          ({ type, text, destination, exampleSuffix }) => ({
            type,
            text,
            ...(destination && { destination }),
            ...(exampleSuffix && { exampleSuffix }),
          }),
        ),
      }),
      ...(examples !== undefined && {
        variableExamples: examples.map(({ variable, value }) => ({
          variable,
          value,
        })),
      }),
      ...(draft.variableBindings !== undefined && {
        variableBindings: normalizeBindings(draft.variableBindings),
      }),
    };
    try {
      if (!current) {
        return await this.prisma.marketingTemplateDraft.create({
          data: { ...data, tenantId },
          select: draftFields,
        });
      }
      const where = { id: current.id, tenantId };
      const [updated] =
        await this.prisma.marketingTemplateDraft.updateManyAndReturn({
          where: { ...where, revision: current.revision },
          data: { ...data, revision: { increment: 1 } },
          select: draftFields,
        });
      if (updated) return updated;
      if (!(await this.prisma.marketingTemplateDraft.count({ where }))) {
        throw new NotFoundException('Borrador de plantilla no encontrado.');
      }
      throw new ConflictException(
        'El borrador cambió. Recarga la lista antes de editarlo.',
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Ya existe un borrador con ese nombre e idioma.',
        );
      }
      throw error;
    }
  }

  async remove(tenantId: string, id: string, revision: number) {
    await this.assertAccess(tenantId);
    if (
      !Number.isInteger(revision) ||
      revision < 1 ||
      revision > 2_147_483_647
    ) {
      throw new BadRequestException('La revisión del borrador no es válida.');
    }
    const where = { id, tenantId };
    const deleted = await this.prisma.marketingTemplateDraft.deleteMany({
      where: { ...where, revision },
    });
    if (deleted.count) return;
    if (!(await this.prisma.marketingTemplateDraft.count({ where }))) {
      throw new NotFoundException('Borrador de plantilla no encontrado.');
    }
    throw new ConflictException(
      'El borrador cambió. Actualiza la lista antes de eliminarlo.',
    );
  }

  private async assertAccess(tenantId: string) {
    if (!(await this.limits.canAccessMarketing(tenantId))) {
      throw new ForbiddenException(
        'Marketing requiere un plan activo desde Crece.',
      );
    }
    const tenant = await this.prisma.tenant.findFirst({
      where: { id: tenantId, suspendedAt: null },
      select: { id: true },
    });
    if (!tenant)
      throw new ForbiddenException('El comercio no está habilitado.');
  }
}
