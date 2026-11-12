import { Injectable } from '@nestjs/common';
import type { TurnContext } from 'botbuilder';
import { CelebrationsService } from '../../celebrations/celebrations.service';
import { CardAction } from '../cards/card-actions';
import { summaryOf } from '../cards/celebration-labels';
import type { SubmitData } from '../turn/submit-data';
import { organizationIdOf } from '../turn/turn-organization';
import type { CardActionHandler } from './card-action-handler';
import { CelebrationFormReader } from './celebration-form.reader';

/** Botão "Salvar" do formulário de nova data. */
@Injectable()
export class SaveCelebrationAction implements CardActionHandler {
  readonly action = CardAction.SAVE_CELEBRATION;
  readonly requiresAdmin = true;

  constructor(
    private readonly formReader: CelebrationFormReader,
    private readonly celebrations: CelebrationsService,
  ) {}

  async handle(context: TurnContext, data: SubmitData): Promise<void> {
    const saved = await this.celebrations.create(
      organizationIdOf(context),
      this.formReader.read(data),
    );
    await context.sendActivity(`✅ Data cadastrada: ${summaryOf(saved)}`);
  }
}
