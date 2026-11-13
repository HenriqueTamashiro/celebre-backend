import { Injectable } from '@nestjs/common';
import { firstNameOf } from '../employees/domain/employee-fields';
import {
  ClaudeGreetingWriter,
  type GreetingTestResult,
} from '../greetings/claude-greeting-writer.service';
import { FIRST_NAME_PLACEHOLDER, PERSON_PLACEHOLDER } from '../greetings/greeting-writer';
import { noticeMessage, templateMessage } from './celebration-agenda.service';
import { greetingRequestOf, type MessageSource } from './domain/message';
import type { AiPreviewDto } from './dto/celebration-template.dto';

/** Nome usado quando ninguém tem a data preenchida ainda. */
const SAMPLE_NAME = 'Maria Silva';
const MAX_VALUES = 60;
const MAX_VALUE_LENGTH = 300;

/**
 * Botão "Gerar exemplo com IA" do formulário de celebração/anúncio: escreve uma mensagem
 * com o estilo que está na tela (tamanho, tons, orientações), sem salvar nem publicar.
 *
 * Mesmas regras do anúncio de verdade: o nome não vai para a IA ({pessoa}), e o texto
 * passa pelas mesmas verificações. Cada exemplo é uma chamada paga (o controller limita).
 */
@Injectable()
export class MessagePreviewService {
  constructor(private readonly writer: ClaudeGreetingWriter) {}

  celebration(organizationId: string, dto: AiPreviewDto): Promise<GreetingTestResult> {
    const values = cleanValues(dto.values);
    const name = values.Nome?.trim() || SAMPLE_NAME;
    values.Nome = name;
    values.PrimeiroNome ||= firstNameOf(name);
    const source = templateMessage(
      { ...styleFields(dto), preset: dto.preset ?? null, name: dto.name },
      values,
      { name, aadObjectId: null },
      dto.years ?? null,
    );
    return this.run(organizationId, source);
  }

  notice(organizationId: string, dto: AiPreviewDto): Promise<GreetingTestResult> {
    const values = { ...cleanValues(dto.values), Título: dto.name };
    const source = noticeMessage(
      { ...styleFields(dto), title: dto.name },
      values,
      dto.years ?? null,
    );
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
    return { ...result, text };
  }
}

function styleFields(dto: AiPreviewDto) {
  return {
    baseText: dto.baseText,
    useAi: true,
    aiInstructions: dto.aiInstructions?.trim() || null,
    aiLength: dto.aiLength,
    aiTones: dto.aiTones,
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
