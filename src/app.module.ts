import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './config/env.validation';
import { AnnouncementsModule } from './modules/announcements/announcements.module';
import { AuthModule } from './modules/auth/auth.module';
import { BotModule } from './modules/bot/bot.module';
import { CelebrationsModule } from './modules/celebrations/celebrations.module';
import { ChannelsModule } from './modules/channels/channels.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { PlatformModule } from './modules/platform/platform.module';
import { TeamsModule } from './modules/teams/teams.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { PrismaModule } from './prisma/prisma.module';
import { HomeController } from './shared/home.controller';
import { SharedModule } from './shared/shared.module';

/**
 * Raiz da aplicação. Direção das dependências entre módulos:
 *
 *   bot ──► celebrations (agenda), channels, announcements ──► teams (infra, não conhece ninguém)
 *   employees ──► microsoft (sincronização com o Entra ID)
 */
@Module({
  imports: [
    // validate: roda validateEnv() ao subir — configuração errada falha na hora.
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ScheduleModule.forRoot(),
    // Limite padrão (só vale onde houver ThrottlerGuard — hoje, o login).
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 5 }] }),
    SharedModule,
    PrismaModule,
    UploadsModule,
    OrganizationsModule,
    PlatformModule,
    TeamsModule,
    AuthModule,
    EmployeesModule,
    CelebrationsModule,
    ChannelsModule,
    AnnouncementsModule,
    BotModule,
  ],
  controllers: [HomeController],
})
export class AppModule {}
