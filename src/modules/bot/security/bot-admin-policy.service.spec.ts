import type { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import type { TurnContext } from 'botbuilder';
import type { PrismaService } from '../../../prisma/prisma.service';
import { ORG_ACME, ORG_SOLO } from '../../../test-support/fixtures';
import { setTurnOrganization } from '../turn/turn-organization';
import { BotAdminPolicy } from './bot-admin-policy.service';

const HENRIQUE = '7dc75f68-f896-434e-938c-3b0bc3077520';
const VICTOR = 'c37e8063-78f4-40f6-a097-549e35e233d8';

describe('BotAdminPolicy', () => {
  /** Simula a tabela app_user: só responde quem bate com TODOS os filtros. */
  const panelAdmins = [
    { organizationId: ORG_SOLO, aadObjectId: VICTOR, role: Role.ADMIN, active: true },
    { organizationId: ORG_SOLO, aadObjectId: 'inativo', role: Role.ADMIN, active: false },
  ];
  type Where = {
    organizationId: string;
    aadObjectId: { equals: string };
    role: Role;
    active: boolean;
  };
  const findFirst = jest.fn(({ where }: { where: Where }) =>
    Promise.resolve(
      panelAdmins.find(
        (admin) =>
          admin.organizationId === where.organizationId &&
          admin.aadObjectId.toLowerCase() === where.aadObjectId.equals.toLowerCase() &&
          admin.role === where.role &&
          admin.active === where.active,
      ) ?? null,
    ),
  );
  const prisma = { appUser: { findFirst } } as unknown as PrismaService;

  const policyWithEnv = (envIds: string) =>
    new BotAdminPolicy({ get: () => envIds } as unknown as ConfigService, prisma);

  const aTurn = (aadObjectId: string | undefined, organizationId = ORG_SOLO) => {
    const context = {
      activity: { from: { aadObjectId } },
      turnState: new Map(),
      sendActivity: jest.fn(),
    } as unknown as TurnContext;
    setTurnOrganization(context, organizationId);
    return context;
  };

  beforeEach(() => findFirst.mockClear());

  it('aceita quem é admin no painel da organização da mensagem', async () => {
    await expect(policyWithEnv('').isAdmin(aTurn(VICTOR))).resolves.toBe(true);
  });

  it('ignora maiúsculas no ID vindo do Teams', async () => {
    await expect(policyWithEnv('').isAdmin(aTurn(VICTOR.toUpperCase()))).resolves.toBe(
      true,
    );
  });

  it('recusa admin do painel de OUTRA organização', async () => {
    await expect(policyWithEnv('').isAdmin(aTurn(VICTOR, ORG_ACME))).resolves.toBe(false);
  });

  it('recusa admin do painel desativado', async () => {
    await expect(policyWithEnv('').isAdmin(aTurn('inativo'))).resolves.toBe(false);
  });

  it('aceita quem está no .env sem consultar o banco', async () => {
    await expect(
      policyWithEnv(` ${HENRIQUE.toUpperCase()} `).isAdmin(aTurn(HENRIQUE)),
    ).resolves.toBe(true);
    expect(findFirst).not.toHaveBeenCalled();
  });

  it('recusa mensagem sem aadObjectId', async () => {
    await expect(policyWithEnv(HENRIQUE).isAdmin(aTurn(undefined))).resolves.toBe(false);
  });

  it('authorize avisa e bloqueia quem não é admin', async () => {
    const turn = aTurn('desconhecido');
    await expect(policyWithEnv('').authorize(turn, true)).resolves.toBe(false);
    expect(turn.sendActivity).toHaveBeenCalledWith(expect.stringContaining('🔒'));
  });

  it('authorize libera comando que não exige admin sem consultar nada', async () => {
    await expect(policyWithEnv('').authorize(aTurn('desconhecido'), false)).resolves.toBe(
      true,
    );
    expect(findFirst).not.toHaveBeenCalled();
  });
});
