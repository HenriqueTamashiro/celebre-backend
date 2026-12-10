import { greetingRequestOf, type MessageSource } from '../celebrations/domain/message';
import {
  DEFAULT_PROMPT_TEMPLATE,
  greetingPrompt,
  type GreetingRequest,
} from './greeting-writer';

describe('pedido à IA', () => {
  const request: GreetingRequest = {
    occasion: 'aniversário de uma pessoa do time',
    mentionsPerson: true,
    instructions: 'cite o hobby: fotografia',
    example: '🎂 Hoje é aniversário de {pessoa}!',
  };

  it('o modelo padrão monta exatamente o pedido automático', () => {
    const automatic = greetingPrompt(request, 'caloroso');
    const fromTemplate = greetingPrompt(
      { ...request, promptTemplate: DEFAULT_PROMPT_TEMPLATE },
      'caloroso',
    );

    expect(fromTemplate).toBe(automatic);
  });

  it('troca as variáveis no pedido editado pelo admin', () => {
    const prompt = greetingPrompt(
      {
        ...request,
        promptTemplate: 'Escreva para {Ocasião}, em tom {Tom}.\nBase: {Texto-base}',
      },
      'bem-humorado',
    );

    expect(prompt).toBe(
      'Escreva para aniversário de uma pessoa do time, em tom bem-humorado.\n' +
        'Base: 🎂 Hoje é aniversário de {pessoa}!',
    );
  });

  it('sem {Tom} no modelo, o tom sorteado vai no fim; o texto obrigatório sempre vai', () => {
    const prompt = greetingPrompt(
      { ...request, requiredText: '6 anos', promptTemplate: 'Escreva algo curto.' },
      'caloroso',
    );

    expect(prompt).toBe('Escreva algo curto.\nTom: caloroso\nTexto obrigatório: 6 anos');
  });

  it('linha de marcação vazia (sem orientações) sai do pedido', () => {
    const prompt = greetingPrompt(
      { ...request, instructions: undefined, promptTemplate: DEFAULT_PROMPT_TEMPLATE },
      'caloroso',
    );

    expect(prompt).not.toContain('<orientacoes>');
  });

  it('um texto-base com "{Tom}" não é trocado de novo (uma só passada)', () => {
    const prompt = greetingPrompt(
      { ...request, example: 'literal {Tom}', promptTemplate: '{Texto-base} | {Tom}' },
      'caloroso',
    );

    expect(prompt).toBe('literal {Tom} | caloroso');
  });

  it('no pedido editado, o nome vira {pessoa} e os marcadores são preenchidos', () => {
    const source: MessageSource = {
      baseText: 'Parabéns, {Nome}!',
      useAi: true,
      aiInstructions: null,
      aiPrompt: 'Fale de {Hobby} para {Nome} ({PrimeiroNome}). Tom: {Tom}',
      mentions: [],
      imageFile: null,
      values: { Nome: 'Beatriz Monteiro', PrimeiroNome: 'Beatriz', Hobby: 'fotografia' },
      person: { name: 'Beatriz Monteiro', aadObjectId: 'aad-bia' },
      occasion: 'aniversário',
      requiredText: null,
      style: { length: 'SHORT', tones: [] },
    };

    const prompt = greetingPrompt(greetingRequestOf(source)!, 'caloroso');

    expect(prompt).toBe(
      'Fale de fotografia para {pessoa} ({primeiro_nome}). Tom: caloroso',
    );
    expect(prompt).not.toContain('Beatriz');
  });

  it('sem {Data e época} no modelo, a data vai no fim (a IA não inventa a época)', () => {
    const prompt = greetingPrompt(
      {
        ...request,
        date: '10 de dezembro (no Brasil: primavera)',
        promptTemplate: 'Escreva algo.',
      },
      'caloroso',
    );

    expect(prompt).toBe(
      'Escreva algo.\n<data>10 de dezembro (no Brasil: primavera)</data>\nTom: caloroso',
    );
  });
});
