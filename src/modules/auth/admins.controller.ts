import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { AdminsService } from './admins.service';
import { AdminOnly } from './decorators/admin-only.decorator';
import { CurrentUserId } from './decorators/current-user-id.decorator';
import { AddAdminDto } from './dto/add-admin.dto';

/**
 * GET    /admins                                  → lista
 * POST   /admins { "aadObjectId": "6f1e..." }     → dá acesso (precisa de X-Microsoft-Token)
 * DELETE /admins/:id                              → remove (o ":" declara o segmento variável)
 */
@Controller('admins')
@AdminOnly()
export class AdminsController {
  constructor(private readonly admins: AdminsService) {}

  @Get()
  list() {
    return this.admins.listAll();
  }

  @Post()
  add(
    @CurrentUserId() userId: string,
    @Headers('x-microsoft-token') microsoftToken: string | undefined,
    @Body() dto: AddAdminDto,
  ) {
    return this.admins.add(userId, microsoftToken, dto.aadObjectId);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUserId() userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.admins.remove(userId, id);
  }
}
