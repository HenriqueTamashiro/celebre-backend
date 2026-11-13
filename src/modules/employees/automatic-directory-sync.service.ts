import { HttpException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { OrganizationStatus } from '@prisma/client';
import { CronJob } from 'cron';
import { PrismaService } from '../../prisma/prisma.service';
import { DomainError } from '../../shared/errors/domain-errors';
import { EmployeeDirectorySync } from './employee-directory-sync.service';

const MAX_ERROR_LENGTH = 500;

/** O que o painel mostra na tela de sincronização. */
export interface DirectorySyncStatus {
  /** A empresa ligou a sincronização automática. */
  enabled: boolean;
  /** O servidor tem as credenciais do app e a empresa tem tenant: a automática pode rodar. */
  available: boolean;
  /** Última rodada automática (ISO), com ou sem erro. */
  syncedAt: string | null;
  /** null: a última rodada deu certo. */
  error: string | null;
}

/**
 * Sincronização AUTOMÁTICA com a Microsoft: todo dia (CELEBRE_DIRECTORY_SYNC_CRON, por
 * padrão 8h30, antes dos anúncios das 9h), para cada empresa ACTIVE que ligou a opção:
 *
 *   token do próprio app no tenant da empresa → pessoas e datas → cria quem falta e
 *   completa os campos vazios de quem já está na tabela de funcionários
 *
 * Não depende de ninguém logado. Por isso exige a permissão de APLICATIVO User.Read.All
 * consentida pelo admin de TI da empresa (ver docs/sincronizacao-microsoft.md).
 */
@Injectable()
export class AutomaticDirectorySync implements OnModuleInit {
  private readonly logger = new Logger(AutomaticDirectorySync.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sync: EmployeeDirectorySync,
    private readonly config: ConfigService,
    private readonly scheduler: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    if (!this.credentialsConfigured()) {
      this.logger.log(
        'Sincronização automática desligada: falta AZURE_AD_CLIENT_ID/SECRET.',
      );
      return;
    }
    const job = CronJob.from({
      cronTime: this.config.getOrThrow<string>('CELEBRE_DIRECTORY_SYNC_CRON'),
      timeZone: this.config.getOrThrow<string>('CELEBRE_TIME_ZONE'),
      onTick: () => void this.syncAllOnSchedule(),
    });
    this.scheduler.addCronJob('directory-sync', job);
    job.start();
  }

  async status(organizationId: string): Promise<DirectorySyncStatus> {
    const organization = await this.prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
    });
    return {
      enabled: organization.directorySyncEnabled,
      available: this.credentialsConfigured() && Boolean(organization.tenantId),
      syncedAt: organization.directorySyncedAt?.toISOString() ?? null,
      error: organization.directorySyncError,
    };
  }

  async setEnabled(
    organizationId: string,
    enabled: boolean,
  ): Promise<DirectorySyncStatus> {
    await this.prisma.organization.update({
      where: { id: organizationId },
      data: { directorySyncEnabled: enabled },
    });
    return this.status(organizationId);
  }

  private async syncAllOnSchedule(): Promise<void> {
    try {
      await this.syncAll();
    } catch (error) {
      this.logger.error(`Rodada de sincronização falhou: ${String(error)}`);
    }
  }

  /** Uma empresa com erro (ex.: sem consentimento) não impede as outras. */
  async syncAll(): Promise<void> {
    const organizations = await this.prisma.organization.findMany({
      where: {
        status: OrganizationStatus.ACTIVE,
        directorySyncEnabled: true,
        tenantId: { not: null },
      },
    });

    for (const organization of organizations) {
      let error: string | null = null;
      try {
        const result = await this.sync.syncTenant(
          organization.id,
          organization.tenantId!,
        );
        if (result.created + result.updated > 0) {
          this.logger.log(
            `${organization.name}: ${result.created} funcionário(s) novo(s), ${result.updated} completado(s).`,
          );
        }
      } catch (caught) {
        // Mensagens de domínio e HTTP são feitas para o admin ler; o resto fica só no log.
        error =
          caught instanceof DomainError || caught instanceof HttpException
            ? caught.message.slice(0, MAX_ERROR_LENGTH)
            : 'Erro inesperado. Veja o log do servidor.';
        this.logger.warn(
          `Sincronização de ${organization.name} falhou: ${String(caught)}`,
        );
      }
      await this.prisma.organization.update({
        where: { id: organization.id },
        data: { directorySyncedAt: new Date(), directorySyncError: error },
      });
    }
  }

  private credentialsConfigured(): boolean {
    return Boolean(
      this.config.get<string>('AZURE_AD_CLIENT_ID') &&
      this.config.get<string>('AZURE_AD_CLIENT_SECRET'),
    );
  }
}
