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

/** Canais que recebem os parabéns. Cada canal pertence a uma organização. */
@Injectable()
export class AnnouncementChannelsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Cadastra o canal ou, se já existir, atualiza os dados (o serviceUrl pode mudar).
   * `upsert` = "update se existir, senão insert", numa única operação.
   */
  register(
    organizationId: string,
    registration: ChannelRegistration,
  ): Promise<AnnouncementChannel> {
    const data = {
      channelName: registration.channelName ?? null,
      teamId: registration.teamId ?? null,
      teamName: registration.teamName ?? null,
      conversationReference: registration.conversationReference as Prisma.InputJsonValue,
      registeredBy: registration.registeredBy ?? null,
    };
    return this.prisma.announcementChannel.upsert({
      // Chave composta (organizationId + channelId): o nome é gerado pelo Prisma a partir da @@unique.
      where: {
        organizationId_channelId: { organizationId, channelId: registration.channelId },
      },
      create: { organizationId, channelId: registration.channelId, ...data },
      // Nome que não veio desta vez (o Teams não respondeu) não apaga o que já estava salvo.
      update: {
        ...data,
        channelName: registration.channelName ?? undefined,
        teamName: registration.teamName ?? undefined,
      },
    });
  }

  /** Evento "canal renomeado" do Teams. Canal que não recebe parabéns: nada muda. */
  async renameChannel(
    organizationId: string,
    channelId: string,
    channelName: string,
  ): Promise<void> {
    await this.prisma.announcementChannel.updateMany({
      where: { organizationId, channelId },
      data: { channelName },
    });
  }

  /** Evento "equipe renomeada": vale para todos os canais cadastrados dessa equipe. */
  async renameTeam(
    organizationId: string,
    teamId: string,
    teamName: string,
  ): Promise<void> {
    await this.prisma.announcementChannel.updateMany({
      where: { organizationId, teamId },
      data: { teamName },
    });
  }

  /** @returns false se o canal não estava cadastrado */
  async unregisterByChannelId(
    organizationId: string,
    channelId: string,
  ): Promise<boolean> {
    const { count } = await this.prisma.announcementChannel.deleteMany({
      where: { organizationId, channelId },
    });
    return count > 0;
  }

  /** deleteMany com { id, organizationId }: o canal de outra empresa conta como "não encontrado". */
  async delete(organizationId: string, id: string): Promise<void> {
    const { count } = await this.prisma.announcementChannel.deleteMany({
      where: { id, organizationId },
    });
    if (count === 0) throw new NotFoundError('Canal não encontrado.');
  }

  listAll(organizationId: string): Promise<AnnouncementChannel[]> {
    return this.prisma.announcementChannel.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
    });
  }
}
