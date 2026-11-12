import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotFoundError } from '../../shared/errors/domain-errors';
import type { Celebration } from './domain/celebration';
import type { CelebrationDetails } from './domain/celebration-details';

/**
 * Cadastro de datas (criar, editar, remover, consultar). Usado pela API e pelo bot.
 *
 * Quem chama garante que o usuário é administrador; aqui fica só a regra de negócio
 * (responsabilidade única: autorização e cadastro mudam por motivos diferentes).
 *
 * `organizationId` é o primeiro parâmetro de todo método e vem SEMPRE de fonte confiável:
 * o token do Celebre (API) ou o tenant da mensagem do Teams (bot).
 */
@Injectable()
export class CelebrationsService {
  constructor(private readonly prisma: PrismaService) {}

  create(organizationId: string, details: CelebrationDetails): Promise<Celebration> {
    return this.prisma.celebration.create({
      data: { ...toRow(details), organizationId },
    });
  }

  async update(
    organizationId: string,
    id: string,
    details: CelebrationDetails,
  ): Promise<Celebration> {
    await this.getById(organizationId, id); // garante que a data é desta organização
    return this.prisma.celebration.update({ where: { id }, data: toRow(details) });
  }

  async delete(organizationId: string, id: string): Promise<Celebration> {
    const celebration = await this.getById(organizationId, id);
    await this.prisma.celebration.delete({ where: { id } });
    return celebration;
  }

  /**
   * `findFirst({ where: { id, organizationId } })` em vez de `findUnique({ where: { id } })`:
   * o id de uma data de OUTRA empresa responde "não encontrada", igual a um id inexistente.
   */
  async getById(organizationId: string, id: string): Promise<Celebration> {
    const celebration = await this.prisma.celebration.findFirst({
      where: { id, organizationId },
    });
    if (!celebration) throw new NotFoundError('Data não encontrada.');
    return celebration;
  }

  /** Na ordem do calendário: janeiro → dezembro. */
  listAll(organizationId: string): Promise<Celebration[]> {
    return this.prisma.celebration.findMany({
      where: { organizationId },
      orderBy: [{ month: 'asc' }, { day: 'asc' }],
    });
  }
}

/** CelebrationDetails (domínio) → colunas da tabela. `date` vira day/month/year. */
function toRow(details: CelebrationDetails) {
  return {
    type: details.type,
    title: details.title,
    personName: details.personName,
    personAadObjectId: details.personAadObjectId,
    day: details.date.day,
    month: details.date.month,
    year: details.date.year,
    message: details.message,
    // `...(condição && { headline })`: só inclui a chave quando foi informada.
    // Sem a chave, o Prisma não mexe na coluna (no update, mantém a frase atual).
    ...(details.headline !== undefined && { headline: details.headline }),
  };
}
