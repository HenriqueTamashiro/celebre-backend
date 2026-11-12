import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';

export const MAX_IMPORT_ROWS = 1000;

const TEXT = { message: '$property deve ser um texto.' };

/**
 * Uma linha da planilha, já lida pelo painel. Os campos são opcionais de propósito:
 * uma linha com problema vira um erro NAQUELA linha (com o número dela), em vez de
 * recusar a planilha inteira com uma mensagem genérica.
 */
export class ImportRowDto {
  /** Número da linha no Excel, para as mensagens. Ex.: 2 (a 1 é o cabeçalho). */
  @IsInt({ message: 'line deve ser um número inteiro.' })
  line: number;

  /** "BIRTHDAY", "WORK_ANNIVERSARY", "CUSTOM" ou o texto como estava na planilha. */
  @IsOptional() @IsString(TEXT) type?: string;
  @IsOptional() @IsString(TEXT) title?: string;
  @IsOptional() @IsString(TEXT) personName?: string;
  /** Usado para achar a pessoa na Microsoft e @mencioná-la. */
  @IsOptional() @IsString(TEXT) email?: string;
  @IsOptional() @IsInt({ message: 'day deve ser um número inteiro.' }) day?: number;
  @IsOptional() @IsInt({ message: 'month deve ser um número inteiro.' }) month?: number;
  @IsOptional() @IsInt({ message: 'year deve ser um número inteiro.' }) year?: number;
  @IsOptional() @IsString(TEXT) message?: string;
}

/**
 * Corpo de POST /celebrations/import:
 * { "dryRun": true, "rows": [{ "line": 2, "type": "BIRTHDAY", "personName": "Maria", "day": 15, "month": 3 }] }
 *
 * `@ValidateNested` + `@Type`: valida cada objeto de `rows` como ImportRowDto
 * (e o `whitelist` global também descarta campos extras dentro deles).
 */
export class ImportCelebrationsDto {
  /** true: só confere e mostra o que aconteceria, sem gravar. */
  @IsBoolean({ message: 'dryRun deve ser true ou false.' })
  dryRun: boolean;

  @IsArray({ message: 'rows deve ser uma lista.' })
  @ArrayMinSize(1, { message: 'A planilha não tem linhas para importar.' })
  @ArrayMaxSize(MAX_IMPORT_ROWS, {
    message: `Importe no máximo ${MAX_IMPORT_ROWS} linhas por vez.`,
  })
  @ValidateNested({ each: true })
  @Type(() => ImportRowDto)
  rows: ImportRowDto[];
}
