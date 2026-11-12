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
import { CurrentOrganizationId } from './decorators/current-organization-id.decorator';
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
  list(@CurrentOrganizationId() organizationId: string) {
    return this.admins.listAll(organizationId);
  }

  @Post()
  add(
    @CurrentOrganizationId() organizationId: string,
    @CurrentUserId() userId: string,
    @Headers('x-microsoft-token') microsoftToken: string | undefined,
    @Body() dto: AddAdminDto,
  ) {
    return this.admins.add(organizationId, userId, microsoftToken, dto.aadObjectId);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentOrganizationId() organizationId: string,
    @CurrentUserId() userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.admins.remove(organizationId, userId, id);
  }
}
