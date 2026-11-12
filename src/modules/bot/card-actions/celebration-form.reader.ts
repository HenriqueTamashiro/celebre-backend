import { Injectable } from '@nestjs/common';
import { InvalidInputError } from '../../../shared/errors/domain-errors';
import { parseIsoDate } from '../../../shared/time/plain-date';
import { CelebrationDate } from '../../celebrations/domain/celebration-date';
import {
  createCelebrationDetails,
  type CelebrationDetails,
} from '../../celebrations/domain/celebration-details';
import { CelebrationType } from '../../celebrations/domain/celebration-type';
import { FormField } from '../cards/celebration-form.card';
import type { SubmitData } from '../turn/submit-data';

/**
 * Converte o JSON do formulário em CelebrationDetails. Entrada de exemplo:
 * { "action": "saveCelebration", "type": "WORK_ANNIVERSARY", "personName": "João Souza",
 *   "personAadObjectId": "6f1e...", "date": "2020-02-10", "countYears": "false" }
 *
 * Regra do ano (o Input.Date sempre traz um ano, mas nem sempre ele deve ser guardado):
 * - Aniversário      → ano DESCARTADO (idade é dado pessoal; não precisamos dele);
 * - Tempo de empresa → ano GUARDADO (é o ano de admissão);
 * - Data especial    → guardado só se "contar os anos" estiver marcado.
 */
@Injectable()
export class CelebrationFormReader {
  read(data: SubmitData): CelebrationDetails {
    const type = parseType(data.text(FormField.TYPE));
    const date = parseIsoDate(data.text(FormField.DATE));
    if (!date) throw new InvalidInputError('Informe uma data válida.');

    const keepYear =
      type === CelebrationType.WORK_ANNIVERSARY ||
      (type === CelebrationType.CUSTOM && data.text(FormField.COUNT_YEARS) === 'true');

    return createCelebrationDetails({
      type,
      title: data.text(FormField.TITLE),
      personName: data.text(FormField.PERSON_NAME),
      personAadObjectId: data.text(FormField.PERSON_AAD_OBJECT_ID),
      date: CelebrationDate.fromPlainDate(date, keepYear),
      message: data.text(FormField.MESSAGE),
    });
  }
}

function parseType(value: string): CelebrationType {
  // `value in CelebrationType` confere se a string é uma das chaves do enum.
  if (!(value in CelebrationType)) throw new InvalidInputError('Escolha o tipo da data.');
  return value as CelebrationType;
}
