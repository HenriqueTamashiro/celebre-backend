import { Injectable } from '@nestjs/common';
import { parseIsoDate } from '../../shared/time/plain-date';
import { firstNameOf } from '../employees/domain/employee-fields';
import {
  AiGreetingWriter,
  type GreetingPromptPreview,
  type GreetingTestResult,
} from '../greetings/ai-greeting-writer.service';
import { FIRST_NAME_PLACEHOLDER, PERSON_PLACEHOLDER } from '../greetings/greeting-writer';
import { noticeMessage, templateMessage } from './celebration-agenda.service';
import { greetingRequestOf, yearsLabel, type MessageSource } from './domain/message';
import { markersToNames } from './domain/mentions';
import type { AiPreviewDto } from './dto/celebration-template.dto';

/** Nome usado quando ninguém tem a data preenchida ainda. */
const SAMPLE_NAME = 'Maria Silva';
const MAX_VALUES = 60;
const MAX_VALUE_LENGTH = 300;

/**
 * Botão "Gerar exemplo com IA" do formulário de celebração/anúncio: escreve uma mensagem
 * com o estilo que está na tela (tamanho, tons, orientações), sem salvar nem publicar.
 *
 * Mesmas regras do anúncio de verdade: o nome completo não vai para a IA ({pessoa}), e o texto
 * passa pelas mesmas verificações. Cada exemplo é uma chamada paga (o controller limita).
 */
@Injectable()
export class MessagePreviewService {
  constructor(private readonly writer: AiGreetingWriter) {}

  celebration(organizationId: string, dto: AiPreviewDto): Promise<GreetingTestResult> {
    return this.run(organizationId, celebrationSource(dto));
  }

  notice(organizationId: string, dto: AiPreviewDto): Promise<GreetingTestResult> {
    return this.run(organizationId, noticeSource(dto));
  }

  /**
   * "O que a IA recebe" no formulário: regras + pedido, sem chamar a IA (grátis).
   * O nome já sai como {pessoa} (só o primeiro nome vai, em <pessoa>): é exatamente o que
   * seria enviado.
   */
  celebrationPrompt(
    organizationId: string,
    dto: AiPreviewDto,
  ): Promise<GreetingPromptPreview> {
    return this.writer.promptPreview(
      organizationId,
      greetingRequestOf(celebrationSource(dto))!,
    );
  }

  noticePrompt(
    organizationId: string,
    dto: AiPreviewDto,
  ): Promise<GreetingPromptPreview> {
    return this.writer.promptPreview(
      organizationId,
      greetingRequestOf(noticeSource(dto))!,
    );
  }

  /**
   * Exemplo da IA para uma ocorrência real da Agenda (pessoa e data de verdade). O nome
   * continua não indo para a IA: vira {pessoa} no pedido e volta só aqui, no servidor.
   */
  occurrence(organizationId: string, source: MessageSource): Promise<GreetingTestResult> {
    if (!source.useAi) {
      return Promise.resolve({
        ok: false,
        error: 'Este item publica o texto-base: a IA está desligada nele.',
      });
    }
    return this.run(organizationId, source);
  }

  private async run(
    organizationId: string,
    source: MessageSource,
  ): Promise<GreetingTestResult> {
    const result = await this.writer.preview(organizationId, greetingRequestOf(source)!);
    if (!result.ok) return result;
    const person = source.person;
    const text = person
      ? result.text
          .replaceAll(PERSON_PLACEHOLDER, person.name)
          .replaceAll(FIRST_NAME_PLACEHOLDER, firstNameOf(person.name))
      : result.text;
    return { ...result, text: markersToNames(text, source.mentions) };
  }
}

/** A ocorrência como ela seria publicada, a partir do que está no formulário. */
function celebrationSource(dto: AiPreviewDto): MessageSource {
  const values = cleanValues(dto.values);
  const name = values.Nome?.trim() || SAMPLE_NAME;
  values.Nome = name;
  values.PrimeiroNome ||= firstNameOf(name);
  const message = templateMessage(
    { ...styleFields(dto), preset: dto.preset ?? null, name: dto.name },
    values,
    {
      name,
      aadObjectId: null,
      jobTitle: values.Cargo || null,
      tenure: dto.years ? yearsLabel(dto.years) : null,
    },
    dto.years ?? null,
  );
  return { ...message, date: dateOf(dto) };
}

function noticeSource(dto: AiPreviewDto): MessageSource {
  const values = { ...cleanValues(dto.values), Título: dto.name };
  const message = noticeMessage(
    { ...styleFields(dto), title: dto.name },
    values,
    dto.years ?? null,
  );
  return { ...message, date: dateOf(dto) };
}

/** O dia do exemplo, para a IA acertar a época. Ausente: a IA não fala de época. */
function dateOf(dto: AiPreviewDto) {
  return dto.date ? parseIsoDate(dto.date) : null;
}

function styleFields(dto: AiPreviewDto) {
  return {
    baseText: dto.baseText,
    useAi: true,
    aiInstructions: dto.aiInstructions?.trim() || null,
    aiPrompt: dto.aiPrompt?.trim() || null,
    aiLength: dto.aiLength,
    aiTones: dto.aiTones,
    // Só para a prévia: os nomes nunca vão para a IA ({marcado1}…) e nada é publicado.
    mentions: (dto.mentions ?? []).map(({ aadObjectId, name }) => ({
      aadObjectId,
      name,
    })),
    imageFile: null,
  };
}

/** Os valores vêm do navegador: só textos, poucos e curtos. */
function cleanValues(raw: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(raw)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      .slice(0, MAX_VALUES)
      .map(([key, value]) => [key.slice(0, 60), value.slice(0, MAX_VALUE_LENGTH)]),
  );
}
