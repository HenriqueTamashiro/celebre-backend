import { Injectable } from '@nestjs/common';
import { CelebrationRule, type CelebrationTemplate, type Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError, NotFoundError } from '../../shared/errors/domain-errors';
import { dateFieldName } from '../employees/domain/employee-fields';
import { normalizeTones } from '../greetings/ai-settings.service';
import { DEFAULT_GREETING_LENGTH } from '../greetings/greeting-writer';
import { ImageStorage } from '../uploads/image-storage.service';
import { mentionedNames, type Mention } from './domain/mentions';
import { PRESETS } from './domain/presets';
import type { CelebrationTemplateDto } from './dto/celebration-template.dto';

/**
 * Celebrações (modelos): "Aniversário", "Anos de empresa", "Aniversário + hobby"…
 * Cada uma vale para todos os funcionários que têm a data e se encaixam na regra.
 *
 * `organizationId` vem sempre do token (API): a celebração de outra empresa responde
 * "não encontrada", como se não existisse.
 */
@Injectable()
export class CelebrationTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImageStorage,
  ) {}

  /**
   * Cria as celebrações padrão que faltam. `skipDuplicates` + a @@unique(organização, preset):
   * rodar várias vezes não duplica nada, e uma padrão editada pelo admin nunca é sobrescrita.
   */
  async ensureDefaults(organizationId: string): Promise<void> {
    // Roda a cada rodada do agendador: na grande maioria das vezes, já estão todas lá.
    const existing = await this.prisma.celebrationTemplate.count({
      where: { organizationId, preset: { not: null } },
    });
    if (existing >= PRESETS.length) return;

    // As novas começam com o estilo que a empresa tinha na aba de IA (se tinha um).
    const company = await this.prisma.aiSettings.findUnique({
      where: { organizationId },
    });
    const style = {
      aiLength: company?.length ?? DEFAULT_GREETING_LENGTH,
      aiTones: company?.tones ?? [],
      aiInstructions: company?.instructions ?? null,
    };
    await this.prisma.celebrationTemplate.createMany({
      data: PRESETS.map((preset) => ({ ...preset, ...style, organizationId })),
      skipDuplicates: true,
    });
  }

  /** As padrão primeiro, na ordem de PRESETS; depois as personalizadas, da mais antiga à mais nova. */
  async list(organizationId: string): Promise<CelebrationTemplate[]> {
    await this.ensureDefaults(organizationId);
    const templates = await this.prisma.celebrationTemplate.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'asc' },
    });
    const order = (template: CelebrationTemplate) => {
      const index = PRESETS.findIndex((preset) => preset.preset === template.preset);
      return index === -1 ? PRESETS.length : index;
    };
    return templates.sort((a, b) => order(a) - order(b));
  }

  async get(organizationId: string, id: string): Promise<CelebrationTemplate> {
    const template = await this.prisma.celebrationTemplate.findFirst({
      where: { id, organizationId },
    });
    if (!template) throw new NotFoundError('Celebração não encontrada.');
    return template;
  }

  async create(
    organizationId: string,
    dto: CelebrationTemplateDto,
  ): Promise<CelebrationTemplate> {
    const data = await this.validated(organizationId, dto);
    return this.prisma.celebrationTemplate.create({ data: { ...data, organizationId } });
  }

  async update(
    organizationId: string,
    id: string,
    dto: CelebrationTemplateDto,
  ): Promise<CelebrationTemplate> {
    await this.get(organizationId, id);
    const data = await this.validated(organizationId, dto);
    return this.prisma.celebrationTemplate.update({ where: { id }, data });
  }

  async delete(organizationId: string, id: string): Promise<void> {
    const template = await this.get(organizationId, id);
    if (template.preset) {
      throw new InvalidInputError(
        'As celebrações padrão não podem ser excluídas. Para parar de postar, pause-a.',
      );
    }
    await this.prisma.celebrationTemplate.delete({ where: { id } });
  }

  /** Regras que o class-validator não alcança: elas dependem dos dados da empresa. */
  private async validated(
    organizationId: string,
    dto: CelebrationTemplateDto,
  ): Promise<Omit<Prisma.CelebrationTemplateUncheckedCreateInput, 'organizationId'>> {
    const fields = await this.prisma.employeeField.findMany({
      where: { organizationId },
    });
    if (!dateFieldName(dto.dateField, fields)) {
      throw new InvalidInputError(
        'Escolha um campo de data que exista na tabela de funcionários.',
      );
    }
    const channelId = await requireOwnChannel(this.prisma, organizationId, dto.channelId);
    const annual = dto.rule === CelebrationRule.ANNUAL;

    return {
      emoji: dto.emoji.trim(),
      name: dto.name.trim(),
      active: dto.active,
      rule: dto.rule,
      dateField: dto.dateField,
      // Cada regra usa só os próprios parâmetros; os da outra regra voltam ao padrão.
      minYears: annual ? dto.minYears : 0,
      milestones: annual ? [...new Set(dto.milestones)].sort((a, b) => a - b) : [],
      offsetDays: annual ? 0 : dto.offsetDays,
      channelId,
      time: dto.time,
      useAi: dto.useAi,
      aiInstructions: dto.aiInstructions?.trim() || null,
      aiPrompt: dto.aiPrompt?.trim() || null,
      aiLength: dto.aiLength,
      aiTones: normalizeTones(dto.aiTones),
      baseText: dto.baseText.trim(),
      mentions: await resolveMentions(
        this.prisma,
        organizationId,
        dto.baseText,
        dto.mentions,
      ),
      imageFile: await this.images.requireOwn(organizationId, dto.imageFile),
    };
  }
}

