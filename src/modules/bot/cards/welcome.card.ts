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
            '2. No painel do Celebre, carregue os funcionários e ajuste as celebrações\n' +
            '3. Pronto! No dia e no horário de cada celebração, os parabéns aparecem no canal 🥳',
        ),
      ],
      [
        runCommandButton('🗓️ Próximas datas', 'proximas'),
        runCommandButton('❓ Ajuda', 'ajuda'),
      ],
    );
  }
}
