import { Controller, DefaultValuePipe, Get, Headers, Query } from '@nestjs/common';
import { AdminOnly } from '../auth/decorators/admin-only.decorator';
import { CurrentUserId } from '../auth/decorators/current-user-id.decorator';
import { MicrosoftDirectory } from './microsoft-directory.service';

/**
 * GET /directory/people                      → todas as pessoas da organização (até 999)
 * GET /directory/users?search=maria
 * Authorization: Bearer <JWT do Celebre>     → quem é o admin (dado confiável)
 * X-Microsoft-Token: <token da Microsoft>    → usado para consultar o Graph em nome dele
 *
 * `@Headers('x-microsoft-token')` lê o cabeçalho; `@Query('search')` lê a query string.
 */
@Controller('directory')
@AdminOnly()
export class DirectoryController {
  constructor(private readonly directory: MicrosoftDirectory) {}

  @Get('people')
  people(
    @CurrentUserId() userId: string,
    @Headers('x-microsoft-token') microsoftToken: string | undefined,
  ) {
    return this.directory.listPeople(userId, microsoftToken);
  }

  @Get('users')
  search(
    @CurrentUserId() userId: string,
    @Headers('x-microsoft-token') microsoftToken: string | undefined,
    @Query('search', new DefaultValuePipe('')) search: string,
  ) {
    return this.directory.search(userId, microsoftToken, String(search));
  }
}
