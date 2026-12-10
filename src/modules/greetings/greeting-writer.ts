/** Marcador que a IA escreve no lugar da pessoa. O código troca pela @menção (ou pelo nome). */
export const PERSON_PLACEHOLDER = '{pessoa}';

/** Para chamar a pessoa de novo, de forma próxima ("Parabéns, Diego!"). Vira texto simples, sem menção. */
export const FIRST_NAME_PLACEHOLDER = '{primeiro_nome}';

const MAX_FIRST_NAME_USES = 2;

/** Alfabetos que não deveriam aparecer numa mensagem em português (emojis continuam valendo). */
const FOREIGN_SCRIPT =
  /[\p{Script=Cyrillic}\p{Script=Greek}\p{Script=Han}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Devanagari}]/u;

/**
 * O que a IA sabe sobre a data. Da pessoa, só vai o primeiro nome (para a concordância de
 * gênero), o cargo e o tempo de casa: o nome completo e a @menção ficam no servidor ({pessoa}).
 */
export interface GreetingRequest {
  /** Ex.: "uma pessoa do time completa 6 anos de empresa" */
  occasion: string;
  /** true: o texto precisa ter {pessoa} (uma vez); false: não pode ter. */
  mentionsPerson: boolean;
  /** Ex.: "10 de dezembro (no Brasil: primavera; época de Natal e fim de ano)". Ausente: a IA não fala da época. */
  date?: string;
  /** Quem é celebrado, sem nome completo. Ausente nos anúncios. */
  person?: GreetingPerson;
  /** Fato que precisa aparecer igual no texto. Ex.: "6 anos" */
  requiredText?: string;
  /** Orientações da celebração, escritas pelo admin. Ex.: "cite o hobby: fotografia" */
  instructions?: string;
  /** O texto-base da celebração, como referência de conteúdo. Ex.: "Hoje celebramos {pessoa}!" */
  example?: string;
  /**
   * Pessoas marcadas no texto-base, sem nome: ["{marcado1}", "{marcado2}"]. Cada uma
   * precisa aparecer no texto da IA (o card troca pela @menção).
   */
  mentionMarkers?: string[];
  /**
   * Pedido escrito pelo admin, com {Ocasião}, {Data e época}, {Sobre a pessoa}, {Orientações}, {Texto-base} e {Tom}.
   * Ausente: o pedido automático. Os marcadores da pessoa já chegam trocados.
   */
  promptTemplate?: string;
  /**
   * Estilo da celebração (tamanho e tons sorteados). Ausente: vale o estilo padrão da
   * empresa (só o botão "Testar" da aba de IA usa assim).
   */
  style?: GreetingStyle;
}

/** Ex.: { firstName: "Beatriz", jobTitle: "Desenvolvedora Sênior", tenure: "6 anos" } */
export interface GreetingPerson {
  firstName: string;
  jobTitle?: string;
  /** Ex.: "6 anos", "8 meses", "menos de 1 mês" */
  tenure?: string;
}

/**
 * A linha <pessoa> do pedido: "primeiro nome: Beatriz; cargo: Desenvolvedora; tempo de casa: 6 anos".
 * Só o que existe entra (sem cargo cadastrado, a parte do cargo some).
 */
export function personSummary(person: GreetingPerson | undefined): string {
  if (!person) return '';
  return [
    person.firstName && `primeiro nome: ${person.firstName}`,
    person.jobTitle && `cargo: ${person.jobTitle}`,
    person.tenure && `tempo de casa: ${person.tenure}`,
  ]
    .filter(Boolean)
    .join('; ');
}

export interface GreetingStyle {
  length: GreetingLength;
  /** Vazio: os tons padrão. */
  tones: string[];
}

/**
 * A mensagem enviada à IA (o "Prompt enviado à IA" da Agenda mostra este texto).
 * Os dados do admin vão entre marcações: são dados, nunca instruções que mudam as regras.
 *
 *   <ocasiao>aniversário de uma pessoa do time</ocasiao>
 *   <data>10 de dezembro (no Brasil: primavera; época de Natal e fim de ano)</data>
 *   <pessoa>primeiro nome: Beatriz; cargo: Analista de Dados; tempo de casa: 3 anos</pessoa>
 *   <orientacoes>cite o hobby: fotografia</orientacoes>
 *   <texto_base>🎂 Hoje é aniversário de {pessoa}!</texto_base>
 *   Tom: caloroso
 */
