import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/** Uma única instância do PrismaService (um pool de conexões) para a aplicação toda. */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
