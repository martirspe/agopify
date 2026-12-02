import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { type AppointmentSlot, Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import type { AppointmentCommand } from './appointment-command';
import type { CreateAppointmentSlotDto } from './dto/create-appointment-slot.dto';

const DEFAULT_TIME_ZONE = 'America/Lima';
const OFFER_LIFETIME_MS = 10 * 60_000;
const MINUTE_MS = 60_000;

const publishedService = {
  kind: 'SERVICE',
  status: 'ACTIVE',
  durationMinutes: { gt: 0 },
  variants: { none: {} },
  channelListings: { some: { channel: 'WHATSAPP', isPublished: true } },
} satisfies Prisma.ProductWhereInput;

const slotView = {
  id: true, channelId: true, productId: true, startsAt: true, endsAt: true, timeZone: true,
  bookedAt: true, bookingCode: true, bookedServiceName: true, bookedPriceCents: true, bookedCurrency: true,
  bookedConversationId: true,
  releasedAt: true, rescheduledToId: true,
  product: { select: { name: true } },
  channel: { select: { displayName: true } },
  professional: { select: { id: true, displayName: true } },
} satisfies Prisma.AppointmentSlotSelect;

type AppointmentScope = { tenantId: string; channelId: string; conversationId: string };
type AppointmentTime = { startsAt: Date; endsAt: Date; timeZone: string; professional?: { displayName: string } | null };
type AppointmentTerms = { serviceName: string; priceCents: number; currency: string };
type AppointmentReply = { text: string; outcome: 'offered' | 'selected' | 'booked' | 'cancelled' | 'unavailable' | 'clarify' };
function compatibleSlots(source: AppointmentSlot, now: Date): Prisma.AppointmentSlotWhereInput {
  return {
    tenantId: source.tenantId, channelId: source.channelId, productId: source.productId,
    professionalId: source.professionalId, bookedAt: null, withdrawnAt: null, startsAt: { gt: now },
  };
}

function duration(slot: AppointmentTime): number {
  return slot.endsAt.getTime() - slot.startsAt.getTime();
}

function describeSlot(slot: AppointmentTime, terms: AppointmentTerms): string {
  const date = new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'full', timeStyle: 'short', timeZone: slot.timeZone,
  }).format(slot.startsAt);
  const price = new Intl.NumberFormat('es-PE', {
    style: 'currency', currency: terms.currency,
  }).format(terms.priceCents / 100);
  return [terms.serviceName, slot.professional?.displayName, `${date} (${slot.timeZone})`, price].filter(Boolean).join(' · ');
}

const unavailable: AppointmentReply = {
  outcome: 'unavailable',
  text: 'En este momento no puedo comprobar el estado de la cita. Escribe «Consultar reserva» seguido de tu código, o pide ayuda al equipo.',
};

