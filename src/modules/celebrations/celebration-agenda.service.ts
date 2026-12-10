import { Injectable } from '@nestjs/common';
import {
  CelebrationRule,
  NoticeRecurrence,
  type CelebrationTemplate,
  type Employee,
  type EmployeeField,
  type Notice,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  compareDates,
  toIsoDate,
  toUtcMidnight,
  type PlainDate,
} from '../../shared/time/plain-date';
import {
  BIRTH_DATE,
  dateOfField,
  employeeValues,
  firstNameOf,
} from '../employees/domain/employee-fields';
import { CelebrationTemplatesService } from './celebration-templates.service';
import { CelebrationDate } from './domain/celebration-date';
import {
  occurrencesBetween,
  type RuleHit,
  type RuleSpec,
} from './domain/celebration-rule';
import {
  fillPlaceholders,
  styleOf,
  tenureLabel,
  yearsLabel,
  type MessageSource,
} from './domain/message';
import { mentionsOf } from './domain/mentions';
import { noticeKey, templateKey, type Occurrence } from './domain/occurrence';
import { PRESET_OCCASIONS } from './domain/presets';

/** Anúncio anual: todo ano no dia/mês. Aviso avulso: uma vez, no próprio dia. */
const YEARLY: RuleSpec = {
  rule: CelebrationRule.ANNUAL,
  minYears: 0,
  milestones: [],
  offsetDays: 0,
};
const ONCE: RuleSpec = {
  rule: CelebrationRule.AFTER_DAYS,
  minYears: 0,
  milestones: [],
  offsetDays: 0,
};

/**
 * Responde "o que será publicado entre estas datas?" — base da Agenda, do "próximas" do
 * bot e do agendador.
 *
 *   celebrações ativas × funcionários com a data  ─┐
 *   anúncios ativos (datas fixas e avisos)        ─┴─→ ocorrências, em ordem de dia e horário
 *
 * Calcula em memória: simples e rápido para as centenas de pessoas de uma empresa.
 */
@Injectable()
export class CelebrationAgenda {
  constructor(
    private readonly prisma: PrismaService,
    private readonly templates: CelebrationTemplatesService,
  ) {}

  async occurrences(
    organizationId: string,
    from: PlainDate,
    to: PlainDate,
  ): Promise<Occurrence[]> {
    await this.templates.ensureDefaults(organizationId);
    const [templates, employees, fields, notices, customTexts] = await Promise.all([
      this.prisma.celebrationTemplate.findMany({
        where: { organizationId, active: true },
      }),
      this.prisma.employee.findMany({ where: { organizationId } }),
      this.prisma.employeeField.findMany({ where: { organizationId } }),
      this.prisma.notice.findMany({ where: { organizationId, active: true } }),
      this.customTextsBetween(organizationId, from, to),
    ]);

    const result: Occurrence[] = [];
    for (const template of templates) {
      for (const employee of employees) {
        const date = dateOfField(employee, template.dateField);
        if (!date) continue;
        for (const hit of occurrencesBetween(template, date, from, to)) {
          result.push(ofTemplate(template, employee, fields, hit));
        }
      }
    }
    for (const notice of notices) {
      const date = CelebrationDate.of(notice.day, notice.month, notice.year);
      const spec = notice.recurrence === NoticeRecurrence.ONCE ? ONCE : YEARLY;
      for (const hit of occurrencesBetween(spec, date, from, to)) {
        result.push(ofNotice(notice, hit));
      }
    }

    for (const occurrence of result) {
      occurrence.customText = customTexts.get(postedKeyOf(occurrence)) ?? null;
    }

    return result.sort(
      (a, b) =>
        compareDates(a.date, b.date) ||
        a.time.localeCompare(b.time) ||
        a.label.localeCompare(b.label),
    );
  }

  /**
   * Guarda (ou troca) a mensagem editada à mão de uma ocorrência, já com os marcadores.
   * Ex.: Aniversário do Victor em 08/12 → "Parabéns, {pessoa}! Hoje tem bolo às 15h."
   */
  async saveCustomText(occurrence: Occurrence, text: string): Promise<void> {
    const id = this.customTextId(occurrence);
    await this.prisma.occurrenceMessage.upsert({
      where: { organizationId_subjectKey_occursOn: id },
      create: { ...id, text },
      update: { text, updatedAt: new Date() },
    });
  }

