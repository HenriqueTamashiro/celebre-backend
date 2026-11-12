import { Injectable } from '@nestjs/common';
import type { Attachment } from 'botbuilder';
import {
  CELEBRATION_TYPE_INFO,
  CelebrationType,
} from '../../celebrations/domain/celebration-type';
import { card, submit, subtle, title, type CardElement } from './adaptive-cards';
import { CardAction } from './card-actions';

/** Ids dos inputs = chaves do JSON que volta ao bot quando clicam em "Salvar". */
export const FormField = {
  TYPE: 'type',
  PERSON_NAME: 'personName',
  PERSON_AAD_OBJECT_ID: 'personAadObjectId',
  TITLE: 'title',
  DATE: 'date',
  COUNT_YEARS: 'countYears',
  MESSAGE: 'message',
} as const;

/** Formulário "Nova data". Quem lê a resposta é o CelebrationFormReader. */
@Injectable()
export class CelebrationFormCard {
  create(): Attachment {
    return card(
      [
        title('🎉 Nova data'),
        subtle(
          'Preencha o nome para aniversário/tempo de empresa, ou o título para data especial.',
        ),
        typeChoice(),
        input('Input.Text', FormField.PERSON_NAME, 'Nome da pessoa', { maxLength: 150 }),
        peoplePicker(),
        input('Input.Text', FormField.TITLE, 'Título (data especial)', {
          placeholder: 'Ex.: Fundação da empresa',
          maxLength: 150,
        }),
        input(
          'Input.Date',
          FormField.DATE,
          'Data (para tempo de empresa, a data de admissão)',
          {
            isRequired: true,
            errorMessage: 'Informe a data.',
          },
        ),
        {
          type: 'Input.Toggle',
          id: FormField.COUNT_YEARS,
          title: 'Data especial: contar os anos a partir desta data',
          valueOn: 'true',
          valueOff: 'false',
          value: 'false',
        },
        input('Input.Text', FormField.MESSAGE, 'Mensagem no card (opcional)', {
          isMultiline: true,
          maxLength: 500,
        }),
      ],
      [submit('Salvar', { action: CardAction.SAVE_CELEBRATION })],
    );
  }
}

function typeChoice(): CardElement {
  // Object.values(CelebrationType) = ['BIRTHDAY', 'WORK_ANNIVERSARY', 'CUSTOM']
  const choices = Object.values(CelebrationType).map((type) => ({
    title: `${CELEBRATION_TYPE_INFO[type].emoji} ${CELEBRATION_TYPE_INFO[type].label}`,
    value: type,
  }));
  return input('Input.ChoiceSet', FormField.TYPE, 'Tipo', {
    style: 'compact',
    value: CelebrationType.BIRTHDAY,
    isRequired: true,
    choices,
  });
}

/**
 * Seletor de pessoas da organização: o próprio Teams busca no Microsoft Graph
 * (`Data.Query` em graph.microsoft.com/users) e devolve o AAD Object ID escolhido.
 */
function peoplePicker(): CardElement {
  return input(
    'Input.ChoiceSet',
    FormField.PERSON_AAD_OBJECT_ID,
    'Pessoa no Teams (opcional, para @mencionar)',
    {
      choices: [],
      'choices.data': { type: 'Data.Query', dataset: 'graph.microsoft.com/users' },
    },
  );
}

function input(
  type: string,
  id: string,
  label: string,
  extra: CardElement = {},
): CardElement {
  return { type, id, label, ...extra };
}
