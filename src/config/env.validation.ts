/**
 * Valida as variáveis de ambiente quando a aplicação sobe (ConfigModule.forRoot({ validate })).
 * Configuração errada falha JÁ na inicialização, e não no primeiro login ou no primeiro anúncio.
 */
const MIN_JWT_SECRET_BYTES = 32;

const DEFAULTS = {
  PORT: '3000',
  CELEBRE_TIME_ZONE: 'America/Sao_Paulo',
  // A cada 5 minutos: cada celebração sai no próprio horário (ex.: 09:00, 14:30).
  CELEBRE_ANNOUNCEMENT_CRON: '0 */5 * * * *',
  // Até quantos minutos depois do horário ainda publica (rodada atrasada, falha no Teams).
  // Passou disso, não sai: uma celebração das 09:00 criada às 15:00 espera a próxima vez.
  // Os horários são de 5 em 5 minutos: com 5, cada horário tem a própria janela.
  // Precisa ser maior ou igual ao intervalo do cron acima.
  CELEBRE_ANNOUNCEMENT_WINDOW_MINUTES: '5',
  // 8h30: as datas novas da Microsoft já entram nos anúncios das 9h.
  CELEBRE_DIRECTORY_SYNC_CRON: '0 30 8 * * *',
  BOT_APP_TYPE: 'SingleTenant',
  BOOTSTRAP_ADMIN_NAME: 'Administrador',
};

export function validateEnv(raw: Record<string, unknown>): Record<string, string> {
  // `{ ...DEFAULTS, ...raw }`: o que vier do ambiente sobrescreve os padrões.
  const env = { ...DEFAULTS, ...raw } as Record<string, string>;
  const problems: string[] = [];

  if (!env.DATABASE_URL) problems.push('DATABASE_URL é obrigatória.');

  if (Buffer.byteLength(env.JWT_SECRET ?? '', 'utf8') < MIN_JWT_SECRET_BYTES) {
    problems.push(
      `JWT_SECRET deve ter pelo menos ${MIN_JWT_SECRET_BYTES} bytes. Gere com: ` +
        `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`,
    );
  }

  const credentialsKey = env.CREDENTIALS_ENCRYPTION_KEY;
  if (
    credentialsKey &&
    Buffer.byteLength(credentialsKey, 'utf8') < MIN_JWT_SECRET_BYTES
  ) {
    problems.push(
      `CREDENTIALS_ENCRYPTION_KEY deve ter pelo menos ${MIN_JWT_SECRET_BYTES} bytes (gere como o JWT_SECRET).`,
    );
  }

  try {
    new Intl.DateTimeFormat('pt-BR', { timeZone: env.CELEBRE_TIME_ZONE });
  } catch {
    problems.push(`CELEBRE_TIME_ZONE inválido: "${env.CELEBRE_TIME_ZONE}".`);
  }

  const windowMinutes = Number(env.CELEBRE_ANNOUNCEMENT_WINDOW_MINUTES);
  if (!Number.isInteger(windowMinutes) || windowMinutes < 1 || windowMinutes > 720) {
    problems.push(
      `CELEBRE_ANNOUNCEMENT_WINDOW_MINUTES deve ser um número de 1 a 720: "${env.CELEBRE_ANNOUNCEMENT_WINDOW_MINUTES}".`,
    );
  }

  if (problems.length > 0) {
    throw new Error(`Configuração inválida:\n- ${problems.join('\n- ')}`);
  }
  return env;
}