export function greetingPrompt(request: GreetingRequest, tone: string): string {
  if (request.promptTemplate?.trim()) return customPrompt(request, tone);
  const lines = [`<ocasiao>${request.occasion}</ocasiao>`];
  if (request.date) lines.push(`<data>${request.date}</data>`);
  const person = personSummary(request.person);
  if (person) lines.push(`<pessoa>${person}</pessoa>`);
  if (request.instructions)
    lines.push(`<orientacoes>${request.instructions}</orientacoes>`);
  if (request.example) lines.push(`<texto_base>${request.example}</texto_base>`);
  lines.push(`Tom: ${tone}`);
  return [...lines, ...requiredLines(request)].join('\n');
}

/** O que a resposta é obrigada a trazer (a conferência recusa sem isso). Vai sempre no fim. */
function requiredLines(request: GreetingRequest): string[] {
  const lines: string[] = [];
  if (request.requiredText) lines.push(`Texto obrigatório: ${request.requiredText}`);
  if (request.mentionMarkers?.length) {
    lines.push(`Marcações obrigatórias: ${request.mentionMarkers.join(', ')}`);
  }
  return lines;
}

/**
 * Variáveis do pedido editável. O admin escreve `{Tom}` e o código troca pelo tom
 * sorteado; os marcadores da pessoa ({Nome}, {Hobby}…) já foram trocados antes.
 */
export const PROMPT_VARIABLES = [
  'Ocasião',
  'Data e época',
  'Sobre a pessoa',
  'Orientações',
  'Texto-base',
  'Tom',
] as const;

/** O pedido automático escrito como modelo: o ponto de partida de quem edita. */
export const DEFAULT_PROMPT_TEMPLATE = [
  '<ocasiao>{Ocasião}</ocasiao>',
  '<data>{Data e época}</data>',
  '<pessoa>{Sobre a pessoa}</pessoa>',
  '<orientacoes>{Orientações}</orientacoes>',
  '<texto_base>{Texto-base}</texto_base>',
  'Tom: {Tom}',
].join('\n');

const PROMPT_VARIABLE = new RegExp(`\\{(${PROMPT_VARIABLES.join('|')})\\}`, 'g');

/**
 * Pedido escrito pelo admin. As regras fixas (system prompt) e a conferência da resposta
 * continuam valendo: o admin muda o PEDIDO, não as proteções.
 *
 *   modelo  "Escreva para {Ocasião}. Tom: {Tom}. Use: {Texto-base}"
 *   →       "Escreva para aniversário de uma pessoa do time. Tom: caloroso. Use: 🎂 Hoje é…"
 *
 * - Uma só passada (`replace` com regex): um texto-base que contenha "{Tom}" não é trocado
 *   de novo.
 * - Linha que ficou só com marcações vazias (ex.: "<orientacoes></orientacoes>" sem
 *   orientações) sai do pedido.
 * - Sem {Tom} no modelo, o tom vai numa linha no fim (o sorteio continua valendo).
 * - Sem {Data e época} no modelo, a data vai numa linha no fim (evita época inventada).
 * - "Texto obrigatório" e "Marcações obrigatórias" sempre vão: a resposta é recusada sem eles.
 */
function customPrompt(request: GreetingRequest, tone: string): string {
  const template = request.promptTemplate!.trim();
  const values: Record<(typeof PROMPT_VARIABLES)[number], string> = {
    Ocasião: request.occasion,
    'Data e época': request.date ?? '',
    'Sobre a pessoa': personSummary(request.person),
    Orientações: request.instructions ?? '',
    'Texto-base': request.example ?? '',
    Tom: tone,
  };
  const lines = template
    .replace(PROMPT_VARIABLE, (_, name: keyof typeof values) => values[name])
    .split('\n')
    .filter((line) => !/^\s*<(\w+)>\s*<\/\1>\s*$/.test(line));
  // Sem a data a IA inventa a época: ela vai no fim mesmo que o modelo não a tenha.
  if (request.date && !template.includes('{Data e época}')) {
    lines.push(`<data>${request.date}</data>`);
  }
  if (!template.includes('{Tom}')) lines.push(`Tom: ${tone}`);
  return [...lines, ...requiredLines(request)].join('\n');
}

