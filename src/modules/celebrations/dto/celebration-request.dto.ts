import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { CelebrationDate } from '../domain/celebration-date';
import {
  createCelebrationDetails,
  type CelebrationDetails,
} from '../domain/celebration-details';
import { CelebrationType } from '../domain/celebration-type';

const TEXT = { message: '$property deve ser um texto.' };

/**
 * Corpo de POST/PUT /celebrations. Exemplo:
 * { "type": "WORK_ANNIVERSARY", "personName": "João Souza", "day": 10, "month": 2, "year": 2020 }
 *
 * Os decorators validam o FORMATO (o ValidationPipe responde 400 sozinho);
 * as regras por tipo ficam em createCelebrationDetails.
 * Nas mensagens, `$property` é trocado pelo nome do campo e `$constraint1` pelo limite.
 */
export class CelebrationRequestDto {
  @IsEnum(CelebrationType, {
    message: 'type deve ser BIRTHDAY, WORK_ANNIVERSARY ou CUSTOM.',
  })
  type: CelebrationType;

  @IsOptional()
  @IsString(TEXT)
  title?: string;

  @IsOptional()
  @IsString(TEXT)
  personName?: string;

  @IsOptional()
  @IsString(TEXT)
  personAadObjectId?: string;

  @IsInt({ message: 'day deve ser um número inteiro.' })
  @Min(1, { message: 'day deve ser no mínimo $constraint1.' })
  @Max(31, { message: 'day deve ser no máximo $constraint1.' })
  day: number;

  @IsInt({ message: 'month deve ser um número inteiro.' })
  @Min(1, { message: 'month deve ser no mínimo $constraint1.' })
  @Max(12, { message: 'month deve ser no máximo $constraint1.' })
  month: number;

  @IsOptional()
  @IsInt({ message: 'year deve ser um número inteiro.' })
  year?: number;

  @IsOptional()
  @IsString(TEXT)
  message?: string;

  /** Frase principal. "" = voltar ao automático; ausente = manter a atual. */
  @IsOptional()
  @IsString(TEXT)
  headline?: string;

  toDetails(): CelebrationDetails {
    return createCelebrationDetails({
      type: this.type,
      title: this.title,
      personName: this.personName,
      personAadObjectId: this.personAadObjectId,
      date: CelebrationDate.of(this.day, this.month, this.year ?? null),
      message: this.message,
      headline: this.headline,
    });
  }
}
