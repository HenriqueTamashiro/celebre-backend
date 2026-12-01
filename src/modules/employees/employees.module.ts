import { Module } from '@nestjs/common';
import { MicrosoftModule } from '../microsoft/microsoft.module';
import { AutomaticDirectorySync } from './automatic-directory-sync.service';
import { EmployeeBackups } from './employee-backups.service';
import { EmployeeDirectorySync } from './employee-directory-sync.service';
import { EmployeeImporter } from './employee-importer.service';
import {
  DirectorySyncController,
  EmployeeBackupsController,
  EmployeeFieldsController,
  EmployeesController,
} from './employees.controller';
import { EmployeesService } from './employees.service';

/** Funcionários: cadastro, colunas extras, planilha, sincronização com a Microsoft e backups. */
@Module({
  imports: [MicrosoftModule],
  controllers: [
    EmployeesController,
    EmployeeFieldsController,
    DirectorySyncController,
    EmployeeBackupsController,
  ],
  providers: [
    EmployeesService,
    EmployeeBackups,
    EmployeeImporter,
    EmployeeDirectorySync,
    AutomaticDirectorySync,
  ],
  exports: [EmployeesService],
})
export class EmployeesModule {}
