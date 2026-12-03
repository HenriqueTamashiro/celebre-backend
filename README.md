# Celebre · backend (NestJS) 🎉

Bot do Microsoft Teams + API REST que publica num canal do time os **aniversários**,
o **tempo de empresa** e as **datas especiais**. Versão Node da mesma aplicação feita em
Java (`Projetos/Java/Celebre`), na stack do TOK: NestJS 11, Prisma 7 e botbuilder.

O painel web fica em `../celebre-frontend`.

---

## 1. Um exemplo concreto

1. A admin escreve `@Celebre configurar canal` no canal **RH › Geral**.
2. No painel, em **Funcionários**, ela clica em *Sincronizar com a Microsoft* (ou importa uma planilha). João Souza entra na tabela com a Admissão 10/02/2020.
3. A celebração padrão **Anos de empresa** (todo ano na Admissão, a partir de 1 ano, às 09:00) já vale para ele, e para todo mundo que tem Admissão.
4. Em **10/02/2026, às 9h**, aparece no canal: **"🏆 Hoje @João Souza completa 6 anos de empresa!"**
5. O agendador roda a cada 5 minutos e publica cada celebração no horário dela. A tabela `post` registra o que já saiu, então ele nunca repete.

O modelo, as regras e as telas estão em [docs/funcionarios-e-celebracoes.md](docs/funcionarios-e-celebracoes.md).

---

> **Várias empresas:** o Celebre atende empresas diferentes, cada uma com os próprios dados.
> Arquitetura em [docs/multiempresa.md](docs/multiempresa.md); passo a passo para
> cadastrar uma empresa cliente em [docs/cadastro-de-empresa.md](docs/cadastro-de-empresa.md).

