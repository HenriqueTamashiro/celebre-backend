import { Injectable } from '@nestjs/common';
import { InvalidInputError } from '../../../shared/errors/domain-errors';
import { CelebrationDate } from '../../celebrations/domain/celebration-date';
import {
  createCelebrationDetails,
  type CelebrationDetails,
} from '../../celebrations/domain/celebration-details';
import {
  CelebrationType,
  typeFromCommandWord,
} from '../../celebrations/domain/celebration-type';

export const QUICK_ADD_USAGE = [
  'Formato: `cadastrar <tipo> <dd/mm[/aaaa]> <nome ou título>`',
  '- `cadastrar aniversário 15/03 Maria Silva`',
  '- `cadastrar empresa 10/02/2020 João Souza`',
  '- `cadastrar data 01/05 Dia do Trabalho`',
].join('\n');

/**
 *   cadastrar aniversário 15/03 Maria Silva
 *   │         │          │  │  └─ grupo 5: nome (ou título, se for data especial)
 *   │         │          │  └──── grupo 3: mês   (grupo 4, opcional: "/2020" = ano)
 *   │         │          └─────── grupo 2: dia
 *   │         └────────────────── grupo 1: tipo (aniversário | empresa | data)
 *   └──────────────────────────── palavra fixa
 *
 * Flags: `i` ignora maiúsculas; `u` habilita Unicode (acentos em \S).
 */
const PATTERN = /^cadastrar\s+(\S+)\s+(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s+(.+)$/iu;

/** Lê o comando de cadastro rápido. */
@Injectable()
export class CelebrationCommandParser {
  looksLikeQuickAdd(normalizedText: string): boolean {
    return normalizedText.startsWith('cadastrar ');
  }

  /**
   * @param text texto ORIGINAL (com acentos e maiúsculas, para o nome sair certo)
   * @throws InvalidInputError formato errado, tipo desconhecido ou dados inválidos
   */
  parse(text: string): CelebrationDetails {
    const match = PATTERN.exec(text.trim());
    if (!match) {
      throw new InvalidInputError(`Não entendi o cadastro.\n\n${QUICK_ADD_USAGE}`);
    }

    // Desestruturação: ignora o índice 0 (texto inteiro) e nomeia os grupos.
    const [, typeWord, day, month, year, nameOrTitle] = match;
    const type = typeFromCommandWord(typeWord);
    if (!type) {
      throw new InvalidInputError(
        `Tipo "${typeWord}" desconhecido. Use aniversário, empresa ou data.`,
      );
    }

    const date = CelebrationDate.of(
      Number(day),
      Number(month),
      year ? Number(year) : null,
    );
    const name = nameOrTitle.trim();
    return createCelebrationDetails(
      type === CelebrationType.CUSTOM
        ? { type, title: name, date }
        : { type, personName: name, date },
    );
  }
}
