import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DomainExceptionFilter } from './shared/errors/domain-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Permite que o painel React (outra origem, ex.: localhost:5173) chame a API.
  app.enableCors({ origin: true });

  /**
   * - whitelist: remove do corpo campos que o DTO não declara (o cliente não injeta extras);
   * - transform: converte o JSON numa instância do DTO (por isso `dto.toDetails()` existe).
   */
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalFilters(new DomainExceptionFilter());
  app.enableShutdownHooks();

  const port = Number(app.get(ConfigService).getOrThrow<string>('PORT'));
  await app.listen(port);
  new Logger('Bootstrap').log(`Celebre rodando na porta ${port}`);
}

void bootstrap();
