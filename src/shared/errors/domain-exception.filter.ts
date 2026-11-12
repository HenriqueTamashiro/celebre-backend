import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus } from '@nestjs/common';
import type { Response } from 'express';
import { DomainError } from './domain-errors';

const STATUS_BY_KIND: Record<DomainError['kind'], HttpStatus> = {
  'invalid-input': HttpStatus.BAD_REQUEST,
  'not-found': HttpStatus.NOT_FOUND,
  'invalid-credentials': HttpStatus.UNAUTHORIZED,
};

const REASON_BY_STATUS: Partial<Record<HttpStatus, string>> = {
  [HttpStatus.BAD_REQUEST]: 'Bad Request',
  [HttpStatus.NOT_FOUND]: 'Not Found',
  [HttpStatus.UNAUTHORIZED]: 'Unauthorized',
};

/**
 * Único lugar que traduz DomainError em resposta HTTP. Mantém o mesmo formato
 * de erro padrão do Nest: { statusCode, message, error }.
 *
 * `@Catch(DomainError)` = este filtro só recebe erros dessa família; o resto
 * (ex.: BadRequestException do ValidationPipe) segue o tratamento normal do Nest.
 */
@Catch(DomainError)
export class DomainExceptionFilter implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost): void {
    const status = STATUS_BY_KIND[error.kind];
    host.switchToHttp().getResponse<Response>().status(status).json({
      statusCode: status,
      message: error.message,
      error: REASON_BY_STATUS[status],
    });
  }
}