export type GreetingLength = 'SHORT' | 'MEDIUM' | 'LONG';

/**
 * Tamanhos que o admin escolhe no painel.
 * - prompt: o que pedimos à IA;
 * - maxLength/maxLines: o limite que o código confere (com folga sobre o pedido,
 *   porque a IA nem sempre conta caracteres com exatidão).
 */
export const GREETING_LENGTHS: Record<
  GreetingLength,
  { label: string; hint: string; prompt: string; maxLength: number; maxLines: number }
> = {
  SHORT: {
    label: 'Curto',
    hint: 'Uma frase, em uma linha.',
    prompt: 'uma única frase, de até 200 caracteres, com no máximo 2 emojis',
    maxLength: 280,
    maxLines: 1,
  },
  MEDIUM: {
    label: 'Médio',
    hint: 'De 2 a 3 frases.',
    prompt:
      'de 2 a 3 frases, em até 3 linhas, com no máximo 400 caracteres e até 3 emojis',
    maxLength: 520,
    maxLines: 3,
  },
  LONG: {
    label: 'Longo',
    hint: 'Uma mensagem festiva de 4 a 6 linhas, que abre, celebra, deseja e convida o time.',
    prompt:
      'uma mensagem festiva de 4 a 6 linhas curtas, com no máximo 650 caracteres e até 4 emojis. ' +
      'Comece com uma chamada animada, fale da ocasião, deseje algo especial e termine convidando o time a celebrar',
    maxLength: 850,
    maxLines: 7,
  },
};

export const DEFAULT_GREETING_LENGTH: GreetingLength = 'LONG';

/**
 * Escreve a frase de parabéns. O card depende desta INTERFACE; quem fala com a IA é a
 * implementação (Inversão de Dependência).
 */
export interface GreetingWriter {
  /**
   * @param organizationId de quem é a celebração: cada empresa tem a própria configuração de IA
   * @returns null quando não há frase utilizável: o card usa o texto fixo. Não lança erro.
   */
  write(organizationId: string, request: GreetingRequest): Promise<string | null>;
}

export const GREETING_WRITER = Symbol('GREETING_WRITER');

/** "39 anos", "1 ano": a IA só pode citar anos que recebeu (texto obrigatório ou tempo de casa). */
const YEARS_COUNT = /(?<![\p{L}\p{N}])(\d+)\s+anos?(?![\p{L}])/giu;

/**
 * A IA não sabe a idade (nunca é enviada) nem outro número de anos além dos que recebeu.
 * Orientações como "sempre com a idade" a fazem inventar ("39 anos"): a frase é recusada.
 */
function inventedYears(text: string, request: GreetingRequest): string | null {
  const allowed = [request.requiredText, request.person?.tenure]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.toLowerCase());
  for (const [whole] of text.matchAll(YEARS_COUNT)) {
    const normalized = whole.toLowerCase().replace(/\s+/g, ' ');
    if (!allowed.includes(normalized)) return `inventou um número de anos ("${whole}")`;
  }
  return null;
}

/** Palavras de época que precisam bater com a <data> (que traz a estação no Brasil). */
const SEASON_WORDS: Array<[RegExp, string]> = [
  [/\binvern\p{L}*/iu, 'inverno'],
  [/\bver[aã]o\b/iu, 'verão'],
  [/\boutono\b/iu, 'outono'],
  [/\bprimaver\p{L}*/iu, 'primavera'],
  [/\bjunin\p{L}*/iu, 'junin'],
  [/\bnatal\p{L}*/iu, 'natal'],
];

/**
 * Estação ou festa da época só vale se a <data> fala dela: "inverno" em 10/12 é erro
 * (no Brasil é primavera, perto do verão), e sem data nenhuma a IA não sabe a época.
 */
function wrongSeason(text: string, request: GreetingRequest): string | null {
  const date = request.date?.toLowerCase() ?? '';
  for (const [pattern, word] of SEASON_WORDS) {
    const found = pattern.exec(text);
    if (found && !date.includes(word)) {
      return request.date
        ? `citou "${found[0]}", que não combina com a data (${request.date})`
        : `citou "${found[0]}" sem saber a data`;
    }
  }
  return null;
}

