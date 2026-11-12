import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { TurnContext } from 'botbuilder';

/**
 * Decide se quem fala com o bot é administrador.
 *
 * Compara `activity.from.aadObjectId` — definido pelo Teams e protegido pelo token que
 * o CloudAdapter valida — com BOT_ADMIN_AAD_OBJECT_IDS. O nome de exibição NÃO é usado:
 * dois colaboradores podem ter o mesmo nome, e o nome pode ser alterado.
 */
@Injectable()
export class BotAdminPolicy {
  private readonly logger = new Logger(BotAdminPolicy.name);
  private readonly adminIds: ReadonlySet<string>;

  constructor(config: ConfigService) {
    // "id1, ID2" → Set { "id1", "id2" }
    this.adminIds = new Set(
      (config.get<string>('BOT_ADMIN_AAD_OBJECT_IDS') ?? '')
        .split(',')
        .map((id) => id.trim().toLowerCase())
        .filter(Boolean),
    );
    if (this.adminIds.size === 0) {
      this.logger.warn(
        'BOT_ADMIN_AAD_OBJECT_IDS vazio: ninguém poderá cadastrar datas pelo Teams.',
      );
    }
  }

  isAdmin(context: TurnContext): boolean {
    const senderId = context.activity.from?.aadObjectId;
    return Boolean(senderId && this.adminIds.has(senderId.toLowerCase()));
  }

  /**
   * Ponto único de checagem, usado pelos roteadores de comandos e de botões.
   * @returns true se pode prosseguir; caso contrário já respondeu ao usuário
   */
  async authorize(
    context: TurnContext,
    requiresAdmin: boolean | undefined,
  ): Promise<boolean> {
    if (!requiresAdmin || this.isAdmin(context)) return true;
    await context.sendActivity('🔒 Só administradores do Celebre podem fazer isso.');
    return false;
  }
}
