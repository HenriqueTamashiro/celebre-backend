# Celebre multiempresa (multi-tenant)

Objetivo: qualquer empresa que use Microsoft 365 / Teams pode contratar o Celebre.
Cada empresa só vê **as próprias pessoas** (diretório) e **os próprios dados** (datas,
admins, canais, configuração de IA), e é o administrador de TI dela quem autoriza o uso.

## Exemplo concreto

| | Solo (primeira empresa) | Acme (cliente novo) |
|---|---|---|
| Tenant Microsoft (`tid`) | `65d77e7e-…` | `aaaa1111-…` |
| Usuária | — | Joana, `joana@acme.com.br` |

```text
Joana faz login com a conta Microsoft da Acme
  → busca "Mar…" no seletor de pessoas → só aparecem pessoas da Acme
  → vê só as celebrações da Acme
  → o bot publica só no Teams da Acme
  → nunca vê nada da Solo (e vice-versa)
```

## Vocabulário

- **Tenant**: o diretório Microsoft (Entra ID) de uma organização.
- **`tid`** (tenant ID): claim do token que diz de qual tenant é a conta.
- **`oid`** (object ID): claim que identifica a pessoa **dentro** do tenant. Só é único
  junto com o `tid`.
- **Organization**: a empresa cliente dentro do banco do Celebre (1 por tenant).
- **Consentimento do administrador** (*admin consent*): o admin de TI da empresa autoriza
  o app "Celebre" no tenant dele.

## Dois isolamentos diferentes

| O que precisa ficar separado | Quem garante |
|---|---|
| Diretório (quem existe na empresa) | **Microsoft** — o token de Joana só vale no tenant da Acme; o Graph, chamado com ele, só enxerga a Acme |
| Dados do Celebre (datas, admins, canais, IA) | **Celebre** — toda linha tem `organizationId`, e toda consulta filtra por ele |

### Regra de ouro: o `organizationId` vem do token, nunca da requisição

```ts
// ❌ dado do cliente: Joana trocaria para o id da Solo
@Get() list(@Query('organizationId') org: string) { ... }

// ✅ dado da autenticação: o JwtAuthGuard confere a assinatura antes
@Get() list(@CurrentOrganizationId() organizationId: string) { ... }
```

Toda busca por id também leva a organização: `where: { id, organizationId }`. Sem isso,
Joana abriria `/datas/<id de uma data da Solo>`. A resposta para id de outra empresa é
**404** (não 403), para nem confirmar que o id existe.

Fluxo de um valor (Joana listando as datas):

```text
Token do Celebre { sub: "…", org: "org-acme", roles: ["ADMIN"] }   ← assinado com JWT_SECRET
  → JwtAuthGuard: confere assinatura e exige o claim "org"
  → @CurrentOrganizationId() = "org-acme"
  → CelebrationsService.listAll("org-acme")
  → prisma.celebration.findMany({ where: { organizationId: "org-acme" } })
  → Postgres devolve só as linhas da Acme
```

## A permissão do lado da empresa cliente

1. O registro "Celebre-APP" no Azure passa a aceitar "Contas em qualquer diretório
   organizacional" (`/organizations`). Contas pessoais ficam de fora: não têm diretório
   nem administrador para consentir.
2. O admin de TI do cliente abre o link de consentimento:

   ```text
   https://login.microsoftonline.com/organizations/v2.0/adminconsent
     ?client_id=<id do Celebre-APP>
     &scope=https://graph.microsoft.com/.default
     &redirect_uri=https://<celebre>/onboarding/retorno
     &state=<valor aleatório, conferido na volta>
   ```

3. Ao aceitar, a Microsoft cria no tenant do cliente um **Aplicativo empresarial**
   (service principal). Quem pode consentir: Administrador Global, Administrador de
   Aplicativos ou Administrador de Aplicativos de Nuvem.