> **Quem pode o quê:** três níveis. Admin da plataforma (quem opera o Celebre) → admin da
> empresa (RH de cada cliente) → funcionário (só recebe os parabéns). Ver
> [Papéis e acesso](#papéis-e-acesso).

> **Sem cadastro manual:** os funcionários (nome, cargo, nascimento, admissão) podem vir do
> Microsoft Entra ID, na hora ou todo dia. Ver [docs/sincronizacao-microsoft.md](docs/sincronizacao-microsoft.md).

## 2. Como rodar

```bash
npm install
```

Copie o `.env.example` para `.env` e preencha:
- `DATABASE_URL`
- `JWT_SECRET` (mínimo 32 bytes)
- as credenciais do bot
- `BOOTSTRAP_ADMIN_*` (o primeiro admin, que já nasce admin da plataforma)
- opcional: `BOT_ADMIN_AAD_OBJECT_IDS` (acesso extra/de emergência aos comandos de admin do bot)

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
- **Para instalar no Teams:** rode `npm run teams:package -- <domínio público>` (ex.: `celebre.minhaempresa.com.br`). O script lê o `BOT_ID` e o `TEAMS_APP_DEVELOPER_NAME` do `.env`, valida os ícones de `teams-app/` e gera `teams-app/build/celebre-<domínio>.zip`. Para atualizar um app já instalado, aumente `version` em `teams-app/manifest.json` antes.

---

## 3. Organização das pastas

```text
src/
├── main.ts / app.module.ts   inicialização, pipes e filtros globais
├── config/                    validação do .env
├── prisma/                    PrismaService (cliente do banco)
├── database/prisma/           schema.prisma + migrations
├── shared/                    erros de domínio, relógio, "que dia/hora é agora", PlainDate
└── modules/
    ├── employees/      funcionários, colunas extras, planilha, sincronização com a Microsoft
    ├── celebrations/   ★ DOMÍNIO: regras (domain/), celebrações (modelos), anúncios, agenda
    ├── channels/       canais que recebem os parabéns, REST /channels
    ├── announcements/  agendador (cron) + registro anti-duplicidade (tabela post)
    ├── greetings/      IA que escreve as mensagens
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

## 4. Fluxo: da tabela de funcionários ao canal

```text
cron (a cada 5 min) → DailyCelebrationAnnouncer.announceToday(org)
 → CelebrationAgenda.occurrences(org, hoje, hoje)
     celebrações ativas × funcionários com a data   (occurrencesBetween: regra, anos, marcos)
     + anúncios ativos (datas fixas e avisos)
     → [Aniversário · Beatriz · 09:00 · canal Geral]
 → horário chegou? (BusinessCalendar.currentTime() >= "09:00")
 → já publicado hoje nesse canal? (tabela post, @@unique subjectKey+canal+dia)
 → CelebrationAnnouncementCard.create(ocorrência)
     IA ligada na celebração → GreetingWriter (texto-base como referência; nome vira {pessoa})
     senão, ou se a IA falhar → texto-base com os marcadores preenchidos
     {pessoa} → @menção (quando o funcionário tem Object ID)
 → messenger.send(canal) → grava post
```

### Na API REST (só administradores)

| Rota | O que faz |
|---|---|
| `GET /employees` | `{ fields, employees }`: a tabela inteira |
| `POST /employees` · `PATCH /employees/:id` · `DELETE /employees/:id` | cadastro e edição campo a campo |
| `POST/PATCH/DELETE /employee-fields` | colunas extras (Texto ou Data) |
| `POST /employees/import` | planilha (`{ dryRun, rows }`) |
| `GET/PUT /directory-sync` · `POST /directory-sync/run` | sincronização com a Microsoft |
| `GET/POST/PUT/DELETE /celebrations` | celebrações (modelos); as padrão não podem ser excluídas |
| `GET/POST/PUT/DELETE /notices` | anúncios (datas fixas e avisos de um dia) |
| `GET /agenda?from=&to=` · `GET /agenda/upcoming?days=` | o que será publicado, com a mensagem e o prompt da IA |
| `POST /agenda/ai-preview` · `PUT/DELETE /agenda/message` | exemplo da IA de um item; mensagem editada só para aquele dia |
| `GET /auth/me` | `@CurrentUserId()` lê o `sub` do JWT validado, e não um id enviado pelo cliente |

### Dados do cliente × dados confiáveis

| Dado | Confiável? |
|---|---|
| `activity.from.aadObjectId` (definido pelo Teams, token validado) | ✅ decide se é admin |
| `activity.text` / `activity.value` (digitado ou clicado) | ❌ sempre validado |
| `sub` e `org` do JWT (assinado com `JWT_SECRET`) | ✅ identificam o usuário e a empresa |
| corpo de qualquer `POST`/`PUT`/`PATCH` | ❌ `ValidationPipe` + validação do service (ex.: `employeeChanges`) |

### Login Microsoft do painel

```text
Painel → login na Microsoft → token da Microsoft
 → POST /auth/microsoft → MicrosoftTokenVerifier valida o token
 → AdminsService procura o Object ID em app_user
 → admin: devolve o JWT do Celebre | sem acesso: 401
```

- **A Microsoft diz quem é a pessoa; o Celebre diz se ela pode entrar** (tabela `app_user`).
- **Busca de pessoas:** `GET /directory/users?search=` consulta o Graph em nome do admin (fluxo on-behalf-of, permissão `User.ReadBasic.All`).
- **Primeiro admin:** `BOOTSTRAP_ADMIN_AAD_OBJECT_IDS`, válido só enquanto nenhum admin tiver conta Microsoft. Ele já nasce admin da plataforma.
- **Senha:** continua como acesso de emergência. Conta só Microsoft nunca entra por senha.

### Papéis e acesso

```text
Admin da plataforma    app_user.platform_admin = true  → menu "Plataforma": todas as empresas e usuários
  └─ Admin da empresa  app_user.role = ADMIN           → painel e comandos de admin do bot, só da própria empresa
       └─ Funcionário  (não está em app_user)          → recebe os parabéns; no bot, só "próximas" e "ajuda"
```

| Pergunta | Resposta |
|---|---|
| Quem cria uma empresa? | **Só o admin da plataforma** (`/platform/*`, `PlatformAdminGuard`). Não há autocadastro: login de um tenant sem empresa ACTIVE recebe "Sua empresa ainda não usa o Celebre". |
| Quem dá acesso a uma pessoa? | O admin da plataforma (em qualquer empresa) ou o admin da empresa (só na dele, em "Administradores"). |
| Quem vira admin da plataforma? | O primeiro admin (`BOOTSTRAP_ADMIN_*`). Depois, ele promove outros em Plataforma → Usuários, **só pessoas da própria empresa**. |
| Quem é admin no bot do Teams? | Quem é admin da empresa no painel (`BotAdminPolicy` procura o `aadObjectId` em `app_user`), mais a lista opcional `BOT_ADMIN_AAD_OBJECT_IDS`. |
| Desativar alguém vale quando? | Na hora: o `JwtAuthGuard` confere no banco, a cada requisição, usuário ativo, empresa ACTIVE e `platformAdmin`. |

🔒 O `organizationId` de todo dado vem do token (`@CurrentOrganizationId()`), nunca da requisição. A única
exceção é a área `/platform`, onde o admin da plataforma escolhe a empresa pela URL de propósito.

### Importação por planilha

```text
Painel lê o .xlsx → POST /employees/import { dryRun: true }  → prévia linha a linha
                  → POST /employees/import { dryRun: false } → grava tudo junto
```

- **O servidor não recebe o arquivo**, só as linhas em JSON (no máximo 1000).
- **Tudo ou nada:** com qualquer linha com erro, nada é gravado.
- **Sem duplicar:** quem já está na tabela (mesmo e-mail, ou mesmo nome sem diferenciar acento e maiúscula) é ignorado.
- **@menção pelo e-mail:** com o login Microsoft, cada e-mail é procurado no Graph. Sem ele, importa sem @menção.

---

## 5. O agendador

O agendador é o `DailyCelebrationAnnouncer`:

- **Quando roda:** o cron vem de `CELEBRE_ANNOUNCEMENT_CRON` (padrão: a cada 5 minutos), no fuso `CELEBRE_TIME_ZONE`. Cada celebração e cada anúncio sai no próprio horário.
- **Por que não usa `@Cron(...)`:** o decorator é avaliado antes de o `.env` ser lido. Por isso o job é registrado em `onModuleInit` via `SchedulerRegistry`.
- **Que dia e hora são:** vêm de `BusinessCalendar.today()` e `currentTime()`, no fuso da empresa. Às 22h de 14/03 em São Paulo já é 15/03 em UTC.
- **Como evita repetir:** antes de enviar, procura em `post` (`@@unique subjectKey+channelId+occursOn`). Se o envio falhar, não grava nada, e a próxima rodada tenta de novo.
- **"anunciar hoje"** (comando do bot) publica tudo o que é de hoje, sem esperar o horário.

### A mensagem

Cada celebração tem um **texto-base** com marcadores (`{Nome}`, `{PrimeiroNome}`, `{Anos}`, `{Data}`, `{Cargo}` e as colunas extras, como `{Hobby}`) e pode usar a IA (`modules/greetings`):

- **O nome da pessoa não é enviado.** A IA recebe a ocasião, as instruções da celebração e o texto-base, com `{pessoa}` no lugar do nome; o código troca o marcador pela @menção.
- **A idade nunca aparece:** celebrações na Data de Nascimento não contam anos.
- **O texto é conferido** por `isUsableGreeting`: tamanho, marcador, anos corretos e nada de links, HTML ou menções.
- **Plano B:** sem chave, com erro da API ou com frase fora das regras, sai o texto-base. O anúncio sai do mesmo jeito.

#### Área de IA do painel (`/ia`)

Os admins configuram a IA sem mexer no servidor. A configuração fica numa linha da tabela `ai_settings` e é lida a cada anúncio, então vale na hora, sem reiniciar.

| Rota (só admin) | O que faz |
|---|---|
| `GET /ai-settings` | Configuração atual. A API key aparece só como dica (`sk-a••••1234`). |
| `PATCH /ai-settings` | Muda só os campos enviados: `enabled`, `provider`, `model`, `instructions`, `tones`, `apiKey`, `removeApiKey`, `keyProvider`, `endpoint` (só Azure). |
| `POST /ai-settings/test` | Gera uma frase de exemplo, sem publicar nada. No máximo 5 por minuto, porque cada teste é pago. |

- **Ligar e desligar:** desligada, todas as mensagens usam o texto-base.
- **Provedor:** Anthropic (padrão), OpenAI, Azure OpenAI, Google Gemini, DeepSeek, Mistral ou OpenRouter (catálogo em `ai-providers.ts`). A Anthropic usa o SDK oficial; os outros, a API compatível com a OpenAI (`/chat/completions`) via `fetch`. Trocar de provedor sem informar `model` usa o modelo padrão dele.
- **Modelo:** o painel sugere alguns por provedor (Anthropic: Haiku 5.5, padrão, ou Sonnet 5.5), mas aceita qualquer ID digitado; o botão "Testar" confirma se ele existe.
- **Estilo (tamanho, orientações e tons):** fica em cada celebração e anúncio (`ai_length`, `ai_tones`, `ai_instructions`), não mais na aba de IA. As orientações entram no prompt como preferência; mesmo assim, `isUsableGreeting` descarta o que fugir das regras. A cada mensagem é sorteado um dos tons. `POST /celebrations/ai-preview` e `/notices/ai-preview` geram um exemplo com o estilo do formulário (10 por minuto).
- **API keys:** uma por provedor, na tabela `ai_provider_key` (trocar de provedor não apaga as outras). `keyProvider` indica de qual provedor é a `apiKey`/`removeApiKey` enviada; sem ele, vale o provedor escolhido. A do painel tem prioridade sobre a variável do `.env` daquele provedor (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `DEEPSEEK_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY`). Ela é cifrada com AES-256-GCM usando `CREDENTIALS_ENCRYPTION_KEY`, que só existe no ambiente (quem copiar só o banco não lê a chave) e nunca volta para o painel. Se `CREDENTIALS_ENCRYPTION_KEY` mudar, a chave salva deixa de abrir: o painel avisa e passa a usar a do `.env` até a chave ser salva de novo.
- **Azure OpenAI:** além da chave, pede o endpoint do recurso (`https://<recurso>.openai.azure.com`), salvo em `ai_provider_key.endpoint`; no `.env`, `AZURE_OPENAI_API_KEY` + `AZURE_OPENAI_ENDPOINT`. O campo Modelo é o **nome da implantação**. A chamada usa a API v1 (`<endpoint>/openai/v1/chat/completions`, cabeçalho `api-key`). Por segurança (SSRF), só são aceitos endpoints `https` em `*.openai.azure.com`, `*.cognitiveservices.azure.com` ou `*.services.ai.azure.com`.
- **Situação:** cada chamada grava o último sucesso e o último erro, já traduzido. Por exemplo, "A conta da OpenAI (GPT) está sem créditos".

---

## 6. Onde o SOLID aparece

| Princípio | Exemplo |
|---|---|
| **S**: responsabilidade única | `EmployeesService` (cadastro) ≠ `CelebrationAgenda` (o que sai quando); `JwtAuthGuard` (quem é) ≠ `AdminGuard` (pode?) |
| **O**: aberto/fechado | Celebração nova = uma linha em `celebration_template`, sem código; comando novo = nova classe na lista `COMMANDS` |
| **L**: substituição | Qualquer `ConversationMessenger` serve ao agendador (nos testes, um `jest.fn()`) |
| **I**: interfaces enxutas | `CommandHandler`, `CardActionHandler` e `AnnouncementMessageFactory` têm 1 ou 2 métodos |
| **D**: inversão de dependência | O agendador recebe `@Inject(ANNOUNCEMENT_MESSAGE_FACTORY)`; o card concreto mora em `bot/cards` |

---

## 7. Verificação feita

- **Testes Jest** (`npm test`): regras de data e de ocorrência (anos, marcos, N dias depois, 29/02), marcadores e privacidade do nome na IA, sincronização com a Microsoft, agendador (horário, canal escolhido, não repetição).
- **Lint** (ESLint + Prettier) limpo.
- **Migration** testada num banco descartável: aniversários e tempos de casa antigos viram funcionários (a mesma pessoa junta as duas datas); datas especiais viram anúncios.
- **Teste de ponta a ponta** com Postgres real: servidor no ar, login, funcionários com coluna extra, celebrações padrão criadas sozinhas, celebração personalizada com horário próprio, anúncio, agenda com mensagem e prompt.
