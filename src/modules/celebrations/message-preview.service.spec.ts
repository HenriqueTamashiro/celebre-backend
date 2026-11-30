import type { ClaudeGreetingWriter } from '../greetings/claude-greeting-writer.service';
import type { AiPreviewDto } from './dto/celebration-template.dto';
import { MessagePreviewService } from './message-preview.service';

describe('MessagePreviewService — prévia do prompt', () => {
  const service = new MessagePreviewService({} as ClaudeGreetingWriter);

  const birthday: AiPreviewDto = {
    name: 'Aniversário',
    preset: null,
    baseText: '🎂 Hoje é aniversário de {Nome}! Parabéns, {PrimeiroNome}!',
    aiInstructions: 'Cite o hobby: {Hobby}',
    aiLength: 'SHORT',
    aiTones: [],
    values: { Nome: 'Victor Almeida', PrimeiroNome: 'Victor', Hobby: 'fotografia' },
    years: null,
  };

  it('troca o nome pelos marcadores: o nome nunca vai para a IA', () => {
    const { prompt, system } = service.celebrationPrompt(birthday);

    expect(prompt).toContain(
      '<texto_base>🎂 Hoje é aniversário de {pessoa}! Parabéns, {primeiro_nome}!</texto_base>',
    );
    expect(prompt).toContain('<orientacoes>Cite o hobby: fotografia</orientacoes>');
    expect(`${prompt}${system}`).not.toContain('Victor');
  });

  it('mostra os tons padrão como opções sorteadas', () => {
    const { prompt } = service.celebrationPrompt(birthday);
    expect(prompt).toMatch(/^Tom: um destes, sorteado a cada publicação: caloroso, /m);
  });

  it('com um tom só, mostra o próprio tom', () => {
    const { prompt } = service.celebrationPrompt({ ...birthday, aiTones: ['caloroso'] });
    expect(prompt).toMatch(/^Tom: caloroso$/m);
  });

  it('as regras (system) seguem o tamanho escolhido', () => {
    const { system } = service.celebrationPrompt(birthday);
    expect(system).toContain('uma única frase, de até 200 caracteres');
  });

  it('anúncio: sem pessoa e com o texto obrigatório dos anos', () => {
    const { prompt } = service.noticePrompt({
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
  });
});