4. O que o cliente controla sozinho, no portal dele:
   - **Atribuição obrigatória = Sim**: só pessoas/grupos escolhidos entram no Celebre;
   - **revogar / excluir o app**: a empresa inteira perde acesso na hora;
   - **logs de entrada**: auditoria de quem usou.

## Onboarding de uma empresa nova

```text
1. Admin de TI clica em "Conectar minha empresa"
2. → link de consentimento → Aceitar
3. → /onboarding/retorno?tenant=aaaa1111-…&admin_consent=True&state=…
4. → o Celebre pede login Microsoft (token com tid = aaaa1111-…)
5. → cria Organization ACTIVE e torna essa pessoa o primeiro admin (tid + oid)
6. → esse admin convida o RH pelo painel
```

⚠️ Os parâmetros do passo 3 são só texto na URL e **não provam nada**. Só o login do
passo 4 (token assinado pela Microsoft, com `tid` igual ao `tenant` do retorno) ativa a
organização.

## Pontos do código que hoje assumem uma empresa só

| Onde | Hoje | Muda para |
|---|---|---|
| `microsoft-token.verifier.ts` | aceita só `TEAMS_APP_TENANT_ID` | aceita qualquer `tid` com Organization ACTIVE |
| `microsoft-directory.service.ts` (OBO) | troca o token no tenant fixo | troca no tenant **do usuário** (`tid` do token) |
| `bot-framework-adapter.service.ts` | bot SingleTenant | bot atende vários tenants (ver etapa 4) |
| `BOT_ADMIN_AAD_OBJECT_IDS` / `BOOTSTRAP_ADMIN_AAD_OBJECT_IDS` | lista global no `.env` | ✅ admins por organização no banco (`app_user`); o `.env` ficou só como acesso extra/de emergência e para o primeiro admin |
| tabelas | sem dono | `organization_id` em todas |

## Decisões

- **Organização padrão**: a migration cria a organização `00000000-0000-4000-8000-000000000001`
  ("Organização padrão") e coloca nela todos os dados existentes. Ao subir, se ela ainda
  não tiver tenant, recebe o `TEAMS_APP_TENANT_ID` do `.env`. Com uma empresa só, o
  sistema funciona como antes.
- **E-mail do `app_user` continua único no sistema todo**: o login por senha procura pelo
  e-mail, e uma pessoa pertence a uma organização. Pode mudar se alguém precisar de
  acesso a duas empresas.
- **`aadObjectId` é único por organização** (`@@unique([organizationId, aadObjectId])`),
  porque o `oid` só é único dentro do tenant.
