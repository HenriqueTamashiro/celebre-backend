import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AdminOnly } from '../auth/decorators/admin-only.decorator';
import { CurrentOrganizationId } from '../auth/decorators/current-organization-id.decorator';
import { CelebrationTemplatesService } from './celebration-templates.service';
import {
  AiPreviewDto,
  CelebrationTemplateDto,
  NoticeAiTextDto,
  NoticeDto,
} from './dto/celebration-template.dto';
import { MessagePreviewService } from './message-preview.service';
import { NoticesService } from './notices.service';

/** Cada exemplo da IA é uma chamada paga ao provedor de IA: no máximo 10 por minuto. */
const PREVIEW_LIMIT = { default: { limit: 10, ttl: 60_000 } };

/**
 * Celebrações (modelos) — só administradores.
 *
 *   GET    /celebrations        → padrão + personalizadas (cria as padrão que faltarem)
 *   POST   /celebrations        → nova personalizada
 *   PUT    /celebrations/:id    → editar (inclusive as padrão)
 *   DELETE /celebrations/:id    → excluir (só as personalizadas)
 *   POST   /celebrations/ai-preview → mensagem de exemplo da IA com o estilo do formulário
 *
 * `@CurrentOrganizationId()` lê a empresa do TOKEN (claim "org"), nunca da requisição.
 */
@Controller('celebrations')
@AdminOnly()
export class CelebrationsController {
  constructor(
    private readonly templates: CelebrationTemplatesService,
    private readonly preview: MessagePreviewService,
  ) {}

  @Get()
  list(@CurrentOrganizationId() organizationId: string) {
    return this.templates.list(organizationId);
  }

  @Post('ai-preview')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle(PREVIEW_LIMIT)
  aiPreview(@CurrentOrganizationId() organizationId: string, @Body() dto: AiPreviewDto) {
    return this.preview.celebration(organizationId, dto);
  }

  /** O que a IA receberia com o formulário atual. Não chama a IA: sem custo, sem limite. */
  @Post('ai-prompt')
  @HttpCode(200)
  aiPrompt(@CurrentOrganizationId() organizationId: string, @Body() dto: AiPreviewDto) {
    return this.preview.celebrationPrompt(organizationId, dto);
  }

  @Get(':id')
  get(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.templates.get(organizationId, id);
  }

  @Post()
  create(
    @CurrentOrganizationId() organizationId: string,
    @Body() dto: CelebrationTemplateDto,
  ) {
    return this.templates.create(organizationId, dto);
  }

  @Put(':id')
  update(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CelebrationTemplateDto,
  ) {
    return this.templates.update(organizationId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.templates.delete(organizationId, id);
  }
}

/** Anúncios (datas fixas e avisos avulsos): GET/POST /notices, PUT/DELETE /notices/:id. */
@Controller('notices')
@AdminOnly()
export class NoticesController {
  constructor(
    private readonly notices: NoticesService,
    private readonly preview: MessagePreviewService,
  ) {}

  @Get()
  list(@CurrentOrganizationId() organizationId: string) {
    return this.notices.list(organizationId);
  }

  @Post('ai-preview')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle(PREVIEW_LIMIT)
  aiPreview(@CurrentOrganizationId() organizationId: string, @Body() dto: AiPreviewDto) {
    return this.preview.notice(organizationId, dto);
  }

  @Post('ai-prompt')
  @HttpCode(200)
  aiPrompt(@CurrentOrganizationId() organizationId: string, @Body() dto: AiPreviewDto) {
    return this.preview.noticePrompt(organizationId, dto);
  }

  @Post()
  create(@CurrentOrganizationId() organizationId: string, @Body() dto: NoticeDto) {
    return this.notices.create(organizationId, dto);
  }

  @Put(':id')
  update(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: NoticeDto,
  ) {
    return this.notices.update(organizationId, id, dto);
  }

  /**
   * Fixa (ou limpa) só a mensagem da IA do anúncio, na hora em que ela é gerada no painel,
   * sem depender do botão Salvar. Ex.: { "aiText": "Hoje é o lançamento! @Victor Costa…" }
   */
  @Put(':id/ai-text')
  updateAiText(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: NoticeAiTextDto,
  ) {
    return this.notices.updateAiText(
      organizationId,
      id,
      dto.aiText ?? null,
      dto.mentions,
    );
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(
    @CurrentOrganizationId() organizationId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.notices.delete(organizationId, id);
  }
}
