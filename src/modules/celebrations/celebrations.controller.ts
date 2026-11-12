import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { InvalidInputError } from '../../shared/errors/domain-errors';
import { BusinessCalendar } from '../../shared/time/business-calendar.service';
import { AdminOnly } from '../auth/decorators/admin-only.decorator';
import { CurrentOrganizationId } from '../auth/decorators/current-organization-id.decorator';
import { CurrentUserId } from '../auth/decorators/current-user-id.decorator';
import { CelebrationImporter } from './celebration-importer.service';
import { CelebrationAgenda } from './celebration-agenda.service';
import { CelebrationsService } from './celebrations.service';
import { toCelebrationResponse, toUpcomingResponse } from './dto/celebration-response';
import { CelebrationRequestDto } from './dto/celebration-request.dto';
import { ImportCelebrationsDto } from './dto/import-celebrations.dto';

const MAX_UPCOMING_DAYS = 366;

/**
 * API de cadastro de datas — só administradores (`@AdminOnly()`).
 *
 * - `@Param('id')` lê o segmento variável da URL: em `/celebrations/:id`, o `:` declara
 *   a variável, e `@Param('id')` pega o valor dela (ex.: /celebrations/3f2a... → id = "3f2a...").
 * - `@Query('days')` lê a query string: em /celebrations/upcoming?days=7 → days = "7".
 * - `@Body()` converte o JSON do corpo no DTO (validado pelo ValidationPipe global).
 * - `@CurrentOrganizationId()` lê a empresa do TOKEN (claim "org"), nunca da requisição.
 */
@Controller('celebrations')
@AdminOnly()
export class CelebrationsController {
  constructor(
    private readonly celebrations: CelebrationsService,
    private readonly agenda: CelebrationAgenda,
    private readonly calendar: BusinessCalendar,
    private readonly importer: CelebrationImporter,
  ) {}

  @Get()
  async list(@CurrentOrganizationId() organizationId: string) {
    return (await this.celebrations.listAll(organizationId)).map(toCelebrationResponse);
  }

  /** Rota fixa declarada ANTES de `:id`, senão "upcoming" seria lido como um id. */
  @Get('upcoming')
  async upcoming(
    @CurrentOrganizationId() organizationId: string,
    @Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number,
  ) {
    if (days < 0 || days > MAX_UPCOMING_DAYS) {
      throw new InvalidInputError(`"days" deve estar entre 0 e ${MAX_UPCOMING_DAYS}.`);
    }
    const today = this.calendar.today();
    // As duas consultas não dependem uma da outra: Promise.all roda em paralelo.
    const [upcoming, announcedToday] = await Promise.all([
      this.agenda.upcoming(organizationId, today, days),
      this.agenda.announcedOn(organizationId, today),
    ]);
    return upcoming.map((item) => toUpcomingResponse(item, today, announcedToday));
  }

  /** ParseUUIDPipe responde 400 se o id não for um UUID, antes de chegar ao banco. */
  @Get(':id')
  async get(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return toCelebrationResponse(await this.celebrations.getById(organizationId, id));
  }

  @Post()
  async create(
    @CurrentOrganizationId() organizationId: string,
    @Body() dto: CelebrationRequestDto,
  ) {
    return toCelebrationResponse(
      await this.celebrations.create(organizationId, dto.toDetails()),
    );
  }

  /**
   * Planilha: { dryRun: true } só confere; { dryRun: false } grava.
   * X-Microsoft-Token (opcional) permite achar as pessoas pelo e-mail para a @menção.
   */
  @Post('import')
  @HttpCode(200)
  import(
    @CurrentOrganizationId() organizationId: string,
    @CurrentUserId() userId: string,
    @Headers('x-microsoft-token') microsoftToken: string | undefined,
    @Body() dto: ImportCelebrationsDto,
  ) {
    return this.importer.import(
      organizationId,
      userId,
      microsoftToken,
      dto.rows,
      dto.dryRun,
    );
  }

  @Put(':id')
  async update(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CelebrationRequestDto,
  ) {
    return toCelebrationResponse(
      await this.celebrations.update(organizationId, id, dto.toDetails()),
    );
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.celebrations.delete(organizationId, id);
  }
}
