import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  AI_MODEL_IDS,
  MAX_INSTRUCTIONS_LENGTH,
  MAX_TONE_LENGTH,
  MAX_TONES,
} from '../ai-models';
import { GREETING_LENGTHS, type GreetingLength } from '../greeting-writer';

/**
 * Corpo de PATCH /ai-settings. Todos os campos são opcionais: só muda o que vier.
 * Ex.: { "enabled": false } desliga a IA sem mexer no resto.
 */
export class UpdateAiSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsIn(AI_MODEL_IDS, { message: 'Modelo não suportado.' })
  model?: string;

  @IsOptional()
  @IsIn(Object.keys(GREETING_LENGTHS), { message: 'Tamanho inválido.' })
  length?: GreetingLength;

  /** Texto vazio apaga as orientações. */
  @IsOptional()
  @IsString()
  @MaxLength(MAX_INSTRUCTIONS_LENGTH)
  instructions?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1, { message: 'Informe ao menos um tom.' })
  @ArrayMaxSize(MAX_TONES)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(MAX_TONE_LENGTH, { each: true })
  tones?: string[];

  /** Nova chave. Nunca é devolvida pela API depois de salva. */
  @IsOptional()
  @IsString()
  @Matches(/^\S{20,300}$/, { message: 'API key inválida.' })
  apiKey?: string;

  /** true: apaga a chave do painel (volta a valer a do .env, se houver). */
  @IsOptional()
  @IsBoolean()
  removeApiKey?: boolean;
}
