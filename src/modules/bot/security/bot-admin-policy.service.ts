import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import type { TurnContext } from 'botbuilder';
import { PrismaService } from '../../../prisma/prisma.service';
import { organizationIdOf } from '../turn/turn-organization';

/**
 * Decide se quem fala com o bot é administrador. Vale quem estiver em UMA das listas:
 *
 *   1. Administradores do painel (tabela app_user) da MESMA organização da mensagem,
 *      ativos e com conta Microsoft vinculada — é a lista que se gerencia no dia a dia.
 *   2. BOT_ADMIN_AAD_OBJECT_IDS do .env — acesso de emergência, sem depender do banco.
 *
 * Compara `activity.from.aadObjectId` — definido pelo Teams e protegido pelo token que
 * o CloudAdapter valida — com o `aadObjectId` gravado. O nome de exibição NÃO é usado:
 * dois colaboradores podem ter o mesmo nome, e o nome pode ser alterado.
 */
@Injectable()
export class BotAdminPolicy {
  private readonly logger = new Logger(BotAdminPolicy.name);
  private readonly envAdminIds: ReadonlySet<string>;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    // "id1, ID2" → Set { "id1", "id2" }
    this.envAdminIds = new Set(
      (config.get<string>('BOT_ADMIN_AAD_OBJECT_IDS') ?? '')
        .split(',')
        .map((id) => id.trim().toLowerCase())
        .filter(Boolean),
    );
  }

  async isAdmin(context: TurnContext): Promise<boolean> {
    const senderId = context.activity.from?.aadObjectId?.trim().toLowerCase();
    if (!senderId) return false;
    if (this.envAdminIds.has(senderId)) return true;

    // organizationIdOf: a empresa veio do tenant da mensagem (CelebreBot), nunca do texto.
    // Assim um admin da empresa A não vira admin do bot na empresa B.
    const admin = await this.prisma.appUser.findFirst({
      where: {
        organizationId: organizationIdOf(context),
        aadObjectId: { equals: senderId, mode: 'insensitive' },
        role: Role.ADMIN,
        active: true,
      },
      select: { id: true },
    });
    return admin !== null;
  }

  /**
   * Ponto único de checagem, usado pelos roteadores de comandos e de botões.
   * @returns true se pode prosseguir; caso contrário já respondeu ao usuário
   */
  async authorize(
    context: TurnContext,
    requiresAdmin: boolean | undefined,
  ): Promise<boolean> {
    if (!requiresAdmin || (await this.isAdmin(context))) return true;
    // Só o ID (nunca o texto da mensagem): é o que falta para cadastrar a pessoa como admin.
    this.logger.warn(
      `Comando de admin recusado para aadObjectId=${context.activity.from?.aadObjectId}`,
    );
    await context.sendActivity(
      '🔒 Só administradores do Celebre podem fazer isso. Peça a um administrador para ' +
        'incluir você em "Administradores" no painel.',
    );
    return false;
  }
}
