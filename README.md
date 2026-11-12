# Celebre · backend (NestJS) 🎉

Bot do Microsoft Teams + API REST que publica num canal do time os **aniversários**,
o **tempo de empresa** e as **datas especiais**. Versão Node da mesma aplicação feita em
Java (`Projetos/Java/Celebre`), na stack do TOK: NestJS 11, Prisma 7 e botbuilder.

O painel web fica em `../celebre-frontend`.

---

## 1. Um exemplo concreto

1. A admin escreve `@Celebre configurar canal` no canal **RH › Geral**.
2. No chat com o bot, ela escreve `cadastrar empresa 10/02/2020 João Souza`. Também pode cadastrar pelo painel web.
3. Em **10/02/2026, às 9h**, aparece no canal: **"🏆 Hoje @João Souza completa 6 anos de empresa!"**
4. O agendador roda de hora em hora até as 18h. Uma tabela registra o que já foi anunciado, então ele nunca repete.

---

> **Várias empresas:** o Celebre atende empresas diferentes, cada uma com os próprios dados.
> Arquitetura em [docs/multiempresa.md](docs/multiempresa.md); passo a passo para
> cadastrar uma empresa cliente em [docs/cadastro-de-empresa.md](docs/cadastro-de-empresa.md).

## 2. Como rodar

```bash
npm install
```

Copie o `.env.example` para `.env` e preencha:
- `DATABASE_URL`
- `JWT_SECRET` (mínimo 32 bytes)
- as credenciais do bot
- `BOT_ADMIN_AAD_OBJECT_IDS`
- `BOOTSTRAP_ADMIN_*`

Depois crie as tabelas e suba o servidor:

```bash
npx prisma migrate deploy
```

```bash
npm run start:dev
```

Para conferir o código:

```bash
npm test
```

```bash
npm run lint
```

Observações:
- **Sem `BOT_ID`**, `/api/messages` aceita requisições sem autenticação. Use isso só em desenvolvimento.
- **AAD Object ID de um admin:** mande uma mensagem ao bot e procure `fromAadObjectId=` no log.
- **Configuração errada falha já na inicialização** (ver `src/config/env.validation.ts`). Exemplos: `JWT_SECRET` curto ou fuso inválido.
- **Para instalar no Teams:** preencha `teams-app/manifest.json`, adicione `color.png` (192×192) e `outline.png` (32×32) e compacte os três num `.zip`.

---

## 3. Organização das pastas

```text
src/
├── main.ts / app.module.ts   inicialização, pipes e filtros globais
├── config/                    validação do .env
├── prisma/                    PrismaService (cliente do banco)
├── database/prisma/           schema.prisma + migrations
├── shared/                    erros de domínio, relógio, "que dia é hoje", PlainDate
└── modules/
    ├── celebrations/   ★ DOMÍNIO: regras das datas (domain/), cadastro, agenda, REST /celebrations
    ├── channels/       canais que recebem os parabéns, REST /channels
    ├── announcements/  agendador diário (cron) + registro anti-duplicidade
    ├── auth/           login JWT, guards (JwtAuthGuard, AdminGuard), admin inicial
    ├── teams/          INFRA: CloudAdapter do botbuilder (não sabe nada de celebrações)
    └── bot/            APLICAÇÃO Teams
        ├── commands/       um arquivo por comando de texto
        ├── card-actions/   um arquivo por botão de card
        ├── cards/          Adaptive Cards (módulo próprio, usado também pelo agendador)
        ├── security/       quem é admin no Teams
        └── turn/           CommandInput, SubmitData
```

---

## 4. Fluxo: cadastro rápido pelo chat

**Entrada:** `cadastrar empresa 10/02/2020 João Souza`, digitado pela admin Ana.

