import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { EmployeeFieldType } from '@prisma/client';

const TEXT = { message: '$property deve ser um texto.' };

/**
 * POST /employees (name obrigatório) e PATCH /employees/:id (só o que mudou).
 * Datas no formato do banco: "1990-03-15", ou "--03-15" quando o ano não é conhecido.
 * Texto vazio ("") apaga o valor.
 *
 * Ex.: { "name": "Beatriz Monteiro", "birthDate": "1993-11-17", "hireDate": "2021-05-10",
 *        "jobTitle": "Especialista Microsoft 365", "customFields": { "<id do Hobby>": "fotografia" } }
 */
export class EmployeeDto {
  @IsOptional() @IsString(TEXT) @MaxLength(150) name?: string;
  @IsOptional() @IsString(TEXT) @MaxLength(254) email?: string;
  /** Pessoa escolhida na lista da Microsoft: permite a @menção. */
  @IsOptional() @IsString(TEXT) @MaxLength(64) aadObjectId?: string;
  @IsOptional() @IsString(TEXT) @MaxLength(150) jobTitle?: string;
  @IsOptional() @IsString(TEXT) @MaxLength(10) birthDate?: string;
  @IsOptional() @IsString(TEXT) @MaxLength(10) hireDate?: string;
  /** { "<id do campo>": "valor" }. Só os campos enviados mudam. */
  @IsOptional() @IsObject() customFields?: Record<string, string>;
}

export class EmployeeFieldDto {
  @IsString(TEXT)
  @MinLength(1, { message: 'Informe o nome do campo.' })
  @MaxLength(60)
  name: string;

  @IsEnum(EmployeeFieldType, { message: 'Tipo deve ser TEXT ou DATE.' })
  type: EmployeeFieldType;
}

export class RenameEmployeeFieldDto {
  @IsString(TEXT)
  @MinLength(1, { message: 'Informe o nome do campo.' })
  @MaxLength(60)
  name: string;
}

export const MAX_IMPORT_ROWS = 1000;

/** Uma linha da planilha, já lida pelo painel. As datas vêm como digitadas: "15/03/1990" ou "15/03". */
export class ImportEmployeeRowDto {
  @IsInt({ message: 'line deve ser um número inteiro.' }) line: number;
  @IsOptional() @IsString(TEXT) name?: string;
  @IsOptional() @IsString(TEXT) email?: string;
  @IsOptional() @IsString(TEXT) birthDate?: string;
  @IsOptional() @IsString(TEXT) hireDate?: string;
  @IsOptional() @IsString(TEXT) jobTitle?: string;
}

/** POST /employees/import: { "dryRun": true, "rows": [...] } */
export class ImportEmployeesDto {
  @IsBoolean({ message: 'dryRun deve ser true ou false.' }) dryRun: boolean;

  @IsArray({ message: 'rows deve ser uma lista.' })
  @ArrayMinSize(1, { message: 'A planilha não tem linhas para importar.' })
  @ArrayMaxSize(MAX_IMPORT_ROWS, {
    message: `Importe no máximo ${MAX_IMPORT_ROWS} linhas por vez.`,
  })
  @ValidateNested({ each: true })
  @Type(() => ImportEmployeeRowDto)
  rows: ImportEmployeeRowDto[];
}

/** { "dryRun": true } só mostra o que mudaria; false grava. */
export class RunDirectorySyncDto {
  @IsBoolean({ message: 'dryRun deve ser true ou false.' }) dryRun: boolean;
}

/** { "enabled": true } liga a sincronização automática diária da empresa. */
export class DirectorySyncSettingsDto {
  @IsBoolean({ message: 'enabled deve ser true ou false.' }) enabled: boolean;
}
