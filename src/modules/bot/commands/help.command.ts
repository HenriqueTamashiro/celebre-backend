import { Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import type { CommandInput } from '../turn/command-input';
import type { CommandHandler } from './command-handler';

export const HELP_TEXT = [
  '**Celebre** 🎉 — eu lembro o time das datas importantes!',
  '',
  '**Para todos**',
  '- `próximas` — datas dos próximos 30 dias (ou `próximas 7`)',
  '- `listar` — todas as datas cadastradas',
  '',
  '**Para administradores**',
  '- `cadastrar` — abre o formulário de nova data',
  '- `cadastrar aniversário 15/03 Maria Silva`',
  '- `cadastrar empresa 10/02/2020 João Souza` (data de admissão, com ano)',
  '- `cadastrar data 01/05 Dia do Trabalho` (ou `01/05/1990` para contar os anos)',
  '- `configurar canal` — no canal, mencionando o bot: os parabéns passam a sair ali',
  '- `remover canal` — para de publicar no canal atual',
  '- `anunciar hoje` — publica agora as celebrações de hoje',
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
