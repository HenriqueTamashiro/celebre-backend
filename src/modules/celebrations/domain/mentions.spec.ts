import { greetingPrompt, greetingProblem } from '../../greetings/greeting-writer';
import { markersToNames, mentionedNames, withMentionMarkers } from './mentions';
import { greetingRequestOf, previewText, type MessageSource } from './message';

describe('pessoas marcadas (@)', () => {
  const diego = { aadObjectId: 'aad-diego', name: 'Diego Manarelli' };
  const jorge = { aadObjectId: 'aad-jorge', name: 'Jorge Lima' };

  const notice = (overrides: Partial<MessageSource> = {}): MessageSource => ({
    baseText: 'Teremos {Título} na sexta! {@Diego Manarelli} já divulgou.',
    useAi: true,
    aiInstructions: null,
    aiPrompt: null,
    values: { Título: 'COWé' },
    person: null,
    occasion: 'COWé',
    requiredText: null,
    style: { length: 'SHORT', tones: [] },
    mentions: [diego],
    imageFile: null,
    ...overrides,
  });

  it('lista os nomes marcados, na ordem e sem repetir', () => {
    expect(mentionedNames('{@Ana} e {@Bia}, de novo {@Ana}; {Nome} não conta')).toEqual([
      'Ana',
      'Bia',
    ]);
  });

  it('troca o nome pelo marcador da posição; nome não marcado vira texto simples', () => {
    expect(
      withMentionMarkers('{@Jorge Lima} e {@Diego Manarelli} e {@Zé}', [diego, jorge]),
    ).toBe('{marcado2} e {marcado1} e Zé');
  });

  it('a IA recebe {marcado1} (nunca o nome) e a marcação é obrigatória', () => {
    const request = greetingRequestOf(notice())!;

    expect(request.example).toBe('Teremos COWé na sexta! {marcado1} já divulgou.');
    expect(request.mentionMarkers).toEqual(['{marcado1}']);
    const prompt = greetingPrompt(request, 'caloroso');
    expect(prompt).toContain('Marcações obrigatórias: {marcado1}');
    expect(prompt).not.toContain('Diego');
  });

  it('o pedido editado também recebe a linha das marcações obrigatórias', () => {
    const request = greetingRequestOf(notice({ aiPrompt: 'Escreva sobre {Ocasião}.' }))!;

    expect(greetingPrompt(request, 'caloroso')).toBe(
      'Escreva sobre COWé.\nTom: caloroso\nMarcações obrigatórias: {marcado1}',
    );
  });

  it('recusa a resposta da IA que tira, inventa ou gruda uma marcação', () => {
    const request = greetingRequestOf(notice())!;

    expect(greetingProblem('Sexta tem COWé, e {marcado1} avisou!', request)).toBeNull();
    expect(greetingProblem('Sexta tem COWé!', request)).toBe(
      'tirou a marcação {marcado1}',
    );
    expect(greetingProblem('{marcado1} e {marcado2} avisaram!', request)).toBe(
      'inventou a marcação {marcado2}',
    );
    expect(greetingProblem('Valeu,{marcado1}!', request)).toBeNull();
    expect(greetingProblem('Valeu a{marcado1}!', request)).toBe(
      'grudou um marcador em outra palavra',
    );
  });

  it('sem marcação no texto-base, nada muda no pedido', () => {
    const request = greetingRequestOf(notice({ baseText: 'Sexta tem {Título}!' }))!;

    expect(request.mentionMarkers).toBeUndefined();
  });

  it('a prévia mostra @Nome', () => {
    expect(previewText(notice().baseText, notice())).toBe(
      'Teremos COWé na sexta! @Diego Manarelli já divulgou.',
    );
    expect(markersToNames('{marcado1} avisou', [diego])).toBe('@Diego Manarelli avisou');
  });
});
