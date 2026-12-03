import { Injectable, NotFoundException } from '@nestjs/common';
import type { ProductKind } from '@prisma/client';
import { bookableServiceWhere } from '../appointments/bookable-service';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateTenantDto } from './dto/update-tenant.dto';

@Injectable()
export class TenantsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSetup(tenantId: string, canManage: boolean) {
    const now = new Date();
    const select = { id: true } as const;
    const upcoming = { tenantId, endsAt: { gt: now }, releasedAt: null, withdrawnAt: null };
    const [tenant, physical, bookableService, openSlot, confirmed] = await Promise.all([
      this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { onboardingOfferKind: true } }),
      this.prisma.product.findFirst({ where: { tenantId, kind: 'PRODUCT', status: { not: 'ARCHIVED' } }, select }),
      canManage ? this.prisma.product.findFirst({ where: { tenantId, ...bookableServiceWhere }, select }) : null,
      canManage ? this.prisma.appointmentSlot.findFirst({
        where: { ...upcoming, startsAt: { gt: now }, bookedAt: null, product: { tenantId, ...bookableServiceWhere } },
        select,
      }) : null,
      canManage ? this.prisma.appointmentSlot.findFirst({
        where: { ...upcoming, bookedAt: { not: null } },
        select,
      }) : null,
    ]);
    if (!tenant) throw new NotFoundException('No encontramos tu negocio.');
    return {
      offerKind: tenant.onboardingOfferKind,
      canManage,
      hasPhysicalProducts: Boolean(physical),
      hasBookableService: Boolean(bookableService),
      hasOpenSlot: Boolean(openSlot),
      hasPendingBooking: Boolean(confirmed),
    };
  }

  async updateSetup(tenantId: string, offerKind: ProductKind) {
    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: { onboardingOfferKind: offerKind },
      select: { onboardingOfferKind: true },
    });
  }

  async getCurrent(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
    });
    if (!tenant) {
      throw new NotFoundException('Tenant not found');
    }
    return tenant;
  }

  async updateCurrent(tenantId: string, dto: UpdateTenantDto) {
    return this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        name: dto.name,
        country: dto.country?.toUpperCase(),
        currency: dto.currency?.toUpperCase(),
      },
    });
  }
}
