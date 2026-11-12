import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe } from '@nestjs/common';
import { AdminOnly } from '../auth/decorators/admin-only.decorator';
import { CurrentOrganizationId } from '../auth/decorators/current-organization-id.decorator';
import {
  AnnouncementChannelsService,
  channelDisplayName,
} from './announcement-channels.service';

/**
 * Lista e remove canais. Não há POST: cadastrar exige o endereço da conversa,
 * que só existe quando alguém fala com o bot DENTRO do canal ("@Celebre configurar canal").
 */
@Controller('channels')
@AdminOnly()
export class AnnouncementChannelsController {
  constructor(private readonly channels: AnnouncementChannelsService) {}

  /** Não expõe o conversationReference: é detalhe interno do Bot Framework. */
  @Get()
  async list(@CurrentOrganizationId() organizationId: string) {
    return (await this.channels.listAll(organizationId)).map((channel) => ({
      id: channel.id,
      displayName: channelDisplayName(channel),
      channelName: channel.channelName,
      teamName: channel.teamName,
      createdAt: channel.createdAt,
    }));
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.channels.delete(organizationId, id);
  }
}
