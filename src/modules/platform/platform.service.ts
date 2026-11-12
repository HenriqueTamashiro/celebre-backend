import { Injectable } from '@nestjs/common';
import { OrganizationStatus, Role, type AppUser, type Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError, NotFoundError } from '../../shared/errors/domain-errors';
import type {
  CreateOrganizationDto,
  UpdateOrganizationDto,
} from './dto/organization.dto';
import type {
  CreatePlatformUserDto,
  UpdatePlatformUserDto,
} from './dto/platform-user.dto';

/**
 * Quem está agindo, tirado do TOKEN (nunca do corpo): usado nas travas de segurança
 * ("não desative a si mesmo", "não suspenda a sua própria empresa").
 */
export interface PlatformActor {
  userId: string;
  organizationId: string;
}

/** Linha da tabela de empresas. */
export interface OrganizationSummary {
  id: string;
  name: string;
  tenantId: string | null;
  status: OrganizationStatus;
  createdAt: Date;
  users: number;
  celebrations: number;
  channels: number;
  /** A empresa de quem está logado: não pode ser suspensa nem excluída por ele. */
  isCurrent: boolean;
}

/** Usuário como a área da plataforma vê. Nunca inclui o passwordHash. */
export interface PlatformUserView {
  id: string;
  name: string;
  email: string;
  organizationId: string;
  organizationName: string;
  active: boolean;
  platformAdmin: boolean;
  hasMicrosoftAccount: boolean;
  hasPassword: boolean;
  /** Sem conta Microsoft vinculada e sem senha: espera o primeiro login para vincular. */
  invitePending: boolean;
  createdAt: Date;
}

const USER_WITH_ORGANIZATION = {
  organization: { select: { name: true } },
} satisfies Prisma.AppUserInclude;

type UserWithOrganization = Prisma.AppUserGetPayload<{
  include: typeof USER_WITH_ORGANIZATION;
}>;

/**
 * Área da PLATAFORMA (como no Karbx): quem opera o Celebre cadastra empresas clientes
 * e administra os usuários de qualquer uma delas.
 *
 * Diferente do resto da API, aqui o `organizationId` VEM DA URL de propósito: o admin
 * da plataforma escolhe a empresa. Quem garante que só ele chega aqui é o
 * PlatformAdminGuard (platform_admin = true, lido do banco a cada requisição).
 */
@Injectable()
export class PlatformService {
  constructor(private readonly prisma: PrismaService) {}

  // ───────────────────────── Empresas ─────────────────────────

  async listOrganizations(actor: PlatformActor): Promise<OrganizationSummary[]> {
    const organizations = await this.prisma.organization.findMany({
      orderBy: { name: 'asc' },
      // _count: o Prisma conta as linhas relacionadas na mesma consulta.
      include: {
        _count: { select: { users: true, celebrations: true, channels: true } },
      },
    });
    return organizations.map(({ _count, ...organization }) => ({
      id: organization.id,
      name: organization.name,
      tenantId: organization.tenantId,
      status: organization.status,
      createdAt: organization.createdAt,
      users: _count.users,
      celebrations: _count.celebrations,
      channels: _count.channels,
      isCurrent: organization.id === actor.organizationId,
    }));
  }

  async getOrganization(actor: PlatformActor, id: string) {
    const summary = (await this.listOrganizations(actor)).find((item) => item.id === id);
    if (!summary) throw new NotFoundError('Empresa não encontrada.');
    return { ...summary, people: await this.listUsers(id) };
  }