/** O canal precisa ser da MESMA empresa. null/undefined: todos os canais. */
export async function requireOwnChannel(
  prisma: PrismaService,
  organizationId: string,
  channelId: string | null | undefined,
): Promise<string | null> {
  if (!channelId) return null;
  const count = await prisma.announcementChannel.count({
    where: { id: channelId, organizationId },
  });
  if (count === 0) throw new InvalidInputError('Canal não encontrado.');
  return channelId;
}

/**
 * Pessoas marcadas: o cliente manda o `aadObjectId`; só vale funcionário DESTA empresa,
 * e o nome vem do cadastro. Quem não aparece mais no texto como "{@Nome}" sai da lista.
 *
 *   texto  "{@Diego Manarelli} já divulgou!"
 *   pedido [{ aadObjectId: "9f1c…" }, { aadObjectId: "a7b2…" }]   (a7b2 foi apagado do texto)
 *   salvo  [{ aadObjectId: "9f1c…", name: "Diego Manarelli" }]
 */
export async function resolveMentions(
  prisma: PrismaService,
  organizationId: string,
  baseText: string,
  requested: { aadObjectId: string }[] | undefined,
  /** Outro texto onde a pessoa pode aparecer como "@Nome" (a mensagem fixada do anúncio). */
  alsoIn = '',
): Promise<Mention[]> {
  if (!requested?.length) return [];
  const ids = [...new Set(requested.map((mention) => mention.aadObjectId))];
  const employees = await prisma.employee.findMany({
    where: { organizationId, aadObjectId: { in: ids } },
    select: { aadObjectId: true, name: true },
  });
  if (employees.length !== ids.length) {
    throw new InvalidInputError(
      'Só dá para marcar funcionários da empresa com conta Microsoft.',
    );
  }
  const names = mentionedNames(baseText);
  return ids
    .map((id) => employees.find((employee) => employee.aadObjectId === id)!)
    .filter(
      (employee) => names.includes(employee.name) || alsoIn.includes(`@${employee.name}`),
    )
    .map((employee) => ({ aadObjectId: employee.aadObjectId!, name: employee.name }));
}
