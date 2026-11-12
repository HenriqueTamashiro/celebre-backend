import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length } from 'class-validator';

/** Corpo de POST /auth/login: { "email": "ana@empresa.com", "password": "********" } */
export class LoginDto {
  /** @Transform roda ANTES do @IsEmail: " ana@empresa.com " vira "ana@empresa.com". */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  email: string;

  @IsString({ message: 'Informe a senha.' })
  @Length(8, 100, { message: 'A senha deve ter entre 8 e 100 caracteres.' })
  password: string;
}
