import { Injectable } from '@nestjs/common';
import { NoticeRecurrence, type Notice } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { InvalidInputError, NotFoundError } from '../../shared/errors/domain-errors';
import { normalizeTones } from '../greetings/ai-settings.service';
import { ImageStorage } from '../uploads/image-storage.service';
import { requireOwnChannel, resolveMentions } from './celebration-templates.service';
import { CelebrationDate } from './domain/celebration-date';
import { mentionsOf } from './domain/mentions';
import { customTextToMarkers } from './domain/message';
import type { NoticeDto } from './dto/celebration-template.dto';

/**
 * Anúncios: datas fixas que se repetem todo ano (Dia da Consciência Negra) e avisos de
 * um dia só (confraternização em 19/12/2026). Não dependem de funcionário.
 */
@Injectable()
export class NoticesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly images: ImageStorage,
  ) {}

  /** Na ordem do calendário: janeiro → dezembro. */
  list(organizationId: string): Promise<Notice[]> {
    return this.prisma.notice.findMany({
      where: { organizationId },
      orderBy: [{ month: 'asc' }, { day: 'asc' }, { time: 'asc' }],
    });
  }

  async get(organizationId: string, id: string): Promise<Notice> {
    const notice = await this.prisma.notice.findFirst({ where: { id, organizationId } });
    if (!notice) throw new NotFoundError('Anúncio não encontrado.');
    return notice;
  }

  async create(organizationId: string, dto: NoticeDto): Promise<Notice> {
    const data = await this.validated(organizationId, dto);
    return this.prisma.notice.create({ data: { ...data, organizationId } });
  }

  async update(organizationId: string, id: string, dto: NoticeDto): Promise<Notice> {
    await this.get(organizationId, id);
    const data = await this.validated(organizationId, dto);
    return this.prisma.notice.update({ where: { id }, data });
  }

  /**
   * Só a mensagem da IA fixada; os nomes marcados voltam a ser {marcado1}…
   * `requested`: pessoas marcadas no painel (ex.: com "@ Marcar pessoa" na própria mensagem).
   * Somam-se às já marcadas; fica quem aparece no texto-base ou nesta mensagem.
   */
  async updateAiText(
    organizationId: string,
    id: string,
    text: string | null,
    requested: { aadObjectId: string }[] = [],
  ): Promise<Notice> {
    const notice = await this.get(organizationId, id);
    const mentions = await resolveMentions(
      this.prisma,
      organizationId,
      notice.baseText,
      [...mentionsOf(notice.mentions), ...requested],
      text ?? '',
    );
    const aiText = customTextToMarkers(text ?? '', { person: null, mentions }) || null;
    return this.prisma.notice.update({ where: { id }, data: { aiText, mentions } });
  }

  async delete(organizationId: string, id: string): Promise<void> {
    await this.get(organizationId, id);
    await this.prisma.notice.delete({ where: { id } });
  }

  private async validated(organizationId: string, dto: NoticeDto) {
    const year = dto.year ?? null;
    if (dto.recurrence === NoticeRecurrence.ONCE && year === null) {
      throw new InvalidInputError(
        'Aviso de um dia só precisa da data completa (com o ano).',
      );
    }
    // CelebrationDate.of valida (31/04, 29/02 de ano não bissexto…) e lança InvalidInputError.
    const date = CelebrationDate.of(dto.day, dto.month, year);

    // Vale quem está marcado no texto-base ou na mensagem fixada ("@Victor Costa").
    const mentions = await resolveMentions(
      this.prisma,
      organizationId,
      dto.baseText,
      dto.mentions,
      dto.useAi ? (dto.aiText ?? '') : '',
    );
    // A mensagem fixada volta aos marcadores ("@Diego Manarelli" → "{marcado1}"): o card
    // põe a @menção na hora de publicar. Sem IA, não há mensagem fixada.
    const aiText = dto.useAi
      ? customTextToMarkers(dto.aiText ?? '', { person: null, mentions }) || null
      : null;

    return {
      emoji: dto.emoji.trim(),
      title: dto.title.trim(),
      active: dto.active,
      recurrence: dto.recurrence,
      day: date.day,
      month: date.month,
      year: date.year,
      time: dto.time,
      channelId: await requireOwnChannel(this.prisma, organizationId, dto.channelId),
      useAi: dto.useAi,
      aiInstructions: dto.aiInstructions?.trim() || null,
      aiPrompt: dto.aiPrompt?.trim() || null,
      aiLength: dto.aiLength,
      aiTones: normalizeTones(dto.aiTones),
      baseText: dto.baseText.trim(),
      mentions,
      aiText,
      imageFile: await this.images.requireOwn(organizationId, dto.imageFile),
    };
  }
}