  /**
   * Cria a empresa e, se informado, o primeiro admin — numa TRANSAÇÃO: ou as duas linhas
   * são gravadas, ou nenhuma (não sobra empresa sem admin por causa de um e-mail repetido).
   */
  async createOrganization(dto: CreateOrganizationDto): Promise<OrganizationSummary> {
    await this.ensureTenantFree(dto.tenantId);
    const admin = dto.adminEmail
      ? { name: dto.adminName ?? dto.adminEmail, email: dto.adminEmail }
      : null;
    if (admin) await this.ensureEmailFree(admin.email);

    const organization = await this.prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({
        data: {
          name: dto.name,
          tenantId: dto.tenantId,
          status: OrganizationStatus.ACTIVE,
        },
      });
      if (admin) {
        await tx.appUser.create({
          data: {
            organizationId: created.id,
            name: admin.name,
            email: admin.email,
            aadObjectId: dto.adminAadObjectId ?? null,
            role: Role.ADMIN,
          },
        });
      }
      return created;
    });

    return {
      id: organization.id,
      name: organization.name,
      tenantId: organization.tenantId,
      status: organization.status,
      createdAt: organization.createdAt,
      users: admin ? 1 : 0,
      celebrations: 0,
      channels: 0,
      isCurrent: false,
    };
  }

  async updateOrganization(
    actor: PlatformActor,
    id: string,
    dto: UpdateOrganizationDto,
  ): Promise<OrganizationSummary> {
    const organization = await this.prisma.organization.findUnique({ where: { id } });
    if (!organization) throw new NotFoundError('Empresa não encontrada.');

    if (
      id === actor.organizationId &&
      dto.status !== undefined &&
      dto.status !== OrganizationStatus.ACTIVE
    ) {
      throw new InvalidInputError(
        'Você não pode suspender a sua própria empresa: perderia o acesso ao painel.',
      );
    }
    if (dto.tenantId && dto.tenantId !== organization.tenantId) {
      await this.ensureTenantFree(dto.tenantId);
    }

    await this.prisma.organization.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.tenantId !== undefined && { tenantId: dto.tenantId }),
        ...(dto.status !== undefined && { status: dto.status }),
      },
    });
    return (await this.listOrganizations(actor)).find((item) => item.id === id)!;
  }

  /**
   * Apaga a empresa e, em cascata (onDelete: Cascade no schema), os usuários, datas,
   * canais, anúncios e configuração de IA dela. Não tem volta.
   */
  async deleteOrganization(actor: PlatformActor, id: string, confirmName: string) {
    const organization = await this.prisma.organization.findUnique({ where: { id } });
    if (!organization) throw new NotFoundError('Empresa não encontrada.');
    if (id === actor.organizationId) {
      throw new InvalidInputError('Você não pode excluir a sua própria empresa.');
    }
    if (confirmName.trim() !== organization.name) {
      throw new InvalidInputError(
        'Digite o nome exato da empresa para confirmar a exclusão.',
      );
    }
    await this.prisma.organization.delete({ where: { id } });
  }

  // ───────────────────────── Usuários ─────────────────────────

  /** @param organizationId opcional: sem ele, os usuários de todas as empresas. */
  async listUsers(organizationId?: string): Promise<PlatformUserView[]> {
    const users = await this.prisma.appUser.findMany({
      where: organizationId ? { organizationId } : {},
      include: USER_WITH_ORGANIZATION,
      orderBy: [{ organization: { name: 'asc' } }, { name: 'asc' }],
    });
    return users.map(toUserView);
  }

  async createUser(
    organizationId: string,
    dto: CreatePlatformUserDto,
  ): Promise<PlatformUserView> {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });
    if (!organization) throw new NotFoundError('Empresa não encontrada.');
    await this.ensureEmailFree(dto.email);
    if (dto.aadObjectId) await this.ensureObjectIdFree(organizationId, dto.aadObjectId);

    const user = await this.prisma.appUser.create({
      data: {
        organizationId,
        name: dto.name,
        email: dto.email,
        aadObjectId: dto.aadObjectId ?? null,
        role: Role.ADMIN,
      },
      include: USER_WITH_ORGANIZATION,
    });
    return toUserView(user);
  }

  async updateUser(
    actor: PlatformActor,
    id: string,
    dto: UpdatePlatformUserDto,
  ): Promise<PlatformUserView> {
    const user = await this.prisma.appUser.findUnique({ where: { id } });
    if (!user) throw new NotFoundError('Usuário não encontrado.');

    if (id === actor.userId && (dto.active === false || dto.platformAdmin === false)) {
      throw new InvalidInputError(
        'Você não pode desativar nem tirar o seu próprio acesso de admin da plataforma.',
      );
    }
    // Admin da plataforma só pode ser alguém da MESMA empresa de quem opera o Celebre:
    // um clique errado não pode dar a um cliente acesso aos dados de todos os outros.
    if (dto.platformAdmin === true && user.organizationId !== actor.organizationId) {
      throw new InvalidInputError(
        'Só pessoas da sua empresa podem ser administradoras da plataforma.',
      );
    }
    if (dto.email && dto.email !== user.email) await this.ensureEmailFree(dto.email);
    if (dto.aadObjectId && dto.aadObjectId !== user.aadObjectId) {
      await this.ensureObjectIdFree(user.organizationId, dto.aadObjectId);
    }

    const updated = await this.prisma.appUser.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.email !== undefined && { email: dto.email }),
        // "" → null: desfaz o vínculo; o próximo login Microsoft com o e-mail refaz.
        ...(dto.aadObjectId !== undefined && { aadObjectId: dto.aadObjectId || null }),
        ...(dto.active !== undefined && { active: dto.active }),
        ...(dto.platformAdmin !== undefined && { platformAdmin: dto.platformAdmin }),
      },
      include: USER_WITH_ORGANIZATION,
    });
    return toUserView(updated);
  }

  async deleteUser(actor: PlatformActor, id: string): Promise<void> {
    if (id === actor.userId) {
      throw new InvalidInputError('Você não pode excluir a sua própria conta.');
    }
    const { count } = await this.prisma.appUser.deleteMany({ where: { id } });
    if (count === 0) throw new NotFoundError('Usuário não encontrado.');
  }

  // ───────────────────── Regras de unicidade ─────────────────────
  // Conferidas antes de gravar para devolver uma mensagem clara (e não um erro do banco).

  private async ensureTenantFree(tenantId: string): Promise<void> {
    const taken = await this.prisma.organization.findUnique({ where: { tenantId } });
    if (taken) {
      throw new InvalidInputError(`Este tenant já pertence à empresa "${taken.name}".`);
    }
  }

  private async ensureEmailFree(email: string): Promise<void> {
    const taken = await this.prisma.appUser.findUnique({
      where: { email },
      include: USER_WITH_ORGANIZATION,
    });
    if (taken) {
      throw new InvalidInputError(
        `Este e-mail já tem acesso pela empresa "${taken.organization.name}".`,
      );
    }
  }

  private async ensureObjectIdFree(organizationId: string, aadObjectId: string) {
    const taken = await this.prisma.appUser.findUnique({
      where: { organizationId_aadObjectId: { organizationId, aadObjectId } },
    });
    if (taken) {
      throw new InvalidInputError(`Este ID da Microsoft já é de "${taken.name}".`);
    }
  }
}

function toUserView(user: AppUser & UserWithOrganization): PlatformUserView {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    organizationId: user.organizationId,
    organizationName: user.organization.name,
    active: user.active,
    platformAdmin: user.platformAdmin,
    hasMicrosoftAccount: user.aadObjectId !== null,
    hasPassword: user.passwordHash !== null,
    invitePending: user.aadObjectId === null && user.passwordHash === null,
    createdAt: user.createdAt,
  };
}
