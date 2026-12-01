import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../../prisma/prisma.service';
import { DEFAULT_ORGANIZATION_ID } from '../organizations/organization';
import { normalizeEmail } from './normalize-email';

/**
 * Resolve o "ovo e a galinha": a API só aceita administradores, mas alguém precisa
 * criar o primeiro. Ao subir, se não houver nenhum ADMIN e BOOTSTRAP_ADMIN_EMAIL/PASSWORD
 * estiverem definidos, cria esse usuário na organização padrão (a empresa que opera o
 * Celebre) já como admin da PLATAFORMA: é quem vai cadastrar as empresas clientes.
 *
 * `OnApplicationBootstrap`: o Nest chama `onApplicationBootstrap()` uma vez, ao iniciar.
 */
@Injectable()
export class AdminBootstrap implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminBootstrap.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (await this.prisma.appUser.count({ where: { role: Role.ADMIN } })) return;

    const email = this.config.get<string>('BOOTSTRAP_ADMIN_EMAIL');
    const password = this.config.get<string>('BOOTSTRAP_ADMIN_PASSWORD');
    if (!email || !password) {
      this.logger.warn(
        'Nenhum administrador da API. Defina BOOTSTRAP_ADMIN_EMAIL e BOOTSTRAP_ADMIN_PASSWORD.',
      );
      return;
    }

    await this.prisma.appUser.create({
      data: {
        name: this.config.getOrThrow<string>('BOOTSTRAP_ADMIN_NAME'),
        email: normalizeEmail(email),
        passwordHash: await argon2.hash(password),
        role: Role.ADMIN,
        platformAdmin: true,
        organizationId: DEFAULT_ORGANIZATION_ID,
      },
    });
    this.logger.log(`Administrador inicial criado para ${normalizeEmail(email)}`);
  }
}
