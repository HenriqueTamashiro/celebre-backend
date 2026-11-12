/**
 * Erros de negócio. Os services lançam estes erros SEM saber nada de HTTP;
 * quem traduz para status HTTP é o DomainExceptionFilter. Assim o bot (que não
 * fala HTTP com o usuário) reaproveita as mesmas regras.
 */
export abstract class DomainError extends Error {
  abstract readonly kind: 'invalid-input' | 'not-found' | 'invalid-credentials';

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

/** Dado com formato válido, mas que viola uma regra (ex.: 31/04). → HTTP 400 */
export class InvalidInputError extends DomainError {
  readonly kind = 'invalid-input' as const;
}

/** O recurso não existe. → HTTP 404 */
export class NotFoundError extends DomainError {
  readonly kind = 'not-found' as const;
}

/** Login recusado ou usuário do token inexistente. → HTTP 401 */
export class InvalidCredentialsError extends DomainError {
  readonly kind = 'invalid-credentials' as const;
}
