import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CelebrationRule, NoticeRecurrence } from '@prisma/client';
import { MAX_TONE_LENGTH, MAX_TONES } from '../../greetings/ai-models';
import { GREETING_LENGTHS, type GreetingLength } from '../../greetings/greeting-writer';
import { MAX_MENTIONS } from '../domain/mentions';
import { MAX_CUSTOM_TEXT_LENGTH } from '../domain/message';

/** De 5 em 5 minutos: 09:00, 09:05… 23:55 (o agendador publica em janelas de 5 minutos). */
const TIME = /^([01]\d|2[0-3]):[0-5][05]$/;
const TIME_MESSAGE = {
  message: 'Informe o horário de 5 em 5 minutos (ex.: 09:00, 09:05, 09:10).',
};
const LENGTHS = Object.keys(GREETING_LENGTHS);
const MAX_PROMPT_LENGTH = 2000;

/**
 * Pessoa marcada com @. Ao salvar, só o `aadObjectId` vale: o nome é lido do cadastro de
 * funcionários (o cliente não escolhe o nome que aparece na menção).
 */
class MentionDto {
  @IsString() @MinLength(1) @MaxLength(64) aadObjectId: string;
  @IsString() @MinLength(1) @MaxLength(150) name: string;
}

/** Estilo da mensagem da IA, pessoas marcadas e imagem: igual em celebrações e anúncios. */
class MessageStyleDto {
  @IsIn(LENGTHS, { message: 'Tamanho da mensagem inválido.' })
  aiLength: GreetingLength;

  /** Tons sorteados a cada mensagem. Vazio: os tons padrão. */
  @IsArray()
  @ArrayMaxSize(MAX_TONES, { message: `No máximo ${MAX_TONES} tons.` })
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(MAX_TONE_LENGTH, { each: true })
  aiTones: string[];

  /** Pedido à IA editado no painel ({Ocasião}, {Tom}…). null/vazio: o pedido automático. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_PROMPT_LENGTH)
  aiPrompt?: string | null;

  /** Ex.: [{ "aadObjectId": "9f1c…", "name": "Diego Manarelli" }] para "{@Diego Manarelli}". */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_MENTIONS, { message: `No máximo ${MAX_MENTIONS} pessoas marcadas.` })
  @ValidateNested({ each: true })
  @Type(() => MentionDto)
  mentions?: MentionDto[];

  /** Nome devolvido por POST /uploads/images ("<org>/<uuid>.png"). null: sem imagem. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  imageFile?: string | null;
}

/**
 * Corpo de POST/PUT /celebrations. Exemplo ("Anos de empresa"):
 * { "emoji": "🏅", "name": "Anos de empresa", "active": true, "rule": "ANNUAL",
 *   "dateField": "hireDate", "minYears": 1, "milestones": [], "offsetDays": 0,
 *   "channelId": null, "time": "09:00", "useAi": true, "aiInstructions": null,
 *   "baseText": "🏆 Hoje {Nome} completa {Anos} de empresa!" }
 */
export class CelebrationTemplateDto extends MessageStyleDto {
  @IsString()
  @MinLength(1, { message: 'Escolha um emoji.' })
  @MaxLength(16)
  emoji: string;

  @IsString()
  @MinLength(1, { message: 'Informe o nome da celebração.' })
  @MaxLength(100)
  name: string;

  @IsBoolean() active: boolean;

  @IsEnum(CelebrationRule, { message: 'Regra inválida.' })
  rule: CelebrationRule;

  @IsString()
  @MinLength(1, { message: 'Escolha o campo de data.' })
  @MaxLength(64)
  dateField: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  minYears: number;

  @IsArray()
  @ArrayMaxSize(30)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(100, { each: true })
  milestones: number[];

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(3650)
  offsetDays: number;

  @IsOptional()
  @IsUUID('4', { message: 'Canal inválido.' })
  channelId?: string | null;

  @Matches(TIME, TIME_MESSAGE) time: string;

  @IsBoolean() useAi: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  aiInstructions?: string | null;

  @IsString()
  @MinLength(1, { message: 'Escreva o texto-base.' })
  @MaxLength(1000)
  baseText: string;
}

/** Corpo de POST/PUT /notices (datas fixas e avisos avulsos). */
export class NoticeDto extends MessageStyleDto {
  @IsString()
  @MinLength(1, { message: 'Escolha um emoji.' })
  @MaxLength(16)
  emoji: string;

  @IsString()
  @MinLength(1, { message: 'Informe o título.' })
  @MaxLength(150)
  title: string;

  @IsBoolean() active: boolean;

  @IsEnum(NoticeRecurrence, { message: 'Recorrência inválida.' })
  recurrence: NoticeRecurrence;

  @IsInt() day: number;
  @IsInt() month: number;
  @IsOptional() @IsInt() year?: number | null;

  @Matches(TIME, TIME_MESSAGE) time: string;

  @IsOptional()
  @IsUUID('4', { message: 'Canal inválido.' })
  channelId?: string | null;

  @IsBoolean() useAi: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  aiInstructions?: string | null;

  @IsString()
  @MinLength(1, { message: 'Escreva o texto.' })
  @MaxLength(1000)
  baseText: string;

  /**
   * Mensagem da IA fixada no anúncio, como o painel mostra (com "@Diego Manarelli").
   * null ou vazio: a IA escreve na hora de publicar. Ignorada com useAi = false.
   */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_CUSTOM_TEXT_LENGTH, {
    message: `A mensagem pode ter no máximo ${MAX_CUSTOM_TEXT_LENGTH} caracteres.`,
  })
  aiText?: string | null;
}

/** Corpo de PUT /notices/:id/ai-text. null ou vazio: limpa (a IA escreve na hora). */
export class NoticeAiTextDto {
  @IsOptional()
  @IsString()
  @MaxLength(MAX_CUSTOM_TEXT_LENGTH, {
    message: `A mensagem pode ter no máximo ${MAX_CUSTOM_TEXT_LENGTH} caracteres.`,
  })
  aiText?: string | null;

  /** Pessoas marcadas no painel ("@ Marcar pessoa"). Só o aadObjectId vale. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_MENTIONS, { message: `No máximo ${MAX_MENTIONS} pessoas marcadas.` })
  @ValidateNested({ each: true })
  @Type(() => MentionDto)
  mentions?: MentionDto[];
}

/**
 * Corpo de POST /celebrations/ai-preview e /notices/ai-preview: o formulário como está
 * (mesmo sem salvar) e os valores de exemplo de uma pessoa.
 * Ex.: { "name": "Aniversário + hobby", "preset": null, "baseText": "Feliz aniversário, {Nome}!",
 *        "aiInstructions": "cite o hobby", "aiLength": "SHORT", "aiTones": [],
 *        "values": { "Nome": "Beatriz Monteiro", "Hobby": "fotografia" }, "years": null }
 */
export class AiPreviewDto extends MessageStyleDto {
  /** Nome da celebração ou título do anúncio. */
  @IsString() @MinLength(1) @MaxLength(150) name: string;
  @IsOptional() @IsString() @MaxLength(32) preset?: string | null;
  @IsString() @MaxLength(1000) baseText: string;
  @IsOptional() @IsString() @MaxLength(500) aiInstructions?: string | null;
  /** Valores dos marcadores. Vêm do cliente: o controller limita tamanho e quantidade. */
  @IsObject() values: Record<string, string>;
  @IsOptional() @IsInt() @Min(0) @Max(200) years?: number | null;
  /** Dia do exemplo ("2026-12-10"): a IA precisa dele para acertar a época do ano. */
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) date?: string | null;
}
