import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const trimLower = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/**
 * POST /platform/organizations/:id/users
 * { "name": "Joana Marques", "email": "joana@acme.com.br", "aadObjectId": "bbbb2222-…" }
 *
 * A empresa vem da URL (`:id`), não do corpo. Sem `aadObjectId`, o usuário fica como
 * CONVITE: o primeiro login Microsoft com esse e-mail, no tenant da empresa, faz o vínculo.
 */
export class CreatePlatformUserDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome.' })
  @MaxLength(100)
  name: string;

  @Transform(trimLower)
  @IsEmail({}, { message: 'E-mail inválido.' })
  @MaxLength(254)
  email: string;

  @IsOptional()
  @Transform(trimLower)
  @IsUUID(undefined, { message: 'O ID do objeto deve ser um GUID.' })
  aadObjectId?: string;
}

/**
 * PATCH /platform/users/:id — só muda o que vier.
 * `aadObjectId: ""` desfaz o vínculo com a Microsoft (volta a ser convite).
 */
export class UpdatePlatformUserDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome.' })
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @Transform(trimLower)
  @IsEmail({}, { message: 'E-mail inválido.' })
  @MaxLength(254)
  email?: string;

  /** `ValidateIf`: "" passa direto (desvincular); qualquer outro valor precisa ser GUID. */
  @IsOptional()
  @Transform(trimLower)
  @ValidateIf((_dto, value) => value !== '')
  @IsUUID(undefined, { message: 'O ID do objeto deve ser um GUID.' })
  aadObjectId?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsBoolean()
  platformAdmin?: boolean;
}
