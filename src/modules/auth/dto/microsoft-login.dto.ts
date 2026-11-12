import { IsString, MaxLength, MinLength } from 'class-validator';

/** Corpo de POST /auth/microsoft: { "accessToken": "eyJ0eXAi..." } */
export class MicrosoftLoginDto {
  @IsString({ message: 'Informe o token da Microsoft.' })
  @MinLength(1, { message: 'Informe o token da Microsoft.' })
  @MaxLength(16_000, { message: 'Token da Microsoft inválido.' })
  accessToken: string;
}
