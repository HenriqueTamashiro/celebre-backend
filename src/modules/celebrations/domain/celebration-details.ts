import { InvalidInputError } from '../../../shared/errors/domain-errors';
import { CelebrationDate } from './celebration-date';
import { CelebrationType } from './celebration-type';

const MAX_NAME_LENGTH = 150;
const MAX_MESSAGE_LENGTH = 500;
const MAX_HEADLINE_LENGTH = 300;

/**
 * Tudo o que um administrador informa ao cadastrar/editar uma data. Chega por dois
 * caminhos — API (CelebrationRequestDto) e bot (formulário ou comando) — e os dois
 * passam por `createCelebrationDetails`, então as regras valem igualmente.
 */
export interface CelebrationDetails {
  readonly type: CelebrationType;
  readonly title: string | null;
  readonly personName: string | null;
  /** Permite @mencionar a pessoa no card do canal. */
  readonly personAadObjectId: string | null;
  readonly date: CelebrationDate;
  readonly message: string | null;
  /**
   * Frase principal do card escrita pelo admin. Três estados:
   * - texto: o card usa exatamente esta frase (sem IA);
   * - null: "automático", a IA (ou o texto padrão) escreve na hora;
   * - undefined: não informado, então ao editar mantém o que já estava. O bot do Teams
   *   não tem este campo; sem isso, editar pelo bot apagaria a frase.
   */
  readonly headline?: string | null;
}

export interface CelebrationDetailsInput {
  type: CelebrationType;
  title?: string | null;
  personName?: string | null;
  personAadObjectId?: string | null;
  date: CelebrationDate;
  message?: string | null;
  headline?: string | null;
}

/** Marcador que o admin pode usar na frase para os anos se atualizarem sozinhos. */
export const YEARS_PLACEHOLDER = '{anos}';

/**
 * Normaliza (" " vira null, apara espaços) e valida as regras por tipo.
 *
 * Exemplo: `createCelebrationDetails({ type: 'WORK_ANNIVERSARY', personName: 'João', date: CelebrationDate.of(10, 2) })`
 * → lança InvalidInputError, porque tempo de empresa precisa do ano de admissão.
 */
export function createCelebrationDetails(
  input: CelebrationDetailsInput,
): CelebrationDetails {
  // `{ ...input }` copia as propriedades; depois sobrescrevemos os textos normalizados.
  const details: CelebrationDetails = {
    ...input,
    title: blankToNull(input.title),
    personName: blankToNull(input.personName),
    personAadObjectId: blankToNull(input.personAadObjectId),
    message: blankToNull(input.message),
    // undefined continua undefined ("não mexer"); "" vira null ("voltar ao automático").
    headline: input.headline === undefined ? undefined : blankToNull(input.headline),
  };

  switch (details.type) {
    case CelebrationType.BIRTHDAY:
      requireText(details.personName, 'Informe o nome do aniversariante.');
      break;
    case CelebrationType.WORK_ANNIVERSARY:
      requireText(details.personName, 'Informe o nome da pessoa.');
      if (details.date.year === null) {
        throw new InvalidInputError(
          'Tempo de empresa precisa do ano de admissão (ex.: 10/02/2020).',
        );
      }
      break;
    case CelebrationType.CUSTOM:
      requireText(details.title, 'Informe o título da data especial.');
      break;
    default:
      throw new InvalidInputError('Informe o tipo da data.');
  }

  checkLength(details.title, MAX_NAME_LENGTH, 'Título');
  checkLength(details.personName, MAX_NAME_LENGTH, 'Nome');
  checkLength(details.message, MAX_MESSAGE_LENGTH, 'Mensagem');
  checkLength(details.headline ?? null, MAX_HEADLINE_LENGTH, 'Frase principal');
  // "<" e ">" ficam de fora: o Teams lê "<at>...</at>" como menção, e a menção certa é o código que coloca.
  if (details.headline && /[<>]/.test(details.headline)) {
    throw new InvalidInputError('A frase principal não pode ter os caracteres < e >.');
  }
  return details;
}

function requireText(value: string | null, message: string): void {
  if (value === null) throw new InvalidInputError(message);
}

function checkLength(value: string | null, max: number, field: string): void {
  if (value !== null && value.length > max) {
    throw new InvalidInputError(`${field} deve ter no máximo ${max} caracteres.`);
  }
}

function blankToNull(value: string | null | undefined): string | null {
  return value === null || value === undefined || value.trim() === ''
    ? null
    : value.trim();
}