  /** Volta ao automático (IA ou texto-base). */
  async removeCustomText(occurrence: Occurrence): Promise<void> {
    await this.prisma.occurrenceMessage.deleteMany({
      where: this.customTextId(occurrence),
    });
  }

  private customTextId(occurrence: Occurrence) {
    return {
      organizationId: occurrence.organizationId,
      subjectKey: occurrence.key,
      occursOn: toUtcMidnight(occurrence.date),
    };
  }

  /** Mensagens editadas no período. Chave igual à do postedBetween: "<ocorrência>|<dia>". */
  private async customTextsBetween(
    organizationId: string,
    from: PlainDate,
    to: PlainDate,
  ): Promise<Map<string, string>> {
    const rows = await this.prisma.occurrenceMessage.findMany({
      where: {
        organizationId,
        occursOn: { gte: toUtcMidnight(from), lte: toUtcMidnight(to) },
      },
      select: { subjectKey: true, occursOn: true, text: true },
    });
    return new Map(
      rows.map((row) => [
        postedKey(row.subjectKey, row.occursOn.toISOString().slice(0, 10)),
        row.text,
      ]),
    );
  }

  /**
   * O que já saiu no Teams entre as datas, e quando (o primeiro envio, em qualquer canal).
   * Chave: "<ocorrência>|<dia>". Ex.: "t:5c47…:9a1e…|2026-11-17" → 2026-11-17T12:00:01Z
   */
  async postedBetween(
    organizationId: string,
    from: PlainDate,
    to: PlainDate,
  ): Promise<Map<string, PostedInfo>> {
    const posts = await this.prisma.post.findMany({
      where: {
        organizationId,
        occursOn: { gte: toUtcMidnight(from), lte: toUtcMidnight(to) },
      },
      orderBy: { sentAt: 'asc' },
      select: { subjectKey: true, occursOn: true, sentAt: true, text: true },
    });
    const first = new Map<string, PostedInfo>();
    for (const post of posts) {
      const key = postedKey(post.subjectKey, post.occursOn.toISOString().slice(0, 10));
      if (!first.has(key)) first.set(key, { sentAt: post.sentAt, text: post.text });
    }
    return first;
  }
}

/** Quando saiu e o que saiu (null: publicado antes de o texto ser guardado). */
export interface PostedInfo {
  sentAt: Date;
  text: string | null;
}

export function postedKey(subjectKey: string, isoDate: string): string {
  return `${subjectKey}|${isoDate}`;
}

export function postedKeyOf(occurrence: Occurrence): string {
  return postedKey(occurrence.key, toIsoDate(occurrence.date));
}

function ofTemplate(
  template: CelebrationTemplate,
  employee: Employee,
  fields: EmployeeField[],
  hit: RuleHit,
): Occurrence {
  // A idade nunca aparece: celebrações na Data de Nascimento não contam anos.
  const years = template.dateField === BIRTH_DATE ? null : hit.years;
  const values = {
    ...employeeValues(employee, fields),
    Anos: years === null ? '' : yearsLabel(years),
    Data: CelebrationDate.fromPlainDate(hit.date, false).toDayMonthText(),
  };
  return {
    key: templateKey(template.id, employee.id),
    organizationId: template.organizationId,
    date: hit.date,
    time: template.time,
    kind: 'celebration',
    emoji: template.emoji,
    title: template.name,
    label: firstNameOf(employee.name),
    years,
    channelId: template.channelId,
    template,
    employee,
    notice: null,
    customText: null,
    fixedText: null,
    message: {
      ...templateMessage(
        template,
        values,
        {
          name: employee.name,
          aadObjectId: employee.aadObjectId,
          jobTitle: employee.jobTitle,
          tenure: tenureOf(employee, hit.date),
        },
        years,
      ),
      // A IA precisa do dia de verdade: sem ele, inventa a época ("festas juninas" em dezembro).
      date: hit.date,
    },
  };
}

