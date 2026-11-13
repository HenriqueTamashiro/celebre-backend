import { Module } from '@nestjs/common';
import { MicrosoftModule } from '../microsoft/microsoft.module';
import { AutomaticDirectorySync } from './automatic-directory-sync.service';
import { EmployeeDirectorySync } from './employee-directory-sync.service';
import { EmployeeImporter } from './employee-importer.service';
import {
  DirectorySyncController,
  EmployeeFieldsController,
  EmployeesController,
} from './employees.controller';
import { EmployeesService } from './employees.service';

/** Funcionários: cadastro, colunas extras, planilha e sincronização com a Microsoft. */
@Module({
  imports: [MicrosoftModule],
  controllers: [EmployeesController, EmployeeFieldsController, DirectorySyncController],
  providers: [
    EmployeesService,
    EmployeeImporter,
    EmployeeDirectorySync,
    AutomaticDirectorySync,
  ],
  exports: [EmployeesService],
})
export class EmployeesModule {}