```text
POST /api/messages  (corpo = Activity do Teams)
 → BotController.receive(@Req, @Res)
 → BotFrameworkAdapter.process()          valida o token do header Authorization
 → CelebreBot.onMessage
     activity.value vazio ⇒ é texto, não clique
     TurnContext.removeRecipientMention() → "cadastrar empresa 10/02/2020 João Souza"
 → CommandRouter.dispatch(CommandInput)
     AddCelebrationCommand.canHandle()     → começa com "cadastrar " ✔
     BotAdminPolicy.authorize()            → activity.from.aadObjectId está na lista ✔
 → AddCelebrationCommand.handle()
     CelebrationCommandParser.parse()      regex → tipo, CelebrationDate.of(10, 2, 2020), nome
     createCelebrationDetails()            regra: tempo de empresa exige ano ✔
     CelebrationsService.create()          → prisma.celebration.create → INSERT
 → context.sendActivity("✅ Data cadastrada: 🏆 João Souza — 10/02")
```

Detalhes de sintaxe que aparecem nesse caminho:

- **`@Req()` / `@Res()`** dão acesso ao request e ao response do Express. Quem escreve a resposta é o adapter do botbuilder, não o Nest.
- **`const [, typeWord, day, month, year, name] = match`** é uma desestruturação de array. A vírgula inicial pula o índice 0, que é o texto inteiro casado pela regex.
- **`{ ...input, title: ... }`** copia todas as propriedades de `input` e sobrescreve só `title`.

### Na API REST

| Rota | De onde vem o valor |
|---|---|
| `GET /celebrations/:id` | o `:` declara um segmento variável; `@Param('id', ParseUUIDPipe)` lê esse valor e responde 400 se não for UUID |
| `GET /celebrations/upcoming?days=7` | `@Query('days', ParseIntPipe)` lê `days` da query string |
| `POST /celebrations` | `@Body() dto: CelebrationRequestDto` converte o JSON do corpo; o `ValidationPipe` global valida e descarta campos extras (`whitelist`) |
| `GET /auth/me` | `@CurrentUserId()` lê o `sub` do JWT validado, e não um id enviado pelo cliente |

### Dados do cliente × dados confiáveis

| Dado | Confiável? |
|---|---|
| `activity.from.aadObjectId` (definido pelo Teams, token validado) | ✅ decide se é admin |
| `activity.text` / `activity.value` (digitado ou clicado) | ❌ sempre validado |
| `sub` do JWT (assinado com `JWT_SECRET`) | ✅ identifica o usuário da API |
| corpo do `POST /celebrations` | ❌ `ValidationPipe` + `createCelebrationDetails` |

### Login Microsoft do painel

```text
Painel → login na Microsoft → token da Microsoft
 → POST /auth/microsoft → MicrosoftTokenVerifier valida o token
 → AdminsService procura o Object ID em app_user
 → admin: devolve o JWT do Celebre | sem acesso: 401
```

- **A Microsoft diz quem é a pessoa; o Celebre diz se ela pode entrar** (tabela `app_user`).
- **Busca de pessoas:** `GET /directory/users?search=` consulta o Graph em nome do admin (fluxo on-behalf-of, permissão `User.ReadBasic.All`).
- **Primeiro admin:** `BOOTSTRAP_ADMIN_AAD_OBJECT_IDS`, válido só enquanto nenhum admin tiver conta Microsoft.
- **Senha:** continua como acesso de emergência. Conta só Microsoft nunca entra por senha.

### Importação por planilha

```text
Painel lê o .xlsx → POST /celebrations/import { dryRun: true }  → prévia linha a linha
                  → POST /celebrations/import { dryRun: false } → grava tudo junto
```

- **O servidor não recebe o arquivo**, só as linhas em JSON (no máximo 1000), validadas pelas mesmas regras do formulário.
- **Tudo ou nada:** com qualquer linha com erro, nada é gravado.
- **Sem duplicar:** a mesma data (tipo + nome + dia/mês, sem diferenciar acento e maiúscula) é ignorada.
- **@menção pelo e-mail:** com o login Microsoft, cada e-mail é procurado no Graph. Sem ele, importa sem @menção.
- **Aniversário:** o ano é descartado, porque a idade nunca é usada.

---

## 5. O agendador

O agendador é o `DailyCelebrationAnnouncer`:

- **Quando roda:** o cron vem de `CELEBRE_ANNOUNCEMENT_CRON` (padrão: de hora em hora, das 9h às 18h), no fuso `CELEBRE_TIME_ZONE`.
- **Por que não usa `@Cron(...)`:** o decorator é avaliado antes de o `.env` ser lido. Por isso o job é registrado em `onModuleInit` via `SchedulerRegistry`.
- **Que dia é hoje:** vem de `BusinessCalendar.today()`, no fuso da empresa. Às 22h de 14/03 em São Paulo já é 15/03 em UTC.
- **Como evita repetir:** antes de enviar, procura em `celebration_announcement` (`@@unique celebrationId+channelId+celebratedOn`). Se o envio falhar, não grava nada, e a próxima rodada tenta de novo.

### A frase dos parabéns

Com `ANTHROPIC_API_KEY` no `.env`, a frase do card é escrita por IA (`modules/greetings`):

- **O nome da pessoa não é enviado.** A IA recebe só a ocasião e escreve `{pessoa}`; o código troca o marcador pelo nome ou pela @menção.
- **O texto é conferido** por `isUsableGreeting`: tamanho, marcador, anos corretos e nada de links, HTML ou menções.
- **Plano B:** sem chave, com erro da API ou com frase fora das regras, o card usa o texto fixo. O anúncio sai do mesmo jeito.

#### Área de IA do painel (`/ia`)

Os admins configuram a IA sem mexer no servidor. A configuração fica numa linha da tabela `ai_settings` e é lida a cada anúncio, então vale na hora, sem reiniciar.

| Rota (só admin) | O que faz |
|---|---|
| `GET /ai-settings` | Configuração atual. A API key aparece só como dica (`sk-a••••1234`). |
| `PATCH /ai-settings` | Muda só os campos enviados: `enabled`, `model`, `instructions`, `tones`, `apiKey`, `removeApiKey`. |
| `POST /ai-settings/test` | Gera uma frase de exemplo, sem publicar nada. No máximo 5 por minuto, porque cada teste é pago. |

- **Ligar e desligar:** desligada, todos os cards usam o texto fixo.
- **Modelo:** Haiku 5.5 (padrão) ou Sonnet 5.5.
- **Orientações e tons:** as orientações entram no prompt *depois* das regras fixas, como preferência de estilo; mesmo assim, `isUsableGreeting` descarta o que fugir das regras. A cada frase é sorteado um dos tons.
- **API key:** a do painel tem prioridade sobre a `ANTHROPIC_API_KEY` do `.env`. Ela é cifrada com AES-256-GCM usando `CREDENTIALS_ENCRYPTION_KEY`, que só existe no ambiente (quem copiar só o banco não lê a chave) e nunca volta para o painel. Se `CREDENTIALS_ENCRYPTION_KEY` mudar, a chave salva deixa de abrir: o painel avisa e passa a usar a do `.env` até a chave ser salva de novo.
- **Situação:** cada chamada grava o último sucesso e o último erro, já traduzido. Por exemplo, "A conta da Anthropic está sem créditos".

---

## 6. Onde o SOLID aparece

| Princípio | Exemplo |
|---|---|
| **S**: responsabilidade única | `CelebrationsService` (cadastro) ≠ `CelebrationAgenda` (hoje/próximas); `JwtAuthGuard` (quem é) ≠ `AdminGuard` (pode?) |
| **O**: aberto/fechado | Comando novo = nova classe na lista `COMMANDS` do `BotModule`; o `CommandRouter` não muda |
| **L**: substituição | Qualquer `ConversationMessenger` serve ao agendador (nos testes, um `jest.fn()`) |
| **I**: interfaces enxutas | `CommandHandler`, `CardActionHandler` e `AnnouncementMessageFactory` têm 1 ou 2 métodos |
| **D**: inversão de dependência | O agendador recebe `@Inject(ANNOUNCEMENT_MESSAGE_FACTORY)`; o card concreto mora em `bot/cards` |

---

## 7. Verificação feita

- **38 testes Jest** passando: regras de data (29/02, próxima ocorrência, anos), validação, parser, cards, formulário e anunciador.
- **Lint** (ESLint + Prettier) limpo.
- **Teste de ponta a ponta** com Postgres real e um Teams simulado:
  - migração aplicada;
  - login, permissões, validação e rate limit;
  - fluxo completo do bot: boas-vindas, cadastro, configuração de canal, anúncio com @menção, não repetição e remoção.
