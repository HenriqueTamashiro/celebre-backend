import { Injectable } from '@nestjs/common';
import { OrganizationStatus, type Organization } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * Empresas clientes. Cada empresa é um tenant da Microsoft (ver docs/multiempresa.md).
 *
 * Só organizações ACTIVE são devolvidas: uma empresa suspensa (ou que ainda não
 * terminou o cadastro) não entra no painel, não usa o bot e não recebe anúncios.
 */
@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * @param tenantId o `tid` de um token já validado (Microsoft ou Bot Framework).
   * Ex.: "65d77e7e-…" → a organização da Solo; tenant desconhecido → null.
   */
  async findActiveByTenant(
    tenantId: string | undefined | null,
  ): Promise<Organization | null> {
    if (!tenantId) return null;
    return this.prisma.organization.findFirst({
      where: { tenantId: tenantId.toLowerCase(), status: OrganizationStatus.ACTIVE },
    });
  }

  async isActive(id: string): Promise<boolean> {
    const count = await this.prisma.organization.count({
      where: { id, status: OrganizationStatus.ACTIVE },
    });
    return count > 0;
  }

  /** Usado pelo agendador: cada empresa tem as próprias datas e canais. */
  listActive(): Promise<Organization[]> {
    return this.prisma.organization.findMany({
      where: { status: OrganizationStatus.ACTIVE },
      orderBy: { createdAt: 'asc' },
    });
  }
}
