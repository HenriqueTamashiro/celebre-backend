import { OrganizationStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

/** " Acme " → "Acme"; "AAAA1111-…" → "aaaa1111-…" (o backend compara o tid em minúsculas). */
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/**
 * POST /platform/organizations
 * {
 *   "name": "Acme",
 *   "tenantId": "aaaa1111-2222-4333-8444-555566667777",   ← ID do locatário da Acme
 *   "adminName": "Joana Marques",                         ← primeiro admin (opcional)
 *   "adminEmail": "joana@acme.com.br",
 *   "adminAadObjectId": "bbbb2222-…"                      ← opcional: sem ele, vira convite
 * }
 */
export class CreateOrganizationDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome da empresa.' })
  @MaxLength(150)
  name: string;

  @Transform(trimLower)
  @IsUUID(undefined, { message: 'O ID do locatário (tenant) deve ser um GUID.' })
  tenantId: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome do primeiro admin.' })
  @MaxLength(100)
  adminName?: string;

  @IsOptional()
  @Transform(trimLower)
  @IsEmail({}, { message: 'E-mail do primeiro admin inválido.' })
  @MaxLength(254)
  adminEmail?: string;

  @IsOptional()
  @Transform(trimLower)
  @IsUUID(undefined, { message: 'O ID do objeto do admin deve ser um GUID.' })
  adminAadObjectId?: string;
}

/** PATCH /platform/organizations/:id — só muda o que vier. */
export class UpdateOrganizationDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome da empresa.' })
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @Transform(trimLower)
  @IsUUID(undefined, { message: 'O ID do locatário (tenant) deve ser um GUID.' })
  tenantId?: string;

  @IsOptional()
  @IsIn(Object.values(OrganizationStatus), { message: 'Status inválido.' })
  status?: OrganizationStatus;
}

/**
 * DELETE /platform/organizations/:id { "confirmName": "Acme" }
 * Apaga a empresa e TUDO dela (datas, canais, usuários). Digitar o nome evita o clique errado.
 */
export class DeleteOrganizationDto {
  @IsString()
  confirmName: string;
}
