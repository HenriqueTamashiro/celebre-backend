import { Body, Controller, Get, HttpCode, Patch, Post, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { AdminOnly } from '../auth/decorators/admin-only.decorator';
import { CurrentOrganizationId } from '../auth/decorators/current-organization-id.decorator';
import { AiSettingsService } from './ai-settings.service';
import { ClaudeGreetingWriter } from './claude-greeting-writer.service';
import { UpdateAiSettingsDto } from './dto/update-ai-settings.dto';

/**
 * Área de IA do painel. Só admins (o @AdminOnly confere o token e o papel).
 *
 * GET   /ai-settings        → configuração atual (a API key aparece só como dica)
 * PATCH /ai-settings        → muda só os campos enviados no corpo (@Body)
 * POST  /ai-settings/test   → gera uma frase de exemplo com a configuração salva
 */
@Controller('ai-settings')
@AdminOnly()
export class AiSettingsController {
  constructor(
    private readonly settings: AiSettingsService,
    private readonly writer: ClaudeGreetingWriter,
  ) {}

  @Get()
  view(@CurrentOrganizationId() organizationId: string) {
    return this.settings.view(organizationId);
  }

  @Patch()
  update(
    @CurrentOrganizationId() organizationId: string,
    @Body() dto: UpdateAiSettingsDto,
  ) {
    return this.settings.update(organizationId, dto);
  }

  /** Cada teste é uma chamada paga à Anthropic: no máximo 5 por minuto. */
  @Post('test')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  test(@CurrentOrganizationId() organizationId: string) {
    return this.writer.test(organizationId);
  }
}
