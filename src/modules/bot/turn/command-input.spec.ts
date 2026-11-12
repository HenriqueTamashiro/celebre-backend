import { CommandInput } from './command-input';

describe('CommandInput', () => {
  it('normaliza acentos, maiúsculas e espaços, mas guarda o original', () => {
    const input = CommandInput.of('  Próximas   DATAS ');

    expect(input.normalized).toBe('proximas datas');
    expect(input.original).toBe('Próximas DATAS');
  });

  it('texto ausente vira comando vazio', () => {
    expect(CommandInput.of(undefined).is('')).toBe(true);
  });
});
