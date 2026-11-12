import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MicrosoftModule } from '../microsoft/microsoft.module';
import { AdminBootstrap } from './admin-bootstrap.service';
import { AdminsController } from './admins.controller';
import { AdminsService } from './admins.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AdminGuard } from './guards/admin.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PlatformAdminGuard } from './guards/platform-admin.guard';

/**
 * `@Global()` + exports: os guards (e o JwtService que eles usam) ficam disponíveis
 * para `@AdminOnly()` em qualquer módulo.
 */
@Global()
@Module({
  imports: [
    MicrosoftModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '1h', algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController, AdminsController],
  providers: [
    AuthService,
    AdminsService,
    AdminBootstrap,
    JwtAuthGuard,
    AdminGuard,
    PlatformAdminGuard,
  ],
  exports: [JwtModule, JwtAuthGuard, AdminGuard, PlatformAdminGuard],
})
export class AuthModule {}
