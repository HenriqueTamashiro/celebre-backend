import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { InvalidInputError } from '../../shared/errors/domain-errors';

/** O que vai para o banco. Sem CREDENTIALS_ENCRYPTION_KEY, nada disso volta a ser texto. */
export interface SealedSecret {
  value: string;
  iv: string;
  authTag: string;
}

/**
 * Cifra segredos (a API key da IA) antes de irem para o banco.
 *
 * AES-256-GCM: além de esconder o texto, o `authTag` acusa qualquer alteração no valor
 * guardado. A chave de cifra vem do ambiente (CREDENTIALS_ENCRYPTION_KEY), nunca do banco:
 * quem copiar só o banco não consegue ler a API key.
 */
@Injectable()
export class SecretBox {
  private readonly key: Buffer | null;

  constructor(config: ConfigService) {
    const secret = config.get<string>('CREDENTIALS_ENCRYPTION_KEY');
    // sha256 transforma qualquer texto nos 32 bytes que o AES-256 exige.
    this.key = secret ? createHash('sha256').update(secret).digest() : null;
  }

  /** false: o painel não pode guardar API key (só vale a do .env). */
  get available(): boolean {
    return this.key !== null;
  }

  seal(plain: string): SealedSecret {
    const key = this.requireKey();
    const iv = randomBytes(12); // número novo a cada cifra: o mesmo texto nunca gera o mesmo resultado
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const value = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return {
      value: value.toString('base64'),
      iv: iv.toString('base64'),
      authTag: cipher.getAuthTag().toString('base64'),
    };
  }

  /** Lança erro se a chave de cifra mudou ou se o valor foi alterado no banco. */
  open(sealed: SealedSecret): string {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.requireKey(),
      Buffer.from(sealed.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(sealed.authTag, 'base64'));
    return Buffer.concat([
      decipher.update(Buffer.from(sealed.value, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  }

  private requireKey(): Buffer {
    if (!this.key) {
      throw new InvalidInputError(
        'Defina CREDENTIALS_ENCRYPTION_KEY no .env do servidor para salvar a API key pelo painel.',
      );
    }
    return this.key;
  }
}

/** "sk-ant-api03-abc...wxyz" → "sk-a••••wxyz": dá para reconhecer a chave sem revelá-la. */
export function keyHint(apiKey: string): string {
  return `${apiKey.slice(0, 4)}••••${apiKey.slice(-4)}`;
}
