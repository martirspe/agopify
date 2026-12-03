import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { AuthActionsService } from '../auth/auth-actions.service';
import { PlatformAuditService } from './platform-audit.service';
import { PrismaService } from '../prisma/prisma.service';
import { PlanLimitsService } from '../billing/plan-limits.service';
import {
  PLAN_CATALOG,
  PLAN_TRIAL_DAYS,
  PREPAY_OPTIONS,
  TRIAL_PLAN,
  getPlanDefinition,
  isPurchasable,
  prepayTotalCents,
  resolvePlanState,
} from '../billing/plan-catalog';
import { addPlanMonths, planPeriodStart } from '../billing/plan-period';
import { applyOperatorChange } from './platform-operators';
import {
  PlatformActivationDto,
  PlatformListDto,
  PlatformOperatorDto,
  PlatformSuspensionDto,
  PlatformTrialDto,
} from './platform-operations.dto';

const DAY_MS = 24 * 60 * 60 * 1000;
const OVERVIEW_REGISTRATION_DAYS = 30;
const OVERVIEW_EXPIRATION_DAYS = 7;
const expirationWindowEnd = (now: Date) =>
  new Date(now.getTime() + OVERVIEW_EXPIRATION_DAYS * DAY_MS);
const tenantSelect = {
  id: true,
  name: true,
  slug: true,
  planTier: true,
  planTrial: true,
  planExpiresAt: true,
  suspendedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TenantSelect;
const paymentSelect = {
  id: true,
  tenantId: true,
  provider: true,
  status: true,
  amountCents: true,
  currency: true,
  externalId: true,
  planTier: true,
  planMonths: true,
  createdAt: true,
} satisfies Prisma.PaymentSelect;

@Injectable()
export class PlatformOperationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: PlanLimitsService,
    private readonly actions: AuthActionsService,
    private readonly auditLog: PlatformAuditService,
  ) {}

  async overview() {
    const now = new Date();
    const [total, suspended, trials, active, activity] = await Promise.all([
      this.prisma.tenant.count(),
      this.prisma.tenant.count({ where: { suspendedAt: { not: null } } }),
      this.prisma.tenant.count({
        where: {
          suspendedAt: null,
          planTrial: true,
          planExpiresAt: { gt: now },
        },
      }),
      this.prisma.tenant.count({
        where: {
          suspendedAt: null,
          planTrial: false,
          OR: [{ planExpiresAt: null }, { planExpiresAt: { gt: now } }],
        },
      }),
      this.overviewActivity(now),
    ]);
    return {
      total,
      suspended,
      trials,
      active,
      expired: total - suspended - trials - active,
      ...activity,
    };
  }

  private async overviewActivity(now: Date) {
    const expiresThrough = expirationWindowEnd(now);
    const rows = await this.prisma.$queryRaw<{
      dayOffset: number;
      date: string;
      registrations: number;
      expirations: number;
    }[]>`
      WITH bounds AS (
        SELECT
          ${now.toISOString()}::timestamptz AT TIME ZONE 'UTC' AS current_utc,
          ${expiresThrough.toISOString()}::timestamptz AT TIME ZONE 'UTC' AS end_utc,
          (${now.toISOString()}::timestamptz AT TIME ZONE 'America/Lima')::date AS today
      ),
      registrations AS (
        SELECT
          ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Lima')::date AS day,
          count(*)::integer AS count
        FROM "Tenant", bounds
        WHERE "createdAt" >= (
          (today - ${OVERVIEW_REGISTRATION_DAYS - 1}::integer)::timestamp
          AT TIME ZONE 'America/Lima' AT TIME ZONE 'UTC'
        )
          AND "createdAt" <= current_utc
        GROUP BY 1
      ),
      expirations AS (
        SELECT
          ("planExpiresAt" AT TIME ZONE 'UTC' AT TIME ZONE 'America/Lima')::date AS day,
          count(*)::integer AS count
        FROM "Tenant", bounds
        WHERE "suspendedAt" IS NULL AND "planExpiresAt" > current_utc AND "planExpiresAt" <= end_utc
        GROUP BY 1
      )
      SELECT
        day_offset AS "dayOffset",
        to_char(today + day_offset, 'YYYY-MM-DD') AS date,
        coalesce(registrations.count, 0) AS registrations,
        coalesce(expirations.count, 0) AS expirations
      FROM bounds
      CROSS JOIN generate_series(${1 - OVERVIEW_REGISTRATION_DAYS}::integer, ${OVERVIEW_EXPIRATION_DAYS}::integer)
        AS offsets(day_offset)
      LEFT JOIN registrations ON registrations.day = today + day_offset
      LEFT JOIN expirations ON expirations.day = today + day_offset
      ORDER BY day_offset
    `;
    const expirationsByDay = rows
      .filter(({ dayOffset }) => dayOffset >= 0)
      .map(({ date, expirations }) => ({ date, count: expirations }));
    return {
      expiring: expirationsByDay.reduce((total, { count }) => total + count, 0),
      expirationsByDay,
      registrationsByDay: rows
        .filter(({ dayOffset }) => dayOffset <= 0)
        .map(({ date, registrations }) => ({ date, count: registrations })),
    };
  }

  async tenants(query: PlatformListDto) {
    const now = new Date();
    const where: Prisma.TenantWhereInput = {
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { slug: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.state === 'suspended'
        ? { suspendedAt: { not: null } }
        : query.state
          ? { suspendedAt: null }
          : {}),
      ...(query.state === 'expired' ? { planExpiresAt: { lte: now } } : {}),
      ...(query.state === 'expiring' ? { planExpiresAt: { gt: now, lte: expirationWindowEnd(now) } } : {}),
      ...(query.state === 'trial'
        ? { planTrial: true, planExpiresAt: { gt: now } }
        : {}),
      ...(query.state === 'active'
        ? {
            planTrial: false,
            AND: [
              { OR: [{ planExpiresAt: null }, { planExpiresAt: { gt: now } }] },
            ],
          }
        : {}),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.tenant.count({ where }),
      this.prisma.tenant.findMany({
        where,
        select: tenantSelect,
        orderBy: [
          query.state === 'expiring' ? { planExpiresAt: 'asc' } : { createdAt: 'desc' },
          { id: 'desc' },
        ],
        skip: (query.page - 1) * 25,
        take: 25,
      }),
    ]);
    return {
      total,
      page: query.page,
      pageSize: 25,
      items: items.map((item) => ({
        ...item,
        planStatus: resolvePlanState(item).status,
      })),
    };
  }

  async detail(id: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id },
      select: {
        ...tenantSelect,
        channels: { select: { id: true, type: true, healthStatus: true } },
      },
    });
    if (!tenant) throw new NotFoundException('Negocio no encontrado.');
    const now = new Date();
    const currentPlan = tenant.planTrial ? TRIAL_PLAN : tenant.planTier;
    return {
      ...tenant,
      usage: await this.limits.getUsage(id),
      plans: PLAN_CATALOG.map((plan) => {
        const start = planPeriodStart(tenant, plan.id, now);
        return {
          id: plan.id,
          name: plan.name,
          priceCents: plan.priceCents,
          extendsCurrent: start !== now,
          replacesCurrent: plan.id !== currentPlan && (!tenant.planExpiresAt || tenant.planExpiresAt > now),
          periods: PREPAY_OPTIONS.map((option) => ({
            ...option,
            expiresAt: addPlanMonths(start, option.months),
            totalCents: isPurchasable(plan) ? prepayTotalCents(plan.priceCents, option) : null,
          })),
        };
      }),
      periods: PREPAY_OPTIONS,
      trial: {
        planName: getPlanDefinition(TRIAL_PLAN).name,
        days: PLAN_TRIAL_DAYS,
        ...this.trialPeriod(tenant, now),
      },
    };
  }

  async members(tenantId: string) {
    return this.prisma.membership.findMany({
      where: { tenantId, user: { platformRole: null } },
      select: { role: true, user: { select: { id: true, fullName: true, email: true, passwordLoginEnabled: true, emailVerifiedAt: true } } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async recoverMember(actorUserId: string, tenantId: string, userId: string, reason: string) {
    const member = await this.prisma.membership.findFirst({
      where: { tenantId, userId, user: { platformRole: null } },
      select: { user: { select: { email: true } } },
    });
    if (!member) throw new NotFoundException('La cuenta no pertenece a este negocio o no admite esta operación.');
    const entry = { actorUserId, targetTenantId: tenantId, targetUserId: userId };
    await this.auditLog.record({ ...entry, action: 'account.recovery.requested', metadata: { reasonHash: createHash('sha256').update(reason).digest('hex') } });
    try {
      const result = await this.actions.administrativeReset(member.user.email, { userId, tenantId });
      await this.auditLog.record({ ...entry, action: 'account.recovery.sent' });
      return result;
    } catch (error) {
      await this.auditLog.record({ ...entry, action: 'account.recovery.failed' });
      throw error;
    }
  }

  async payments(query: PlatformListDto, tenantId?: string) {
    const where: Prisma.PaymentWhereInput = {
      flow: 'BILLING_SUBSCRIPTION',
      ...(tenantId ? { tenantId } : {}),
      ...(query.q
        ? {
            tenant: {
              OR: [
                { name: { contains: query.q, mode: 'insensitive' } },
                { slug: { contains: query.q, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };
    const [total, items] = await this.prisma.$transaction([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        select: {
          ...paymentSelect,
          tenant: { select: { name: true, slug: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 25,
        skip: (query.page - 1) * 25,
      }),
    ]);
    return { total, items, page: query.page, pageSize: 25 };
  }

  async activate(
    actorUserId: string,
    tenantId: string,
    dto: PlatformActivationDto,
  ) {
    if (dto.kind === 'transfer' && dto.amountCents <= 0)
      throw new BadRequestException(
        'El importe recibido debe ser mayor que cero.',
      );
    if (dto.kind === 'courtesy' && dto.amountCents !== 0)
      throw new BadRequestException('Una cortesía no registra ingresos.');
    if (new Date(dto.paidAt).getTime() > Date.now())
      throw new BadRequestException('La fecha del pago no puede ser futura.');
    const key = `platform:${dto.kind}:${createHash('sha256').update(dto.reference).digest('hex')}`;
    return this.serial(async (tx) => {
      const existing = await tx.payment.findUnique({
        where: { idempotencyKey: key },
        select: paymentSelect,
      });
      if (existing) {
        if (
          existing.tenantId === tenantId &&
          existing.planTier === dto.planTier &&
          existing.planMonths === dto.months &&
          existing.amountCents === dto.amountCents &&
          existing.currency === dto.currency
        )
          return { payment: existing, duplicate: true };
        throw new ConflictException(
          'Esta referencia ya se registró con otros datos. Revisa el historial.',
        );
      }
      const tenant = await this.activationTenant(tx, tenantId, dto.expectedUpdatedAt);
      const now = new Date();
      const start = planPeriodStart(tenant, dto.planTier, now);
      const expiresAt = addPlanMonths(start, dto.months);
      const payment = await tx.payment.create({
        data: {
          tenantId,
          flow: 'BILLING_SUBSCRIPTION',
          provider: dto.kind === 'transfer' ? 'bank_transfer' : 'courtesy',
          status: 'SUCCEEDED',
          amountCents: dto.amountCents,
          currency: dto.currency,
          externalId: dto.reference,
          idempotencyKey: key,
          planTier: dto.planTier,
          planMonths: dto.months,
          rawPayload: { paidAt: dto.paidAt, reason: dto.reason },
        },
        select: paymentSelect,
      });
      await tx.tenant.update({
        where: { id: tenantId },
        data: {
          planTier: dto.planTier,
          planTrial: false,
          planExpiresAt: expiresAt,
        },
      });
      await tx.platformAuditLog.create({
        data: {
          actorUserId,
          action:
            dto.kind === 'transfer'
              ? 'billing.transfer_recorded'
              : 'billing.courtesy_granted',
          targetTenantId: tenantId,
          metadata: {
            paymentId: payment.id,
            from: tenant.planTier,
            to: dto.planTier,
            months: dto.months,
            amountCents: dto.amountCents,
            reason: dto.reason,
            expiresAt: expiresAt.toISOString(),
          },
        },
      });
      return { payment, expiresAt, duplicate: false };
    });
  }

  async activateTrial(actorUserId: string, tenantId: string, dto: PlatformTrialDto) {
    return this.serial(async (tx) => {
      const tenant = await this.activationTenant(tx, tenantId, dto.expectedUpdatedAt);
      const now = new Date();
      if (resolvePlanState(tenant, now).status === 'ACTIVE') {
        throw new ConflictException('El negocio ya tiene un plan activo.');
      }

      const { expiresAt } = this.trialPeriod(tenant, now);
      await tx.tenant.update({
        where: { id: tenantId },
        data: { planTier: TRIAL_PLAN, planTrial: true, planExpiresAt: expiresAt },
      });
      await tx.platformAuditLog.create({
        data: {
          actorUserId,
          targetTenantId: tenantId,
          action: 'billing.trial_granted',
          metadata: { days: PLAN_TRIAL_DAYS, expiresAt: expiresAt.toISOString(), reason: dto.reason },
        },
      });
      return { expiresAt };
    });
  }

  private trialPeriod(tenant: { planTrial: boolean; planExpiresAt: Date | null }, now: Date) {
    const end = tenant.planExpiresAt;
    const start = tenant.planTrial && end && end > now ? end : now;
    return {
      extendsCurrent: start !== now,
      expiresAt: new Date(start.getTime() + PLAN_TRIAL_DAYS * DAY_MS),
    };
  }

  private async activationTenant(
    tx: Prisma.TransactionClient,
    tenantId: string,
    expectedUpdatedAt: string,
  ) {
    const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
    if (!tenant) throw new NotFoundException('Negocio no encontrado.');
    if (tenant.updatedAt.toISOString() !== new Date(expectedUpdatedAt).toISOString()) {
      throw new ConflictException(
        'La suscripción cambió. Actualiza y revisa la operación antes de confirmar.',
      );
    }
    if (tenant.suspendedAt) {
      throw new ConflictException('Reactiva el negocio antes de habilitar su plan.');
    }
    return tenant;
  }

  async suspend(
    actorUserId: string,
    tenantId: string,
    dto: PlatformSuspensionDto,
  ) {
    return this.serial(async (tx) => {
      const tenant = await tx.tenant.findUnique({
        where: { id: tenantId },
        select: { suspendedAt: true },
      });
      if (!tenant) throw new NotFoundException('Negocio no encontrado.');
      if (!!tenant.suspendedAt === dto.suspended) return { changed: false };
      await tx.tenant.update({
        where: { id: tenantId },
        data: { suspendedAt: dto.suspended ? new Date() : null },
      });
      await tx.platformAuditLog.create({
        data: {
          actorUserId,
          targetTenantId: tenantId,
          action: dto.suspended ? 'tenant.suspended' : 'tenant.reactivated',
          metadata: { reason: dto.reason },
        },
      });
      return { changed: true };
    });
  }

  async operators() {
    return this.prisma.user.findMany({
      where: { platformRole: { not: null } },
      select: { id: true, email: true, fullName: true, platformRole: true },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
  }

  async changeOperator(actorUserId: string, dto: PlatformOperatorDto) {
    try {
      return await applyOperatorChange(
        this.prisma,
        dto.role === 'REVOKE'
          ? { kind: 'revoke', email: dto.email }
          : {
              kind: 'grant',
              email: dto.email,
              role: dto.role,
              password: dto.password,
              fullName: dto.fullName,
            },
        { actorUserId, reason: dto.reason },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError)
        throw new ConflictException(
          'La operación coincidió con otro cambio. Actualiza y vuelve a intentarlo.',
        );
      throw new BadRequestException(
        error instanceof Error
          ? error.message
          : 'No se pudo actualizar el operador.',
      );
    }
  }

  async audit(query: PlatformListDto) {
    const where: Prisma.PlatformAuditLogWhereInput = query.q
      ? {
          OR: [
            { action: { contains: query.q, mode: 'insensitive' } },
            { targetTenantId: query.q },
            { actorUserId: query.q },
          ],
        }
      : {};
    const [total, items] = await this.prisma.$transaction([
      this.prisma.platformAuditLog.count({ where }),
      this.prisma.platformAuditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 25,
        skip: (query.page - 1) * 25,
      }),
    ]);
    return { total, items, page: query.page, pageSize: 25 };
  }

  private async serial<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.prisma.$transaction(work, {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          ['P2034', 'P2002'].includes(error.code) &&
          attempt < 2
        )
          continue;
        if (error instanceof Prisma.PrismaClientKnownRequestError)
          throw new ConflictException(
            'No se pudo completar la operación. Actualiza y revisa el historial antes de reintentar.',
          );
        throw error;
      }
    }
    throw new ConflictException('Vuelve a intentarlo.');
  }
}
