import { CardFactory, type Attachment } from 'botbuilder';

/**
 * Peças reutilizáveis de Adaptive Cards (https://adaptivecards.io). Cada função
 * devolve um objeto JSON, para que os cards fiquem legíveis como descrição da tela.
 */
export type CardElement = Record<string, unknown>;

/** 1.5 é a versão mais recente suportada pelo Teams desktop/web/mobile. */
const VERSION = '1.5';

export function cardContent(
  body: CardElement[],
  actions: CardElement[] = [],
): CardElement {
  return {
    $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
    type: 'AdaptiveCard',
    version: VERSION,
    msteams: { width: 'Full' },
    body,
    // `...(cond ? {...} : {})` = só inclui a chave "actions" se houver ações.
    ...(actions.length > 0 ? { actions } : {}),
  };
}

/** Card completo, já embrulhado no anexo que o Teams entende. */
export function card(body: CardElement[], actions: CardElement[] = []): Attachment {
  return CardFactory.adaptiveCard(cardContent(body, actions));
}

export function text(value: string, extra: CardElement = {}): CardElement {
  return { type: 'TextBlock', text: value, wrap: true, ...extra };
}

export function title(value: string): CardElement {
  return text(value, { size: 'Large', weight: 'Bolder' });
}

/**
 * Imagem por link: o Teams baixa a imagem do nosso servidor. 360px de largura cabe bem no
 * card; `allowExpand` deixa abrir em tamanho grande ao clicar.
 */
export function image(url: string, altText: string): CardElement {
  return {
    type: 'Image',
    url,
    altText,
    width: '360px',
    spacing: 'Medium',
    msTeams: { allowExpand: true },
  };
}

export function subtle(value: string): CardElement {
  return text(value, { isSubtle: true, spacing: 'None' });
}

export function highlight(items: CardElement[]): CardElement {
  return { type: 'Container', style: 'emphasis', bleed: true, items };
}

export function columns(...cells: CardElement[]): CardElement {
  return { type: 'ColumnSet', columns: cells, separator: true };
}

/** @param width "auto" (ajusta ao conteúdo) ou "stretch" (ocupa o resto) */
export function column(width: 'auto' | 'stretch', ...items: CardElement[]): CardElement {
  return { type: 'Column', width, verticalContentAlignment: 'Center', items };
}

export function actionSet(...actions: CardElement[]): CardElement {
  return { type: 'ActionSet', actions };
}

/**
 * Botão que envia `data` (+ os inputs do card) de volta ao bot em `activity.value`.
 * Ex.: submit('Remover', { action: 'deleteCelebration', celebrationId: '3f2a...' })
 */
export function submit(buttonTitle: string, data: Record<string, unknown>): CardElement {
  return { type: 'Action.Submit', title: buttonTitle, data };
}

/** O texto do card precisa conter `<at>Nome</at>`; a entidade diz ao Teams QUEM é a pessoa. */
export function mentionText(name: string): string {
  return `<at>${name}</at>`;
}

export function mentionEntity(name: string, aadObjectId: string): CardElement {
  return {
    type: 'mention',
    text: mentionText(name),
    mentioned: { id: aadObjectId, name },
  };
}
