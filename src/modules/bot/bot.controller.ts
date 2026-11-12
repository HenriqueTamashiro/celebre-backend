import { Controller, Logger, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { BotFrameworkAdapter } from '../teams/bot-framework-adapter.service';
import { CelebreBot } from './celebre.bot';

/**
 * "Messaging endpoint" configurado no Azure: https://<seu-dominio>/api/messages
 *
 *   Teams ──POST /api/messages──▶ BotController
 *     1. adapter.process() valida o header Authorization (o token veio da Microsoft?)
 *     2. CelebreBot.run(context) decide o que fazer
 *     3. o adapter escreve a resposta HTTP
 *
 * `@Req()`/`@Res()` dão acesso direto ao request/response do Express, porque é o
 * adapter (e não o Nest) quem escreve a resposta.
 */
@Controller('api/messages')
export class BotController {
  private readonly logger = new Logger(BotController.name);

  constructor(
    private readonly adapter: BotFrameworkAdapter,
    private readonly bot: CelebreBot,
  ) {}

  @Post()
  async receive(@Req() request: Request, @Res() response: Response): Promise<void> {
    const activity = request.body as {
      type?: string;
      conversation?: { conversationType?: string };
      from?: { aadObjectId?: string };
    };

    // Só metadados no log, nunca o texto. O aadObjectId ajuda a configurar os admins.
    this.logger.log(
      `activity type=${activity?.type} conversationType=${activity?.conversation?.conversationType} ` +
        `fromAadObjectId=${activity?.from?.aadObjectId}`,
    );

    await this.adapter.process(request, response, (context) => this.bot.run(context));
  }
}