/** Tempo de casa no dia da celebração; null sem Admissão completa (com ano). */
function tenureOf(employee: Employee, on: PlainDate): string | null {
  const hireDate = CelebrationDate.fromStorage(employee.hireDate)?.toPlainDate();
  return hireDate ? tenureLabel(hireDate, on) : null;
}

/** As partes de uma celebração que decidem a mensagem (também vale para um formulário não salvo). */
export type TemplateMessageFields = Pick<
  CelebrationTemplate,
  | 'preset'
  | 'name'
  | 'baseText'
  | 'useAi'
  | 'aiInstructions'
  | 'aiPrompt'
  | 'aiLength'
  | 'aiTones'
  | 'mentions'
  | 'imageFile'
>;

/**
 * A mensagem de uma celebração para uma pessoa. A IA entende as padrão por uma frase
 * pronta (PRESET_OCCASIONS); as personalizadas, pelo nome dado pelo admin.
 */
export function templateMessage(
  template: TemplateMessageFields,
  values: Record<string, string>,
  person: MessageSource['person'],
  years: number | null,
): MessageSource {
  const occasion = template.preset
    ? fillPlaceholders(PRESET_OCCASIONS[template.preset] ?? template.name, values)
    : `${template.name}, de uma pessoa do time${years ? ` (${yearsLabel(years)})` : ''}`;
  return {
    baseText: template.baseText,
    useAi: template.useAi,
    aiInstructions: template.aiInstructions,
    aiPrompt: template.aiPrompt,
    values,
    person,
    occasion,
    requiredText: years ? yearsLabel(years) : null,
    style: styleOf(template),
    mentions: mentionsOf(template.mentions),
    imageFile: template.imageFile,
  };
}

export type NoticeMessageFields = Pick<
  Notice,
  | 'title'
  | 'baseText'
  | 'useAi'
  | 'aiInstructions'
  | 'aiPrompt'
  | 'aiLength'
  | 'aiTones'
  | 'mentions'
  | 'imageFile'
>;

/** A mensagem de um anúncio (sem pessoa). */
export function noticeMessage(
  notice: NoticeMessageFields,
  values: Record<string, string>,
  years: number | null,
): MessageSource {
  return {
    baseText: notice.baseText,
    useAi: notice.useAi,
    aiInstructions: notice.aiInstructions,
    aiPrompt: notice.aiPrompt,
    values,
    person: null,
    occasion: years ? `${yearsLabel(years)} de ${notice.title}` : notice.title,
    requiredText: years ? yearsLabel(years) : null,
    style: styleOf(notice),
    mentions: mentionsOf(notice.mentions),
    imageFile: notice.imageFile,
  };
}

/**
 * A mensagem fixada do anúncio, se ainda serve. Num anúncio anual que conta os anos
 * ("10 anos da empresa"), o texto do ano passado diz "9 anos": se ele não traz os anos
 * deste ano, a IA escreve um novo na hora (com os anos certos).
 */
export function fixedTextOf(notice: Notice, years: number | null): string | null {
  if (!notice.useAi || !notice.aiText) return null;
  if (years && !notice.aiText.includes(yearsLabel(years))) return null;
  return notice.aiText;
}

function ofNotice(notice: Notice, hit: RuleHit): Occurrence {
  const years = hit.years && hit.years > 0 ? hit.years : null;
  const values = {
    Título: notice.title,
    Anos: years === null ? '' : yearsLabel(years),
    Data: CelebrationDate.fromPlainDate(hit.date, false).toDayMonthText(),
  };
  return {
    key: noticeKey(notice.id),
    organizationId: notice.organizationId,
    date: hit.date,
    time: notice.time,
    kind: 'notice',
    emoji: notice.emoji,
    title: notice.title,
    label: notice.title,
    years,
    channelId: notice.channelId,
    template: null,
    employee: null,
    notice,
    customText: null,
    fixedText: fixedTextOf(notice, years),
    message: { ...noticeMessage(notice, values, years), date: hit.date },
  };
}
