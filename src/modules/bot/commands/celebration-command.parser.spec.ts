import { InvalidInputError } from '../../../shared/errors/domain-errors';
import { CelebrationType } from '../../celebrations/domain/celebration-type';
import { CelebrationCommandParser } from './celebration-command.parser';

describe('CelebrationCommandParser', () => {
  const parser = new CelebrationCommandParser();

  it('lê aniversário mantendo acentos e maiúsculas do nome', () => {
    const details = parser.parse('cadastrar aniversário 15/03 Maria da Conceição');

    expect(details.type).toBe(CelebrationType.BIRTHDAY);
    expect(details.personName).toBe('Maria da Conceição');
    expect(details.date).toMatchObject({ day: 15, month: 3, year: null });
  });

  it('lê tempo de empresa com ano', () => {
    const details = parser.parse('Cadastrar EMPRESA 10/02/2020 João Souza');

    expect(details.type).toBe(CelebrationType.WORK_ANNIVERSARY);
    expect(details.date).toMatchObject({ day: 10, month: 2, year: 2020 });
  });

  it('data especial usa o resto como título', () => {
    const details = parser.parse('cadastrar data 1/5 Dia do Trabalho');

    expect(details.type).toBe(CelebrationType.CUSTOM);
    expect(details.title).toBe('Dia do Trabalho');
    expect(details.personName).toBeNull();
  });

  it('rejeita tipo desconhecido', () => {
    expect(() => parser.parse('cadastrar festa 01/05 Churrasco')).toThrow('desconhecido');
  });

  it('rejeita texto sem data', () => {
    expect(() => parser.parse('cadastrar aniversário Maria')).toThrow(InvalidInputError);
  });

  it('rejeita tempo de empresa sem ano', () => {
    expect(() => parser.parse('cadastrar empresa 10/02 João')).toThrow('ano de admissão');
  });
});
