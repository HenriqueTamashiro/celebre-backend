import { submit, type CardElement } from './adaptive-cards';

/**
 * Nomes das ações enviadas pelos botões (campo "action" do Action.Submit).
 * Card e handler usam as MESMAS constantes: um erro de digitação vira erro de compilação.
 */
export const CardAction = {
  SAVE_CELEBRATION: 'saveCelebration',
  DELETE_CELEBRATION: 'deleteCelebration',
  RUN_COMMAND: 'runCommand',
} as const;

export const CELEBRATION_ID_FIELD = 'celebrationId';
export const COMMAND_FIELD = 'command';

/** Botão que equivale a digitar um comando. Ex.: runCommandButton('Próximas datas', 'proximas'). */
export function runCommandButton(buttonTitle: string, command: string): CardElement {
  return submit(buttonTitle, {
    action: CardAction.RUN_COMMAND,
    [COMMAND_FIELD]: command,
  });
}
