import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role, type AppUser } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError, NotFoundError } from '../../shared/errors/domain-errors';
import {
  MicrosoftDirectory,
  type DirectoryUser,
} from '../microsoft/microsoft-directory.service';
import { normalizeEmail } from './normalize-email';

const MAX_NAME_LENGTH = 100;

/**
 * Quem administra o painel é decidido AQUI, na tabela app_user, e não pelo Entra ID:
 * a Microsoft só confirma quem a pessoa é.
 */
@Injectable()
export class AdminsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly directory: MicrosoftDirectory,
  ) {}

  async listAll() {
    const admins = await this.prisma.appUser.findMany({
      where: { role: Role.ADMIN },
      orderBy: { name: 'asc' },
    });
    return admins.map(toResponse);
  }

  /** `objectId` vem do cliente: nome e e-mail são buscados no Graph, nunca aceitos do corpo. */
  async add(currentUserId: string, microsoftToken: string | undefined, objectId: string) {
    const person = await this.directory.getUser(currentUserId, microsoftToken, objectId);
    return toResponse(await this.grant(person));
  }

  async remove(currentUserId: string, id: string): Promise<void> {
    if (id === currentUserId) {
      throw new InvalidInputError('Você não pode remover o seu próprio acesso.');
    }
    const admin = await this.prisma.appUser.findUnique({ where: { id } });
    if (!admin) throw new NotFoundError('Administrador não encontrado.');

    await this.prisma.appUser.delete({ where: { id } });
  }

  /**
   * Usado no login. Só libera quem já é admin. Exceção do primeiro acesso: enquanto nenhum
   * admin tiver conta Microsoft, os IDs de BOOTSTRAP_ADMIN_AAD_OBJECT_IDS viram admin.
   */
  async findForMicrosoftLogin(person: DirectoryUser): Promise<AppUser | null> {
    const existing = await this.prisma.appUser.findUnique({
      where: { aadObjectId: person.id },
    });
    if (existing) return existing;

    const bootstrapIds = (this.config.get<string>('BOOTSTRAP_ADMIN_AAD_OBJECT_IDS') ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    if (!bootstrapIds.includes(person.id)) return null;

    const linked = await this.prisma.appUser.count({
      where: { aadObjectId: { not: null } },
    });
    return linked === 0 ? this.grant(person) : null;
  }

  /** O e-mail é único: se já existe uma conta por senha com ele, ela ganha o vínculo. */
  private async grant(person: DirectoryUser): Promise<AppUser> {
    const email = normalizeEmail(person.email);
    if (!email) throw new InvalidInputError('Esta pessoa não tem e-mail na organização.');

    const byObjectId = await this.prisma.appUser.findUnique({
      where: { aadObjectId: person.id },
    });
    if (byObjectId) return byObjectId;

    const byEmail = await this.prisma.appUser.findUnique({ where: { email } });
    if (byEmail?.aadObjectId) {
      throw new InvalidInputError('Este e-mail já pertence a outra conta Microsoft.');
    }
    if (byEmail) {
      return this.prisma.appUser.update({
        where: { id: byEmail.id },
        data: { aadObjectId: person.id },
      });
    }
    return this.prisma.appUser.create({
      data: {
        name: person.name.slice(0, MAX_NAME_LENGTH),
        email,
        aadObjectId: person.id,
        role: Role.ADMIN,
      },
    });
  }
}

/** Nunca devolve passwordHash. */
function toResponse(admin: AppUser) {
  return {
    id: admin.id,
    name: admin.name,
    email: admin.email,
    hasMicrosoftAccount: admin.aadObjectId !== null,
  };
}
