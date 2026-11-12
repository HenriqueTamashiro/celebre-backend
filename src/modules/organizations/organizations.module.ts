import { Global, Module } from '@nestjs/common';
import { OrganizationBootstrap } from './organization-bootstrap.service';
import { OrganizationsService } from './organizations.service';

/** Global: quase todo módulo precisa saber de qual empresa é o dado. */
@Global()
@Module({
  providers: [OrganizationsService, OrganizationBootstrap],
  exports: [OrganizationsService],
})
export class OrganizationsModule {}