@Injectable()
export class AppointmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSlotOptions(tenantId: string) {
    const [channels, services, professionals] = await Promise.all([
      this.prisma.channel.findMany({
        where: { tenantId, type: 'WHATSAPP', healthStatus: 'CONNECTED' },
        select: { id: true, displayName: true },
        orderBy: [{ displayName: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.product.findMany({
        where: { tenantId, ...publishedService },
        select: { id: true, name: true, durationMinutes: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.appointmentProfessional.findMany({
        where: { tenantId },
        select: { id: true, displayName: true },
        orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
      }),
    ]);
    return { channels, services, professionals };
  }

  async createProfessional(tenantId: string, name: string) {
    const displayName = name.normalize('NFC').trim().replace(/\s+/gu, ' ');
    const nameKey = displayName.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    try {
      return await this.prisma.appointmentProfessional.create({
        data: { tenantId, displayName, nameKey },
        select: { id: true, displayName: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya hay un profesional con ese nombre en la agenda.');
      }
      throw error;
    }
  }

  listSlots(tenantId: string) {
    return this.prisma.appointmentSlot.findMany({
      where: { tenantId, withdrawnAt: null, startsAt: { gte: new Date() } },
      select: slotView, orderBy: { startsAt: 'asc' }, take: 100,
    });
  }

  async createSlot(tenantId: string, dto: CreateAppointmentSlotDto) {
    const startsAt = new Date(dto.startsAt);
    const timeZone = dto.timeZone ?? DEFAULT_TIME_ZONE;
    if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= Date.now()) {
      throw new BadRequestException('Elige un horario futuro.');
    }
    try {
      new Intl.DateTimeFormat('es-PE', { timeZone });
    } catch {
      throw new BadRequestException('Elige una zona horaria válida.');
    }

    return this.prisma.$transaction(async (tx) => {
      // Serialize overlapping slot checks across all channels of this business.
      await this.lockAgenda(tx, tenantId);
      const [channel, product] = await Promise.all([
        tx.channel.findFirst({
          where: { id: dto.channelId, tenantId, type: 'WHATSAPP', healthStatus: 'CONNECTED' },
          select: { id: true },
        }),
        tx.product.findFirst({
          where: { id: dto.productId, tenantId, ...publishedService },
          select: { id: true, durationMinutes: true },
        }),
      ]);
      if (!channel || !product?.durationMinutes) {
        throw new NotFoundException('Elige un canal conectado y un servicio publicado en WhatsApp con duración y precio fijo.');
      }
      const professionalId = dto.professionalId ?? null;
      if (professionalId && !await tx.appointmentProfessional.findFirst({
        where: { id: professionalId, tenantId }, select: { id: true },
      })) {
        throw new NotFoundException('No encontramos ese profesional en la agenda.');
      }
      const endsAt = new Date(startsAt.getTime() + product.durationMinutes * MINUTE_MS);
      const overlap = await tx.appointmentSlot.findFirst({
        where: {
          tenantId, withdrawnAt: null, releasedAt: null, startsAt: { lt: endsAt }, endsAt: { gt: startsAt },
          ...(professionalId ? { OR: [{ professionalId }, { professionalId: null }] } : {}),
        },
        select: { id: true },
      });
      if (overlap) throw new ConflictException('Ese horario se superpone con otro de la agenda.');
      return tx.appointmentSlot.create({
        data: { tenantId, channelId: channel.id, productId: product.id, professionalId, startsAt, endsAt, timeZone },
        select: slotView,
      });
    });
  }

  async withdrawSlot(tenantId: string, id: string): Promise<void> {
    const updated = await this.prisma.appointmentSlot.updateMany({
      where: { id, tenantId, bookedAt: null, withdrawnAt: null },
      data: { withdrawnAt: new Date() },
    });
    if (updated.count) return;
    const slot = await this.prisma.appointmentSlot.findFirst({
      where: { id, tenantId }, select: { bookedAt: true },
    });
    if (!slot) throw new NotFoundException('No encontramos ese horario.');
    if (slot.bookedAt) throw new ConflictException('Ese horario ya está reservado.');
  }

  async getRescheduleOptions(tenantId: string, id: string) {
    const source = await this.requireBooking(this.prisma, tenantId, id);
    const now = new Date();
    this.assertUpcomingBooking(source, now);
    if (!source.channelId || !source.productId) return [];
    const slots = await this.prisma.appointmentSlot.findMany({
      where: compatibleSlots(source, now),
      select: { id: true, startsAt: true, endsAt: true, timeZone: true },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: 100,
    });
    return slots.filter((slot) => duration(slot) === duration(source));
  }

  async cancelBooking(tenantId: string, id: string, actorId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockAgenda(tx, tenantId);
      const source = await this.requireBooking(tx, tenantId, id);
      if (source.releasedAt && !source.rescheduledToId) return;
      const now = new Date();
      this.assertUpcomingBooking(source, now);
      await tx.appointmentSlot.update({
        where: { id, tenantId },
        data: { releasedAt: now, releasedByUserId: actorId },
      });
    });
  }

  async rescheduleBooking(tenantId: string, id: string, targetSlotId: string, actorId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockAgenda(tx, tenantId);
      const source = await this.requireBooking(tx, tenantId, id);
      if (source.rescheduledToId === targetSlotId) return;
      const now = new Date();
      this.assertUpcomingBooking(source, now);
      if (!source.channelId || !source.productId) {
        throw new ConflictException('El servicio o canal de esta cita ya no está disponible para reprogramarla.');
      }
      if (source.bookedConversationId) {
        // The chat path locks the conversation before it claims a slot.
        await tx.$queryRaw`
          SELECT "id" FROM "Conversation"
          WHERE "id" = ${source.bookedConversationId} AND "tenantId" = ${tenantId}
          FOR UPDATE
        `;
      }

      const available = { id: targetSlotId, ...compatibleSlots(source, now) };
      const target = await tx.appointmentSlot.findFirst({ where: available });
      if (!target || duration(target) !== duration(source)) {
        throw new ConflictException('Elige un horario disponible con el mismo servicio, canal, profesional y duración.');
      }
      // Release the old row and claim the new one in one transaction. The terminal
      // reference is unique. A conflicting buyer confirmation rolls back the move.
      await tx.appointmentSlot.update({
        where: { id, tenantId },
        data: { releasedAt: now, releasedByUserId: actorId, rescheduledToId: targetSlotId },
      });
      const claimed = await tx.appointmentSlot.updateMany({
        where: available,
        data: {
          bookedAt: source.bookedAt, bookedConversationId: source.bookedConversationId,
          bookingCode: source.bookingCode, bookedServiceName: source.bookedServiceName,
          bookedPriceCents: source.bookedPriceCents, bookedCurrency: source.bookedCurrency,
        },
      });
      if (!claimed.count) throw new ConflictException('El nuevo horario ya no está disponible. Elige otro.');
    });
  }

  private async lockAgenda(tx: Prisma.TransactionClient, tenantId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`appointments:${tenantId}`}, 0))`;
  }

  private async requireBooking(
    db: Pick<Prisma.TransactionClient, 'appointmentSlot'>, tenantId: string, id: string,
  ): Promise<AppointmentSlot> {
    const slot = await db.appointmentSlot.findFirst({ where: { id, tenantId, bookedAt: { not: null } } });
    if (!slot) throw new NotFoundException('No encontramos esa cita.');
    return slot;
  }

  private assertUpcomingBooking(slot: AppointmentSlot, now: Date): void {
    if (slot.releasedAt || slot.startsAt <= now) {
      throw new ConflictException('La cita ya fue modificada o su horario ya empezó. Actualiza la agenda.');
    }
  }

  async reply(scope: AppointmentScope, command: AppointmentCommand): Promise<AppointmentReply | undefined> {
    if (command.action === 'clarify_follow_up') {
      const previous = await this.prisma.message.findFirst({
        where: {
          conversationId: scope.conversationId, direction: 'OUTBOUND',
          conversation: { tenantId: scope.tenantId, channelId: scope.channelId },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { appointmentTurn: true },
      });
      if (!previous?.appointmentTurn) return undefined;
    }
    const pilot = await this.prisma.appointmentSlot.findFirst({
      where: { tenantId: scope.tenantId, channelId: scope.channelId },
      select: { id: true },
    });
    if (!pilot) return undefined;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const active = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT c."id"
          FROM "Conversation" c
          JOIN "Channel" ch ON ch."id" = c."channelId" AND ch."tenantId" = c."tenantId"
          JOIN "Tenant" tenant ON tenant."id" = c."tenantId"
          WHERE c."id" = ${scope.conversationId} AND c."tenantId" = ${scope.tenantId}
            AND c."channelId" = ${scope.channelId} AND c."agentEnabled"
            AND ch."type" = 'WHATSAPP' AND ch."healthStatus" = 'CONNECTED'
            AND tenant."suspendedAt" IS NULL
            AND EXISTS (
              SELECT 1 FROM "SalesAgent" a
              WHERE a."tenantId" = c."tenantId" AND a."isActive" AND a."id" = COALESCE(
                ch."salesAgentId",
                (SELECT primary_agent."id" FROM "SalesAgent" primary_agent
                 WHERE primary_agent."tenantId" = c."tenantId" ORDER BY primary_agent."createdAt" LIMIT 1)
              )
            )
          FOR UPDATE OF c
        `;
        if (!active.length) return undefined;
        if (command.action === 'clarify') {
          return { outcome: 'clarify', text: 'Envía por separado lo que quieres atender primero: tu compra o la reserva.' };
        }
        if (command.action === 'clarify_follow_up') {
          return {
            outcome: 'clarify',
            text: 'Para elegir o confirmar una cita, usa el comando y el código que te mostré. Si quieres seguir con una compra, dime qué producto quieres comprar.',
          };
        }
        const now = new Date();
        if (!('code' in command)) return this.offerSlots(tx, scope, now);
        return this.useOffer(tx, scope, command, now);
      });
    } catch {
      return unavailable;
    }
  }

  private async offerSlots(tx: Prisma.TransactionClient, scope: AppointmentScope, now: Date): Promise<AppointmentReply> {
    const offers = await tx.appointmentSlot.findMany({
      where: {
        tenantId: scope.tenantId, channelId: scope.channelId,
        withdrawnAt: null, bookedAt: null, startsAt: { gt: now },
        product: { tenantId: scope.tenantId, ...publishedService },
      },
      include: {
        product: { select: { name: true, basePriceCents: true, currency: true, durationMinutes: true } },
        professional: { select: { displayName: true } },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: 10,
    });
    await tx.appointmentOffer.deleteMany({
      where: { tenantId: scope.tenantId, conversationId: scope.conversationId },
    });
    const entries = offers.flatMap((slot) => {
      if (!slot.product?.durationMinutes || duration(slot) !== slot.product.durationMinutes * MINUTE_MS) return [];
      const data = {
        tenantId: scope.tenantId, conversationId: scope.conversationId, slotId: slot.id,
        code: randomBytes(4).toString('hex'),
        expiresAt: new Date(Math.min(now.getTime() + OFFER_LIFETIME_MS, slot.startsAt.getTime())),
        serviceName: slot.product.name, priceCents: slot.product.basePriceCents, currency: slot.product.currency,
      };
      return [{ data, label: `${describeSlot(slot, data)}. Escribe «Elegir reserva ${data.code.toUpperCase()}».` }];
    }).slice(0, 3);
    if (!entries.length) {
      return { outcome: 'unavailable', text: 'Por ahora no hay citas disponibles. Puedes pedir ayuda al equipo para coordinar otro horario.' };
    }
    await tx.appointmentOffer.createMany({ data: entries.map((entry) => entry.data) });
    return { outcome: 'offered', text: `Estos son los próximos horarios disponibles:\n\n${entries.map((entry) => entry.label).join('\n\n')}` };
  }

  private async useOffer(
    tx: Prisma.TransactionClient,
    scope: AppointmentScope,
    command: Extract<AppointmentCommand, { code: string }>,
    now: Date,
  ): Promise<AppointmentReply> {
    const { tenantId, channelId, conversationId } = scope;
    const { code } = command;
    const booked = await tx.appointmentSlot.findFirst({
      where: { tenantId, channelId, bookedConversationId: conversationId, bookingCode: code, rescheduledToId: null },
      include: { professional: { select: { displayName: true } } },
    });
    if (booked?.releasedAt) {
      return {
        outcome: 'cancelled',
        text: `La cita con código ${code.toUpperCase()} está cancelada. Si quieres elegir otro horario, escribe «Reservar».`,
      };
    }
    if (booked) return this.confirmed(code, booked, {
      serviceName: booked.bookedServiceName!, priceCents: booked.bookedPriceCents!, currency: booked.bookedCurrency!,
    });
    if (command.action === 'status') {
      return { outcome: 'unavailable', text: 'No encontré una cita confirmada con ese código en esta conversación.' };
    }

    const offer = await tx.appointmentOffer.findFirst({
      where: {
        tenantId, conversationId, code, expiresAt: { gt: now },
        slot: { tenantId, channelId, bookedAt: null, withdrawnAt: null, startsAt: { gt: now } },
      },
      include: { slot: { include: { professional: { select: { displayName: true } } } } },
    });
    const current = offer?.slot.productId ? await tx.product.findFirst({
      where: { id: offer.slot.productId, tenantId, ...publishedService },
      select: { name: true, basePriceCents: true, currency: true, durationMinutes: true },
    }) : null;
    if (!offer || !current?.durationMinutes || current.name !== offer.serviceName ||
        current.basePriceCents !== offer.priceCents || current.currency !== offer.currency ||
        duration(offer.slot) !== current.durationMinutes * MINUTE_MS) {
      return this.offerSlots(tx, scope, now);
    }

    const summary = describeSlot(offer.slot, offer);
    const offerKey = { tenantId, conversationId, code };
    if (command.action === 'select') {
      await tx.appointmentOffer.updateMany({ where: { tenantId, conversationId, selectedAt: { not: null } }, data: { selectedAt: null } });
      await tx.appointmentOffer.updateMany({ where: offerKey, data: { selectedAt: now } });
      return { outcome: 'selected', text: `Elegiste ${summary}. Para confirmar la cita, escribe «Confirmar reserva ${code.toUpperCase()}».` };
    }
    if (!offer.selectedAt) {
      return { outcome: 'clarify', text: 'Primero elige el horario con el comando «Elegir reserva» y su código. Después podrás confirmar la cita.' };
    }
    const claimed = await tx.appointmentSlot.updateMany({
      where: { id: offer.slotId, tenantId, channelId, bookedAt: null, withdrawnAt: null, startsAt: { gt: now } },
      data: {
        bookedAt: now, bookedConversationId: conversationId, bookingCode: code,
        bookedServiceName: offer.serviceName, bookedPriceCents: offer.priceCents, bookedCurrency: offer.currency,
      },
    });
    if (!claimed.count) return this.offerSlots(tx, scope, now);
    await tx.appointmentOffer.deleteMany({ where: { tenantId, conversationId } });
    return this.confirmed(code, offer.slot, offer);
  }

  private confirmed(code: string, slot: AppointmentTime, terms: AppointmentTerms): AppointmentReply {
    return { outcome: 'booked', text: `Tu cita está confirmada. ${describeSlot(slot, terms)}. Código de reserva: ${code.toUpperCase()}.` };
  }
}