- **Configuração de IA por organização**: `ai_settings` passa a ter uma linha por empresa
  (chave primária = `organization_id`), e as API keys ficam em `ai_provider_key` (uma por
  empresa e provedor). As variáveis do `.env` (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`...)
  continuam como reserva para todas.
- **Bot**: cada mensagem do Teams traz `conversation.tenantId`; o bot acha a organização
  por ele e recusa tenants não cadastrados.
- **Agendador**: roda por organização (datas da empresa X só vão para canais da empresa X).

## Roteiro

| Etapa | Conteúdo | Situação |
|---|---|---|
| 1 | `Organization` + `organizationId` em tudo, Solo como organização padrão, testes de isolamento | ✅ em produção |
| 2 | Login multitenant: verifier aceita qualquer `tid` cadastrado; OBO no tenant do usuário | ✅ em produção; Celebre-APP já é multilocatário no Azure e o painel usa `organizations` |
| 3 | Onboarding com consentimento do administrador | adiado: por decisão, **só o admin da plataforma cadastra empresas** (ver "Área da plataforma") |
| 4 | Bot em vários tenants | pendente: testar com um segundo tenant (ver "Etapa 4" abaixo) |
| extra | Row-Level Security no Postgres como segunda barreira | opcional |

## Etapa 1 — o que mudou na prática

- **Migration** `20261112000000_organizations`: cria `organization`, a organização padrão,
  e `organization_id` em `app_user`, `celebration`, `announcement_channel` e `ai_settings`.
  Em produção: `npx prisma migrate deploy` (faça backup antes).
- **Token do Celebre** ganhou o claim `org`. Tokens antigos (sem `org`) são recusados
  pelo `JwtAuthGuard`: **quem estava logado precisa entrar de novo** uma vez.
- **API**: todo controller usa `@CurrentOrganizationId()`; os services recebem
  `organizationId` como primeiro parâmetro e filtram por ele.
- **Bot**: `CelebreBot` resolve a organização pelo `conversation.tenantId` e a guarda no
  `turnState` (`bot/turn/turn-organization.ts`); tenant sem organização ACTIVE recebe
  "Esta organização ainda não usa o Celebre".
- **Agendador**: `announceAllOrganizations()` percorre as organizações ACTIVE; o erro de
  uma não impede as outras.
- **Depois da etapa 1**: o login e a busca no diretório passaram a aceitar outros tenants
  (etapa 2), e os admins do bot passaram a ser os admins da empresa no painel
  (`BotAdminPolicy` consulta `app_user` da organização do tenant da mensagem).

## Etapa 2 — login de outras empresas

### O que mudou no código

- **`MicrosoftTokenVerifier`**: usa as chaves públicas comuns da Microsoft
  (`/common/discovery/v2.0/keys`) e não exige mais o tenant do `.env`. Para não aceitar
  qualquer coisa assinada pela Microsoft, confere:
  - `aud` = este app (o token foi emitido PARA o Celebre);
  - `iss` contém o MESMO `tid` do token (`…/{tid}/v2.0` ou `sts.windows.net/{tid}/`);
  - `tid` é um GUID e não é o tenant das contas pessoais (`9188040d-…`);
  - permissão `access_as_user` e `oid` presentes.
- **`AuthService.loginWithMicrosoft`**: `tid` sem Organization ACTIVE → "Sua empresa ainda
  não usa o Celebre". Com organização, a pessoa ainda precisa estar em `app_user` dela.
- **`MicrosoftDirectory` (busca de pessoas)**: o token Microsoft precisa ser da mesma
  pessoa (`oid`) **e** da mesma empresa (`tid` = tenant da organização do usuário). A troca
  on-behalf-of usa `login.microsoftonline.com/{tenant da organização}`, então o token do
  Graph que volta só enxerga o diretório daquela empresa.

### O que falta fazer no Azure (manual)

Enquanto o registro "Celebre-APP" for **locatário único**, nada muda para a Solo, e outras
empresas continuam sem conseguir entrar (a própria Microsoft recusa o login). Para abrir:

1. Portal do Azure → **Registros de aplicativo** → Celebre-APP → **Autenticação** →
   "Tipos de conta com suporte" → **Contas em qualquer diretório organizacional
   (Qualquer locatário do Microsoft Entra ID – Multilocatário)**.
2. **Expor uma API**: o URI precisa ser `api://<client id>` (ou um domínio verificado).
3. No painel (`celebre-frontend/.env`): `VITE_AZURE_AD_TENANT_ID=organizations`.
4. Cadastrar a empresa cliente na tabela `organization` (até a etapa 3, à mão:
   `name`, `tenant_id` em minúsculas, `status = ACTIVE`) e o primeiro admin dela em
   `app_user` (`organization_id`, `aad_object_id`, `email`, `role = ADMIN`).
5. O admin de TI do cliente consente o app (o link está na seção "A permissão do lado da
   empresa cliente"); sem isso, a busca de pessoas responde "Falta consentimento".

## Área da plataforma (gerenciador de empresas e usuários)

> Passo a passo para cadastrar uma empresa: [cadastro-de-empresa.md](cadastro-de-empresa.md).

Inspirada no admin do Karbx, adaptada ao login federado: **não há senha nem MFA para os
clientes** — quem prova a identidade é a Microsoft. O admin da plataforma só diz QUEM
pode entrar em QUAL empresa.

| Papel | Quem | O que vê |
|---|---|---|
| Admin da plataforma (`platform_admin = true`) | Quem opera o Celebre | Menu "Plataforma": todas as empresas e usuários |
| Admin da empresa (`role = ADMIN`) | RH de cada cliente | Só a própria empresa (datas, canais, IA, administradores) e os comandos de admin do bot |
| Funcionário (não está em `app_user`) | Todo mundo da empresa | Não entra no painel; recebe os parabéns e usa "próximas" e "ajuda" no bot |

**Ninguém entra sem o admin da plataforma.** Não há autocadastro: um tenant sem empresa
ACTIVE é recusado no login ("Sua empresa ainda não usa o Celebre") e no bot. Só depois que
a empresa é criada em Plataforma → Empresas, a pessoa cadastrada como admin dela entra; a
partir daí, ela pode dar acesso a colegas da própria empresa em "Administradores".

- **Rotas**: `/platform/*` com `@PlatformAdminOnly()` (`JwtAuthGuard` + `PlatformAdminGuard`).
  Aqui o `organizationId` vem da URL de propósito: o admin da plataforma escolhe a empresa.
- **Convite**: usuário criado sem ID do objeto fica "Convite pendente". No primeiro login
  Microsoft, se o `tid` do token for o da empresa e o e-mail (UPN) bater, a conta é
  vinculada. Seguro porque o UPN só usa domínios verificados DAQUELE tenant.
- **Desativar/suspender vale na hora**: o `JwtAuthGuard` consulta o banco a cada requisição
  (usuário ativo, mesma empresa do token, empresa ACTIVE).
- **Travas**: ninguém desativa/exclui a si mesmo nem suspende/exclui a própria empresa;
  só pessoas da empresa de quem opera viram admin da plataforma; excluir empresa exige
  digitar o nome exato.
- **Primeiro admin da plataforma**: a migration `20261113000000_platform_admin` promoveu
  quem JÁ era ADMIN da organização padrão. Numa instalação nova o banco ainda está vazio
  nessa hora, então o primeiro admin criado depois (`BOOTSTRAP_ADMIN_*` ou
  `BOOTSTRAP_ADMIN_AAD_OBJECT_IDS`) já nasce com `platform_admin = true`. Os outros são
  promovidos pelo painel (Plataforma → Usuários → "Tornar admin da plataforma").

  ⚠️ Em produção, os admins foram criados antes dessa correção: em 30/11/2026 o acesso foi
  dado à mão (`UPDATE app_user SET platform_admin = true …`) à conta do Henrique.

## Etapa 4 — o bot em outras empresas (pesquisa de 30/11/2026)

- **A restrição**: desde 31/07/2025 o Azure não cria mais recursos Azure Bot
  **multilocatário**; os existentes continuam funcionando. Exceção só por análise interna
  da Microsoft, sem garantia.
- **O Celebre não perde nada**: o bot já é `SingleTenant`, e o registro de app
  (Celebre-APP) é multilocatário. Esse é o arranjo que a própria Microsoft indica.
- **O que não está documentado**: se um bot SingleTenant consegue enviar mensagens
  **proativas** (os parabéns do agendador) para canais de outro tenant. Há relatos de que
  receber mensagens funciona; para o envio, há relatos de 401.
- **Próximo passo**: tenant de teste → cadastrar na Plataforma → instalar o app no Teams
  dele → `configurar canal` (receber) → `anunciar hoje` (envio proativo). Se o envio der
  401: publicar na loja do Teams ou migrar para o Microsoft 365 Agents SDK (o Bot Framework
  SDK foi arquivado; suporte encerrado em 31/12/2025).
- Fontes: [Azure Bot – quickstart](https://learn.microsoft.com/en-us/azure/bot-service/abs-quickstart?view=azure-bot-service-4.0),
  [microsoft/Agents#411](https://github.com/microsoft/Agents/issues/411),
  [Tech Community](https://techcommunity.microsoft.com/discussions/teamsdeveloper/questions-about-alternatives-to-multi-tenant-bots-after-july-31-2025-deprecation/4423676).