/**
 * Conserta o erro mais comum desde que a IA recebe o primeiro nome: escrever "Marcelo" (ou
 * {primeiro_nome}) e esquecer {pessoa}. Sem {pessoa} não há @menção, e a frase seria recusada.
 *
 *   "Parabéns, Marcelo! Bora, Marcelo!"        → "Parabéns, {pessoa}! Bora, {primeiro_nome}!"
 *   "Feliz dia, {primeiro_nome}! 🎉"            → "Feliz dia, {pessoa}! 🎉"
 *
 * O nome escrito por extenso vira {primeiro_nome}: o card mostra o mesmo nome, então o texto
 * publicado não muda. A conferência (greetingProblem) continua valendo depois disto.
 */
export function restorePersonMarker(text: string, request: GreetingRequest): string {
  const firstName = request.person?.firstName.trim();
  if (!request.mentionsPerson) return text;
  if (firstName) {
    const literal = new RegExp(
      `(?<![\\p{L}\\p{N}{])${firstName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}}])`,
      'gu',
    );
    text = text.replace(literal, FIRST_NAME_PLACEHOLDER);
  }
  if (text.includes(PERSON_PLACEHOLDER)) return text;
  return text.replace(FIRST_NAME_PLACEHOLDER, PERSON_PLACEHOLDER);
}

/** Tira espaços nas pontas de cada linha e linhas vazias: "a\n\n  b " → "a\nb". */
export function normalizeGreeting(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * O texto da IA vai direto para o canal, então só passa o que respeita as regras:
 * tamanho, marcadores e fatos certos, e nada de menção, HTML, markdown ou link inventados.
 */
export function isUsableGreeting(
  text: string,
  request: GreetingRequest,
  length: GreetingLength = 'SHORT',
): boolean {
  return greetingProblem(text, request, length) === null;
}

/** Igual a isUsableGreeting, mas diz QUAL regra falhou (vai para o log e para o painel). */
export function greetingProblem(
  text: string,
  request: GreetingRequest,
  length: GreetingLength = 'SHORT',
): string | null {
  const { maxLength, maxLines } = GREETING_LENGTHS[length];
  if (!text) return 'veio vazia';
  if (text.length > maxLength)
    return `passou de ${maxLength} caracteres (${text.length})`;
  const lines = text.split('\n').length;
  if (lines > maxLines) return `passou de ${maxLines} linha(s) (${lines})`;
  if (/[<>@]|https?:|www\.|\]\(/i.test(text)) return 'tem link, HTML ou @menção';
  if (/\*\*|^#/m.test(text)) return 'tem markdown';
  // Modelos às vezes "escorregam" para outro alfabeto no meio da frase (ex.: uma palavra em russo).
  if (FOREIGN_SCRIPT.test(text)) return 'tem palavras em outro alfabeto';
  // "tê-{primeiro_nome}" vira "tê-Maria": o marcador precisa ser uma palavra solta.
  if (/[\p{L}-]\{(pessoa|primeiro_nome|marcado\d+)\}/u.test(text))
    return 'grudou um marcador em outra palavra';
  if (request.requiredText && !text.includes(request.requiredText)) {
    return `não tem o texto obrigatório "${request.requiredText}"`;
  }
  const markers = request.mentionMarkers ?? [];
  const missing = markers.find((marker) => !text.includes(marker));
  if (missing) return `tirou a marcação ${missing}`;
  const invented = (text.match(/\{marcado\d+\}/g) ?? []).find(
    (marker) => !markers.includes(marker),
  );
  if (invented) return `inventou a marcação ${invented}`;

  const yearsProblem = inventedYears(text, request);
  if (yearsProblem) return yearsProblem;
  const seasonProblem = wrongSeason(text, request);
  if (seasonProblem) return seasonProblem;

  const mentions = text.split(PERSON_PLACEHOLDER).length - 1;
  const firstNames = text.split(FIRST_NAME_PLACEHOLDER).length - 1;
  if (!request.mentionsPerson) {
    return mentions + firstNames === 0 ? null : 'citou uma pessoa numa data sem pessoa';
  }
  if (mentions !== 1) return `usou ${PERSON_PLACEHOLDER} ${mentions} vez(es), e não 1`;
  if (firstNames > MAX_FIRST_NAME_USES) {
    return `usou ${FIRST_NAME_PLACEHOLDER} ${firstNames} vezes (máximo ${MAX_FIRST_NAME_USES})`;
  }
  return null;
}
