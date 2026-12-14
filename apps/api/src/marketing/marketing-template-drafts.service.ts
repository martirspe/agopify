import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type MarketingTemplateDraft } from '@prisma/client';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { PrismaService } from '../prisma/prisma.service';
import { validateTemplateDraft } from './marketing-template-validation';
import {
  normalizeBindings,
  type DraftVariableBindingDto,
  type TemplateResolutionContextDto,
} from './marketing-variable-bindings';
import { checkVariableResolution } from './marketing-variable-resolution';

const draftFields = {
  id: true,
  name: true,
  language: true,
  requestedCategory: true,
  body: true,
  header: true,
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
  Partial<Pick<MarketingTemplateDraft, 'header' | 'footer'>> & {
    buttons?: { type: string; text: string; destination?: string }[];
    variableExamples?: { variable: string; value: string }[];
    variableBindings?: DraftVariableBindingDto[];
  };

@Injectable()
export class MarketingTemplateDraftsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: PlanLimitsService,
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
    const draft = await this.prisma.marketingTemplateDraft.findFirst({
      where: { id, tenantId },
      select: draftFields,
    });
    if (!draft) {
      throw new NotFoundException('Borrador de plantilla no encontrado.');
    }
    return validateTemplateDraft(draft);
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
    for (const button of draft.buttons ?? []) {
      const destination = button.destination ?? '';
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
      body: draft.body,
      ...(draft.header !== undefined && { header: draft.header || null }),
      ...(draft.footer !== undefined && { footer: draft.footer || null }),
      ...(draft.buttons !== undefined && {
        buttons: draft.buttons.map(({ type, text, destination }) => ({
          type,
          text,
          ...(destination && { destination }),
        })),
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
