import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role, type AppUser, type Organization } from '@prisma/client';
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
 *
 * Todo método recebe `organizationId` (do token do Celebre): um admin da empresa A
 * nunca vê, cria nem remove admins da empresa B.
 */
@Injectable()
export class AdminsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly directory: MicrosoftDirectory,
  ) {}

  async listAll(organizationId: string) {
    const admins = await this.prisma.appUser.findMany({
      where: { organizationId, role: Role.ADMIN },
      orderBy: { name: 'asc' },
    });
    return admins.map(toResponse);
  }

  /** `objectId` vem do cliente: nome e e-mail são buscados no Graph, nunca aceitos do corpo. */
  async add(
    organizationId: string,
    currentUserId: string,
    microsoftToken: string | undefined,
    objectId: string,
  ) {
    // O Graph só enxerga o diretório da empresa de quem está logado: a pessoa é da mesma empresa.
    const person = await this.directory.getUser(currentUserId, microsoftToken, objectId);
    return toResponse(await this.grant(organizationId, person));
  }

  async remove(organizationId: string, currentUserId: string, id: string): Promise<void> {
    if (id === currentUserId) {
      throw new InvalidInputError('Você não pode remover o seu próprio acesso.');
    }
    // findFirst com { id, organizationId }: id de outra empresa = "não encontrado" (404).
    const admin = await this.prisma.appUser.findFirst({ where: { id, organizationId } });
    if (!admin) throw new NotFoundError('Administrador não encontrado.');

    await this.prisma.appUser.delete({ where: { id } });
  }

  /**
   * Usado no login. Só libera quem já é admin DAQUELA organização. Exceção do primeiro
   * acesso: enquanto nenhum admin da organização do .env (TEAMS_APP_TENANT_ID) tiver conta
   * Microsoft, os IDs de BOOTSTRAP_ADMIN_AAD_OBJECT_IDS viram admin dela.
   */
  async findForMicrosoftLogin(
    organization: Organization,
    person: DirectoryUser,
  ): Promise<AppUser | null> {
    const existing = await this.prisma.appUser.findUnique({
      where: {
        organizationId_aadObjectId: {
          organizationId: organization.id,
          aadObjectId: person.id,
        },
      },
    });
    if (existing) return existing;

    const invited = await this.acceptInvite(organization, person);
    if (invited) return invited;

    // O bootstrap do .env vale só para a empresa do .env, nunca para um tenant qualquer.
    const envTenant = this.config
      .get<string>('TEAMS_APP_TENANT_ID')
      ?.trim()
      .toLowerCase();
    if (!envTenant || organization.tenantId !== envTenant) return null;

    const bootstrapIds = (this.config.get<string>('BOOTSTRAP_ADMIN_AAD_OBJECT_IDS') ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);
    if (!bootstrapIds.includes(person.id)) return null;

    const linked = await this.prisma.appUser.count({
      where: { organizationId: organization.id, aadObjectId: { not: null } },
    });
    // O primeiro admin da empresa que opera o Celebre também administra a PLATAFORMA:
    // sem isso, ninguém veria o menu "Plataforma" numa instalação nova.
    return linked === 0
      ? this.grant(organization.id, person, { platformAdmin: true })
      : null;
  }

  /**
   * Convite pendente: o admin da plataforma cadastrou "joana@acme.com.br" na Acme sem o
   * ID da Microsoft. No primeiro login dela, o e-mail do token liga a conta ao convite.
   *
   * Por que aqui confiar no e-mail é seguro: a organização já foi escolhida pelo `tid`
   * (assinado pela Microsoft), então o token é do PRÓPRIO tenant da Acme, onde o e-mail
   * (UPN) só pode usar domínios verificados pela Acme. Uma pessoa de outra empresa não
   * consegue um token da Acme com esse e-mail. Só vale para convite ainda sem vínculo.
   */
  private async acceptInvite(
    organization: Organization,
    person: DirectoryUser,
  ): Promise<AppUser | null> {
    const email = normalizeEmail(person.email);
    if (!email) return null;
    const invite = await this.prisma.appUser.findFirst({
      where: { organizationId: organization.id, email, aadObjectId: null },
    });
    if (!invite) return null;
    return this.prisma.appUser.update({
      where: { id: invite.id },
      data: { aadObjectId: person.id },
    });
  }

  /**
   * O e-mail é único no sistema todo: se já existe uma conta por senha com ele (na mesma
   * organização), ela ganha o vínculo com a conta Microsoft.
   * `platformAdmin`: só o bootstrap (primeiro admin da empresa do .env) passa true.
   */
  private async grant(
    organizationId: string,
    person: DirectoryUser,
    { platformAdmin = false } = {},
  ): Promise<AppUser> {
    const email = normalizeEmail(person.email);
    if (!email) throw new InvalidInputError('Esta pessoa não tem e-mail na organização.');

    const byObjectId = await this.prisma.appUser.findUnique({
      where: { organizationId_aadObjectId: { organizationId, aadObjectId: person.id } },
    });
    if (byObjectId) return byObjectId;

    const byEmail = await this.prisma.appUser.findUnique({ where: { email } });
    if (byEmail && byEmail.organizationId !== organizationId) {
      throw new InvalidInputError('Este e-mail já tem acesso por outra organização.');
    }
    if (byEmail?.aadObjectId) {
      throw new InvalidInputError('Este e-mail já pertence a outra conta Microsoft.');
    }
    if (byEmail) {
      return this.prisma.appUser.update({
        where: { id: byEmail.id },
        data: { aadObjectId: person.id, ...(platformAdmin && { platformAdmin }) },
      });
    }
    return this.prisma.appUser.create({
      data: {
        name: person.name.slice(0, MAX_NAME_LENGTH),
        email,
        aadObjectId: person.id,
        role: Role.ADMIN,
        platformAdmin,
        organizationId,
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
