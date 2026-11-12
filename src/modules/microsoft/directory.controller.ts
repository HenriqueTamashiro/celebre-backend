import { Controller, DefaultValuePipe, Get, Headers, Query } from '@nestjs/common';
import { AdminOnly } from '../auth/decorators/admin-only.decorator';
import { CurrentUserId } from '../auth/decorators/current-user-id.decorator';
import { MicrosoftDirectory } from './microsoft-directory.service';

/**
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

  @Get('users')
  search(
    @CurrentUserId() userId: string,
    @Headers('x-microsoft-token') microsoftToken: string | undefined,
    @Query('search', new DefaultValuePipe('')) search: string,
  ) {
    return this.directory.search(userId, microsoftToken, String(search));
  }
}
