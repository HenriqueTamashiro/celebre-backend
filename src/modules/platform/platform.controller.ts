import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentOrganizationId } from '../auth/decorators/current-organization-id.decorator';
import { CurrentUserId } from '../auth/decorators/current-user-id.decorator';
import { PlatformAdminOnly } from '../auth/decorators/platform-admin-only.decorator';
import {
  CreateOrganizationDto,
  DeleteOrganizationDto,
  UpdateOrganizationDto,
} from './dto/organization.dto';
import { CreatePlatformUserDto, UpdatePlatformUserDto } from './dto/platform-user.dto';
import { PlatformService, type PlatformActor } from './platform.service';

/**
 * Área da plataforma — só admins da plataforma (`@PlatformAdminOnly()`).
 *
 * GET    /platform/organizations                 → empresas, com contagens
 * POST   /platform/organizations                 → nova empresa (+ primeiro admin)
 * GET    /platform/organizations/:id             → empresa + usuários dela
 * PATCH  /platform/organizations/:id             → nome, tenant, status
 * DELETE /platform/organizations/:id             → exclui tudo da empresa ({ confirmName })
 * POST   /platform/organizations/:id/users       → novo usuário nessa empresa
 * GET    /platform/users?organizationId=…        → usuários (de uma ou de todas as empresas)
 * PATCH  /platform/users/:id                     → nome, e-mail, vínculo, ativo, admin da plataforma
 * DELETE /platform/users/:id                     → remove o acesso
 *
 * Em `/platform/organizations/:id`, o ":" declara o segmento variável; `@Param('id')` lê o
 * valor, e o ParseUUIDPipe responde 400 se não for um UUID, antes de chegar ao banco.
 */
@Controller('platform')
@PlatformAdminOnly()
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get('organizations')
  listOrganizations(
    @CurrentUserId() userId: string,
    @CurrentOrganizationId() organizationId: string,
  ) {
    return this.platform.listOrganizations({ userId, organizationId });
  }

  @Post('organizations')
  createOrganization(@Body() dto: CreateOrganizationDto) {
    return this.platform.createOrganization(dto);
  }

  @Get('organizations/:id')
  getOrganization(
    @CurrentUserId() userId: string,
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.platform.getOrganization({ userId, organizationId }, id);
  }

  @Patch('organizations/:id')
  updateOrganization(
    @CurrentUserId() userId: string,
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOrganizationDto,
  ) {
    return this.platform.updateOrganization({ userId, organizationId }, id, dto);
  }

  @Delete('organizations/:id')
  @HttpCode(204)
  async deleteOrganization(
    @CurrentUserId() userId: string,
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeleteOrganizationDto,
  ): Promise<void> {
    await this.platform.deleteOrganization(
      { userId, organizationId },
      id,
      dto.confirmName,
    );
  }

  @Post('organizations/:id/users')
  createUser(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreatePlatformUserDto) {
    return this.platform.createUser(id, dto);
  }

  /** `@Query('organizationId')`: filtro da tela (escolha do admin da plataforma), não segurança. */
  @Get('users')
  listUsers(@Query('organizationId', new ParseUUIDPipe({ optional: true })) id?: string) {
    return this.platform.listUsers(id);
  }

  @Patch('users/:id')
  updateUser(
    @CurrentUserId() userId: string,
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePlatformUserDto,
  ) {
    const actor: PlatformActor = { userId, organizationId };
    return this.platform.updateUser(actor, id, dto);
  }

  @Delete('users/:id')
  @HttpCode(204)
  async deleteUser(
    @CurrentUserId() userId: string,
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.platform.deleteUser({ userId, organizationId }, id);
  }
}
