import { Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import { InvalidInputError } from '../../../shared/errors/domain-errors';
import { CelebrationsService } from '../../celebrations/celebrations.service';
import { CardAction, CELEBRATION_ID_FIELD } from '../cards/card-actions';
import { summaryOf } from '../cards/celebration-labels';
import type { SubmitData } from '../turn/submit-data';
import { organizationIdOf } from '../turn/turn-organization';
import type { CardActionHandler } from './card-action-handler';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Botão "Remover" do card de lista. */
@Injectable()
export class DeleteCelebrationAction implements CardActionHandler {
  readonly action = CardAction.DELETE_CELEBRATION;
  readonly requiresAdmin = true;

  constructor(private readonly celebrations: CelebrationsService) {}

  async handle(context: TurnContext, data: SubmitData): Promise<void> {
    // O id vem do cliente: validamos o formato antes de consultar o banco.
    const id = data.text(CELEBRATION_ID_FIELD);
    if (!UUID_PATTERN.test(id))
      throw new InvalidInputError('Identificador de data inválido.');

    const removed = await this.celebrations.delete(organizationIdOf(context), id);
    await context.sendActivity(`🗑️ Data removida: ${summaryOf(removed)}`);
  }
}
