import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe } from '@nestjs/common';
import { AdminOnly } from '../auth/decorators/admin-only.decorator';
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
  async list() {
    return (await this.channels.listAll()).map((channel) => ({
      id: channel.id,
      displayName: channelDisplayName(channel),
      channelName: channel.channelName,
      teamName: channel.teamName,
      createdAt: channel.createdAt,
    }));
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.channels.delete(id);
  }
}
