import { Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import type { CommandInput } from '../turn/command-input';
import type { CommandHandler } from './command-handler';

export const HELP_TEXT = [
  '**Celebre** 🎉 — eu publico aniversários, tempo de casa e datas especiais no canal do time!',
  '',
  '**Para todos**',
  '- `próximas` — o que será publicado nos próximos 30 dias (ou `próximas 7`)',
  '',
  '**Para administradores**',
  '- `configurar canal` — no canal, mencionando o bot: as publicações passam a sair ali',
  '- `remover canal` — para de publicar no canal atual',
  '- `anunciar hoje` — publica agora tudo o que é de hoje, sem esperar o horário',
  '',
  'Funcionários, celebrações, horários e anúncios são configurados no painel do Celebre.',
].join('\n');

/** "ajuda" — também responde a mensagem vazia e cumprimentos. */
@Injectable()
export class HelpCommand implements CommandHandler {
  canHandle(input: CommandInput): boolean {
    return input.is('', 'ajuda', 'help', 'oi', 'ola', 'menu');
  }

  async handle(context: TurnContext): Promise<void> {
    await context.sendActivity(HELP_TEXT);
  }
}
