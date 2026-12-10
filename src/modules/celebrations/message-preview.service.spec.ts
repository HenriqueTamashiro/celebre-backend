import {
  greetingPromptPreview,
  type AiGreetingWriter,
} from '../greetings/ai-greeting-writer.service';
import type { GreetingRequest } from '../greetings/greeting-writer';
import type { MessageSource } from './domain/message';
import type { AiPreviewDto } from './dto/celebration-template.dto';
import { MessagePreviewService } from './message-preview.service';

describe('MessagePreviewService — prévia do prompt', () => {
  const promptPreview = (_organizationId: string, request: GreetingRequest) =>
    Promise.resolve(greetingPromptPreview(request, 'Solo'));
  const service = new MessagePreviewService({
    promptPreview,
  } as unknown as AiGreetingWriter);

  const birthday: AiPreviewDto = {
    name: 'Aniversário',
    preset: null,
    baseText: '🎂 Hoje é aniversário de {Nome}! Parabéns, {PrimeiroNome}!',
    aiInstructions: 'Cite o hobby: {Hobby}',
    aiLength: 'SHORT',
    aiTones: [],
    values: {
      Nome: 'Victor Almeida',
      PrimeiroNome: 'Victor',
      Hobby: 'fotografia',
      Cargo: 'Tech Lead',
    },
    years: null,
  };

  it('troca o nome pelos marcadores: o nome completo nunca vai para a IA', async () => {
    const { prompt, system } = await service.celebrationPrompt('org-1', birthday);

    expect(prompt).toContain(
      '<texto_base>🎂 Hoje é aniversário de {pessoa}! Parabéns, {primeiro_nome}!</texto_base>',
    );
    expect(prompt).toContain('<orientacoes>Cite o hobby: fotografia</orientacoes>');
    expect(`${prompt}${system}`).not.toContain('Almeida');
  });

  it('a IA recebe só o primeiro nome e o cargo, na linha <pessoa>', async () => {
    const { prompt } = await service.celebrationPrompt('org-1', birthday);
    expect(prompt).toContain('<pessoa>primeiro nome: Victor; cargo: Tech Lead</pessoa>');
  });

  it('anos de empresa: o tempo de casa entra em <pessoa>', async () => {
    const { prompt } = await service.celebrationPrompt('org-1', {
      ...birthday,
      years: 6,
    });
    expect(prompt).toContain('tempo de casa: 6 anos</pessoa>');
  });

  it('as regras citam a empresa', async () => {
    const { system } = await service.celebrationPrompt('org-1', birthday);
    expect(system).toContain('da empresa Solo');
  });

  it('mostra os tons padrão como opções sorteadas', async () => {
    const { prompt } = await service.celebrationPrompt('org-1', birthday);
    expect(prompt).toMatch(/^Tom: um destes, sorteado a cada publicação: caloroso, /m);
  });

  it('com um tom só, mostra o próprio tom', async () => {
    const { prompt } = await service.celebrationPrompt('org-1', {
      ...birthday,
      aiTones: ['caloroso'],
    });
    expect(prompt).toMatch(/^Tom: caloroso$/m);
  });

  it('as regras (system) seguem o tamanho escolhido', async () => {
    const { system } = await service.celebrationPrompt('org-1', birthday);
    expect(system).toContain('uma única frase, de até 200 caracteres');
  });

  it('anúncio: sem pessoa e com o texto obrigatório dos anos', async () => {
    const { prompt } = await service.noticePrompt('org-1', {
      ...birthday,
      name: 'Aniversário da empresa',
      baseText: 'Hoje a {Título} completa {Anos}!',
      aiInstructions: null,
      values: { Anos: '10 anos' },
      years: 10,
    });
    expect(prompt).toContain('<ocasiao>10 anos de Aniversário da empresa</ocasiao>');
    expect(prompt).toContain('Texto obrigatório: 10 anos');
    expect(prompt).not.toContain('{pessoa}');
    expect(prompt).not.toContain('<pessoa>');
  });
});

describe('MessagePreviewService — exemplo de um item da Agenda', () => {
  const source: MessageSource = {
    baseText: '🎂 Parabéns, {Nome}!',
    useAi: true,
    aiInstructions: null,
    aiPrompt: null,
    values: { Nome: 'Victor Almeida', PrimeiroNome: 'Victor' },
    person: { name: 'Victor Almeida', aadObjectId: null },
    occasion: 'aniversário de uma pessoa do time',
    requiredText: null,
    style: { length: 'SHORT', tones: [] },
    mentions: [],
    imageFile: null,
  };

  it('pede à IA com {pessoa} e devolve o texto com o nome de verdade', async () => {
    const preview = jest.fn().mockResolvedValue({
      ok: true,
      model: 'gpt-4.1',
      text: 'Feliz aniversário, {pessoa}! 🎉',
    });
    const service = new MessagePreviewService({ preview } as unknown as AiGreetingWriter);

    const result = await service.occurrence('org-1', source);

    expect(result).toEqual({
      ok: true,
      model: 'gpt-4.1',
      text: 'Feliz aniversário, Victor Almeida! 🎉',
    });
    expect(JSON.stringify(preview.mock.calls)).not.toContain('Almeida');
  });

  it('item com a IA desligada: não chama a IA', async () => {
    const preview = jest.fn();
    const service = new MessagePreviewService({ preview } as unknown as AiGreetingWriter);

    const result = await service.occurrence('org-1', { ...source, useAi: false });

    expect(result.ok).toBe(false);
    expect(preview).not.toHaveBeenCalled();
  });
});
