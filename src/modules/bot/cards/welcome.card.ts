import { Injectable } from '@nestjs/common';
import type { Attachment } from 'botbuilder';
import { card, text, title } from './adaptive-cards';
import { runCommandButton } from './card-actions';

/** Card enviado quando o Celebre é instalado num chat ou time. */
@Injectable()
export class WelcomeCard {
  create(): Attachment {
    return card(
      [
        title('🎉 Olá! Eu sou o Celebre.'),
        text(
          'Vou lembrar o time de **aniversários**, **tempo de empresa** e **datas especiais**, ' +
            'publicando os parabéns num canal do Teams.',
        ),
        text('**Para começar (administradores):**', { spacing: 'Medium' }),
        text(
          '1. No canal escolhido, escreva `@Celebre configurar canal`\n' +
            '2. Cadastre as datas com `cadastrar`\n' +
            '3. Pronto! Às 9h do dia, os parabéns aparecem no canal 🥳',
        ),
      ],
      [
        runCommandButton('🗓️ Próximas datas', 'proximas'),
        runCommandButton('❓ Ajuda', 'ajuda'),
      ],
    );
  }
}
