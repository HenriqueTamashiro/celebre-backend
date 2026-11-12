import { Injectable } from '@nestjs/common';
import type { AnnouncementChannel, Prisma } from '@prisma/client';
import type { ConversationReference } from 'botbuilder';
import { PrismaService } from '../../prisma/prisma.service';
import { NotFoundError } from '../../shared/errors/domain-errors';

/** Dados para cadastrar um canal, já extraídos da mensagem do Teams pelo bot. */
export interface ChannelRegistration {
  channelId: string;
  channelName?: string;
  teamId?: string;
  teamName?: string;
  /** Endereço que aponta para o CANAL (não para a thread da mensagem). */
  conversationReference: Partial<ConversationReference>;
  /** AAD Object ID de quem configurou. */
  registeredBy?: string;
}

/** "RH › Geral", ou o que houver — o Teams nem sempre informa os nomes. */
export function channelDisplayName(
  channel: Pick<AnnouncementChannel, 'teamName' | 'channelName'>,
) {
  const name = channel.channelName ?? 'Canal';
  return channel.teamName ? `${channel.teamName} › ${name}` : name;
}

export function conversationReferenceOf(
  channel: AnnouncementChannel,
): Partial<ConversationReference> {
  return channel.conversationReference as Partial<ConversationReference>;
}

/** Canais que recebem os parabéns. */
@Injectable()
export class AnnouncementChannelsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Cadastra o canal ou, se já existir, atualiza os dados (o serviceUrl pode mudar).
   * `upsert` = "update se existir, senão insert", numa única operação.
   */
  register(registration: ChannelRegistration): Promise<AnnouncementChannel> {
    const data = {
      channelName: registration.channelName ?? null,
      teamId: registration.teamId ?? null,
      teamName: registration.teamName ?? null,
      conversationReference: registration.conversationReference as Prisma.InputJsonValue,
      registeredBy: registration.registeredBy ?? null,
    };
    return this.prisma.announcementChannel.upsert({
      where: { channelId: registration.channelId },
      create: { channelId: registration.channelId, ...data },
      update: data,
    });
  }

  /** @returns false se o canal não estava cadastrado */
  async unregisterByChannelId(channelId: string): Promise<boolean> {
    const { count } = await this.prisma.announcementChannel.deleteMany({
      where: { channelId },
    });
    return count > 0;
  }

  async delete(id: string): Promise<void> {
    const { count } = await this.prisma.announcementChannel.deleteMany({ where: { id } });
    if (count === 0) throw new NotFoundError('Canal não encontrado.');
  }

  listAll(): Promise<AnnouncementChannel[]> {
    return this.prisma.announcementChannel.findMany({ orderBy: { createdAt: 'asc' } });
  }
}
