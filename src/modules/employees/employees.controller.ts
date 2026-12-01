import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { AdminOnly } from '../auth/decorators/admin-only.decorator';
import { CurrentOrganizationId } from '../auth/decorators/current-organization-id.decorator';
import { CurrentUserId } from '../auth/decorators/current-user-id.decorator';
import { AutomaticDirectorySync } from './automatic-directory-sync.service';
import {
  DirectorySyncSettingsDto,
  EmployeeDto,
  EmployeeFieldDto,
  ImportEmployeesDto,
  RenameEmployeeFieldDto,
  RunDirectorySyncDto,
} from './dto/employee.dto';
import { BackupReason, EmployeeBackups } from './employee-backups.service';
import { EmployeeDirectorySync } from './employee-directory-sync.service';
import { EmployeeImporter } from './employee-importer.service';
import { EmployeesService } from './employees.service';

/**
 * Funcionários — só administradores.
 *
 *   GET    /employees            → { fields, employees } (a tabela inteira)
 *   POST   /employees            → novo funcionário
 *   PATCH  /employees/:id        → muda só os campos enviados (edição na própria tabela)
 *   DELETE /employees/:id
 *   POST   /employees/import     → planilha ({ dryRun, rows })
 */
@Controller('employees')
@AdminOnly()
export class EmployeesController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly importer: EmployeeImporter,
  ) {}

  @Get()
  table(@CurrentOrganizationId() organizationId: string) {
    return this.employees.table(organizationId);
  }

  @Post()
  create(@CurrentOrganizationId() organizationId: string, @Body() dto: EmployeeDto) {
    return this.employees.create(organizationId, dto);
  }

  /** Rota fixa declarada ANTES de `:id`. */
  @Post('import')
  @HttpCode(200)
  import(
    @CurrentOrganizationId() organizationId: string,
    @CurrentUserId() userId: string,
    @Headers('x-microsoft-token') microsoftToken: string | undefined,
    @Body() dto: ImportEmployeesDto,
  ) {
    return this.importer.import(
      organizationId,
      userId,
      microsoftToken,
      dto.rows,
      dto.dryRun,
    );
  }

  @Patch(':id')
  update(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EmployeeDto,
  ) {
    return this.employees.update(organizationId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.employees.delete(organizationId, id);
  }
}

/** Colunas extras: POST /employee-fields, PATCH /employee-fields/:id (renomear), DELETE. */
@Controller('employee-fields')
@AdminOnly()
export class EmployeeFieldsController {
  constructor(private readonly employees: EmployeesService) {}

  @Post()
  create(@CurrentOrganizationId() organizationId: string, @Body() dto: EmployeeFieldDto) {
    return this.employees.createField(organizationId, dto);
  }

  @Patch(':id')
  rename(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RenameEmployeeFieldDto,
  ) {
    return this.employees.renameField(organizationId, id, dto.name);
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.employees.deleteField(organizationId, id);
  }
}

/**
 * Funcionários vindos do Microsoft Entra ID:
 *
 *   GET  /directory-sync        → a automática está ligada? quando rodou? deu erro?
 *   PUT  /directory-sync        → { enabled } liga/desliga a automática
 *   POST /directory-sync/run    → { dryRun } agora, com o login Microsoft do admin
 */
@Controller('directory-sync')
@AdminOnly()
export class DirectorySyncController {
  constructor(
    private readonly sync: EmployeeDirectorySync,
    private readonly automatic: AutomaticDirectorySync,
  ) {}

  @Get()
  status(@CurrentOrganizationId() organizationId: string) {
    return this.automatic.status(organizationId);
  }

  @Put()
  update(
    @CurrentOrganizationId() organizationId: string,
    @Body() dto: DirectorySyncSettingsDto,
  ) {
    return this.automatic.setEnabled(organizationId, dto.enabled);
  }

  @Post('run')
  @HttpCode(200)
  run(
    @CurrentOrganizationId() organizationId: string,
    @CurrentUserId() userId: string,
    @Headers('x-microsoft-token') microsoftToken: string | undefined,
    @Body() dto: RunDirectorySyncDto,
  ) {
    return this.sync.syncWithUser(organizationId, userId, microsoftToken, dto.dryRun);
  }
}

/**
 * Backups da tabela de funcionários:
 *
 *   GET  /employee-backups              → os últimos 20, do mais novo ao mais velho
 *   POST /employee-backups              → "Criar backup agora"
 *   POST /employee-backups/:id/restore  → volta a tabela ao que era (e guarda a atual antes)
 */
@Controller('employee-backups')
@AdminOnly()
export class EmployeeBackupsController {
  constructor(private readonly backups: EmployeeBackups) {}

  @Get()
  list(@CurrentOrganizationId() organizationId: string) {
    return this.backups.list(organizationId);
  }

  @Post()
  create(@CurrentOrganizationId() organizationId: string) {
    return this.backups.create(organizationId, BackupReason.MANUAL);
  }

  @Post(':id/restore')
  @HttpCode(200)
  restore(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.backups.restore(organizationId, id);
  }
}
