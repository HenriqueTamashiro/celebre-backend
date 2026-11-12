import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import { DEFAULT_ORGANIZATION_ID } from './organization';

/**
 * A migration cria a "Organização padrão" sem tenant (SQL não lê o .env).
 * Ao subir, se ela ainda não tiver tenant, recebe o TEAMS_APP_TENANT_ID — assim o login
 * Microsoft e o bot do tenant atual continuam funcionando como antes.
 */
@Injectable()
export class OrganizationBootstrap implements OnApplicationBootstrap {
  private readonly logger = new Logger(OrganizationBootstrap.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const tenantId = this.config.get<string>('TEAMS_APP_TENANT_ID')?.trim().toLowerCase();
    if (!tenantId) return;

    // updateMany com "tenantId: null" no filtro: só preenche uma vez, nunca sobrescreve.
    const { count } = await this.prisma.organization.updateMany({
      where: { id: DEFAULT_ORGANIZATION_ID, tenantId: null },
      data: { tenantId },
    });
    if (count > 0) this.logger.log(`Organização padrão vinculada ao tenant ${tenantId}.`);
  }
}
