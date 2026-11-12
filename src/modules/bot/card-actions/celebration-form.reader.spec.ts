import { CelebrationType } from '../../celebrations/domain/celebration-type';
import { SubmitData } from '../turn/submit-data';
import { CelebrationFormReader } from './celebration-form.reader';

describe('CelebrationFormReader', () => {
  const reader = new CelebrationFormReader();

  it('aniversário descarta o ano de nascimento', () => {
    const details = reader.read(
      SubmitData.from({
        action: 'saveCelebration',
        type: 'BIRTHDAY',
        personName: 'Maria',
        personAadObjectId: 'aad-maria',
        date: '1990-03-15',
        countYears: 'true',
      }),
    );

    expect(details.type).toBe(CelebrationType.BIRTHDAY);
    expect(details.date).toMatchObject({ day: 15, month: 3, year: null });
    expect(details.personAadObjectId).toBe('aad-maria');
  });

  it('tempo de empresa guarda o ano de admissão', () => {
    const details = reader.read(
      SubmitData.from({
        type: 'WORK_ANNIVERSARY',
        personName: 'João',
        date: '2020-02-10',
      }),
    );

    expect(details.date.year).toBe(2020);
  });

  it('data especial guarda o ano só com "contar os anos" marcado', () => {
    const without = {
      type: 'CUSTOM',
      title: 'Dia do Trabalho',
      date: '2026-05-01',
      countYears: 'false',
    };
    const withYears = {
      type: 'CUSTOM',
      title: 'Fundação',
      date: '2010-08-01',
      countYears: 'true',
    };

    expect(reader.read(SubmitData.from(without)).date.year).toBeNull();
    expect(reader.read(SubmitData.from(withYears)).date.year).toBe(2010);
  });

  it('rejeita data em formato inesperado', () => {
    expect(() =>
      reader.read(
        SubmitData.from({ type: 'BIRTHDAY', personName: 'Maria', date: '15/03/1990' }),
      ),
    ).toThrow('data válida');
  });
});
